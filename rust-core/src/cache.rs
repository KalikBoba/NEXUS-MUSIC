use crate::api;
use crate::paths::cache_dir;
use crate::track::{CacheItem, Track};
use anyhow::{anyhow, Context, Result};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::{Read, Write};

#[derive(Serialize, Deserialize, Clone, Debug)]
struct MetaFile {
    id: String,
    title: String,
    artist: String,
    duration: u64,
    #[serde(default)]
    thumbnail: String,
    file: String,
}

const EXTS: [&str; 2] = ["m4a", "webm"];

pub fn find_cached(id: &str) -> Option<std::path::PathBuf> {
    let dir = cache_dir();
    for ext in EXTS {
        let p = dir.join(format!("{}.{}", id, ext));
        if p.exists() {
            return Some(p);
        }
    }
    None
}

pub fn cached_track(id: &str) -> Option<Track> {
    let path = find_cached(id)?;
    let meta = read_meta(id);
    let file = path.to_string_lossy().to_string();
    Some(match meta {
        Some(m) => Track {
            id: id.to_string(),
            title: if m.title.is_empty() { id.to_string() } else { m.title },
            artist: m.artist,
            duration: m.duration,
            thumbnail: m.thumbnail,
            url: None,
            cached_path: Some(file),
        },
        None => Track {
            id: id.to_string(),
            title: id.to_string(),
            artist: String::new(),
            duration: 0,
            thumbnail: String::new(),
            url: None,
            cached_path: Some(file),
        },
    })
}

fn read_meta(id: &str) -> Option<MetaFile> {
    let p = cache_dir().join(format!("{}.json", id));
    let raw = fs::read_to_string(p).ok()?;
    serde_json::from_str::<MetaFile>(&raw).ok()
}

pub fn get_audio(video_id: &str) -> Result<Track> {
    if let Some(t) = cached_track(video_id) {
        return Ok(t);
    }
    let resolved = api::resolve(video_id)?;
    Ok(resolved.track)
}

pub fn cache_track(video_id: &str) -> Result<Track> {
    if let Some(t) = cached_track(video_id) {
        return Ok(t);
    }
    let dir = cache_dir();
    fs::create_dir_all(&dir).context("создание папки кэша")?;

    let resolved = api::resolve(video_id)?;
    let url = resolved
        .track
        .url
        .clone()
        .ok_or_else(|| anyhow!("нет ссылки для загрузки"))?;
    let ext = if resolved.mime.contains("webm") { "webm" } else { "m4a" };
    let final_path = dir.join(format!("{}.{}", video_id, ext));
    let tmp_path = dir.join(format!("{}.{}.part", video_id, ext));

    let mut resp = api::download(&url)?;
    {
        let mut file = fs::File::create(&tmp_path).context("создание временного файла")?;
        let mut buf = [0u8; 128 * 1024];
        loop {
            let n = resp.read(&mut buf).context("чтение аудио")?;
            if n == 0 {
                break;
            }
            file.write_all(&buf[..n]).context("запись аудио")?;
        }
        file.flush().ok();
    }
    let size = fs::metadata(&tmp_path).map(|m| m.len()).unwrap_or(0);
    if size == 0 {
        fs::remove_file(&tmp_path).ok();
        return Err(anyhow!("загружено 0 байт"));
    }
    fs::rename(&tmp_path, &final_path).context("сохранение файла в кэш")?;

    let meta = MetaFile {
        id: video_id.to_string(),
        title: resolved.track.title.clone(),
        artist: resolved.track.artist.clone(),
        duration: resolved.track.duration,
        thumbnail: resolved.track.thumbnail.clone(),
        file: final_path.file_name().and_then(|s| s.to_str()).unwrap_or("").to_string(),
    };
    let meta_json = serde_json::to_string(&meta)?;
    fs::write(dir.join(format!("{}.json", video_id)), meta_json).ok();

    let file = final_path.to_string_lossy().to_string();
    Ok(Track {
        id: video_id.to_string(),
        title: resolved.track.title,
        artist: resolved.track.artist,
        duration: resolved.track.duration,
        thumbnail: resolved.track.thumbnail,
        url: None,
        cached_path: Some(file),
    })
}

fn is_audio_file(path: &std::path::Path) -> bool {
    path.extension()
        .and_then(|x| x.to_str())
        .map(|e| EXTS.contains(&e))
        .unwrap_or(false)
}

pub fn cache_list() -> Result<Vec<CacheItem>> {
    let dir = cache_dir();
    let mut out = Vec::new();
    let Ok(entries) = fs::read_dir(&dir) else {
        return Ok(out);
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !is_audio_file(&path) {
            continue;
        }
        let id = path
            .file_stem()
            .and_then(|x| x.to_str())
            .unwrap_or("")
            .to_string();
        let meta = read_meta(&id);
        let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        out.push(CacheItem {
            id: id.clone(),
            title: meta.as_ref().map(|m| m.title.clone()).unwrap_or_else(|| id.clone()),
            artist: meta.as_ref().map(|m| m.artist.clone()).unwrap_or_default(),
            duration: meta.as_ref().map(|m| m.duration).unwrap_or(0),
            path: path.to_string_lossy().to_string(),
            size,
        });
    }
    out.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()));
    Ok(out)
}

pub fn cache_trim(limit_mb: u64) -> Result<usize> {
    let limit_bytes = limit_mb.saturating_mul(1024 * 1024);
    let dir = cache_dir();
    let Ok(entries) = fs::read_dir(&dir) else {
        return Ok(0);
    };
    let mut files: Vec<(std::time::SystemTime, u64, std::path::PathBuf)> = Vec::new();
    let mut total: u64 = 0;
    for entry in entries.flatten() {
        let path = entry.path();
        if !is_audio_file(&path) {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let mtime = meta.modified().unwrap_or(std::time::UNIX_EPOCH);
        total = total.saturating_add(meta.len());
        files.push((mtime, meta.len(), path));
    }
    if limit_bytes == 0 || total <= limit_bytes {
        return Ok(0);
    }
    files.sort_by_key(|f| f.0);
    let mut removed = 0;
    for (_, size, path) in files {
        if total <= limit_bytes {
            break;
        }
        if fs::remove_file(&path).is_ok() {
            removed += 1;
            total = total.saturating_sub(size);
            if let Some(id) = path.file_stem().and_then(|x| x.to_str()) {
                fs::remove_file(dir.join(format!("{}.json", id))).ok();
            }
        }
    }
    Ok(removed)
}

pub fn cache_clear() -> Result<usize> {
    let dir = cache_dir();
    let mut count = 0;
    let Ok(entries) = fs::read_dir(&dir) else {
        return Ok(0);
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if is_audio_file(&path) {
            if fs::remove_file(&path).is_ok() {
                count += 1;
            }
            if let Some(id) = path.file_stem().and_then(|x| x.to_str()) {
                fs::remove_file(dir.join(format!("{}.json", id))).ok();
            }
        }
    }
    Ok(count)
}
