use crate::track::Track;
use crate::ytdlp;
use anyhow::{anyhow, Context, Result};
use reqwest::blocking::Client;
use serde_json::{json, Value};
use std::sync::OnceLock;
use std::time::Duration;

const WEB_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const IOS_UA: &str = "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)";
const IOS_VERSION: &str = "20.10.4";

fn http() -> Result<&'static Client> {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    if let Some(c) = CLIENT.get() {
        return Ok(c);
    }
    let client = Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(15))
        .build()
        .context("не удалось создать HTTP-клиент")?;
    let _ = CLIENT.set(client);
    Ok(CLIENT.get().expect("client set"))
}

fn innertube(path: &str, body: &Value, ua: &str) -> Result<Value> {
    let url = format!("https://www.youtube.com/youtubei/v1/{}?prettyPrint=false", path);
    let resp = http()?
        .post(&url)
        .header("User-Agent", ua)
        .header("Content-Type", "application/json")
        .json(body)
        .send()
        .with_context(|| format!("запрос {path}"))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(anyhow!("YouTube API ответил HTTP {}", status.as_u16()));
    }
    resp.json::<Value>().context("разбор ответа YouTube API")
}

pub struct Resolved {
    pub track: Track,
    pub mime: String,
}

fn parse_duration_text(text: &str) -> u64 {
    let mut total: u64 = 0;
    for part in text.trim().split(':') {
        let n: u64 = part.trim().parse().unwrap_or(0);
        total = total * 60 + n;
    }
    total
}

fn text_of(v: Option<&Value>) -> String {
    let Some(v) = v else { return String::new() };
    if let Some(s) = v.get("simpleText").and_then(|x| x.as_str()) {
        return s.to_string();
    }
    if let Some(runs) = v.get("runs").and_then(|x| x.as_array()) {
        return runs
            .iter()
            .filter_map(|r| r.get("text").and_then(|x| x.as_str()))
            .collect::<Vec<_>>()
            .join("");
    }
    String::new()
}

fn parse_ytm_item(v: &Value) -> Option<Track> {
    let id = v
        .pointer("/playlistItemData/videoId")
        .and_then(|x| x.as_str())
        .or_else(|| {
            v.pointer("/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint/videoId")
                .and_then(|x| x.as_str())
        })
        .or_else(|| {
            v.pointer("/navigationEndpoint/watchEndpoint/videoId")
                .and_then(|x| x.as_str())
        })?
        .to_string();
    if id.is_empty() {
        return None;
    }

    let columns = v.get("flexColumns").and_then(|x| x.as_array())?;
    let title = columns
        .first()
        .and_then(|c| c.pointer("/musicResponsiveListItemFlexColumnRenderer/text"))
        .map(|t| text_of(Some(t)))
        .unwrap_or_default();
    let sub_runs: Vec<String> = columns
        .get(1)
        .and_then(|c| c.pointer("/musicResponsiveListItemFlexColumnRenderer/text/runs"))
        .and_then(|x| x.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|r| r.get("text").and_then(|x| x.as_str()))
                .map(|s| s.to_string())
                .collect()
        })
        .unwrap_or_default();

    let mut artist = String::new();
    let mut duration: u64 = 0;
    for (i, part) in sub_runs.iter().enumerate() {
        let p = part.trim().trim_matches('•').trim();
        if p.is_empty() {
            continue;
        }
        if i + 1 == sub_runs.len() && p.contains(':') {
            duration = parse_duration_text(p);
            continue;
        }
        if artist.is_empty() {
            artist = p.to_string();
        }
    }
    if duration < 20 || duration > 1200 {
        return None;
    }

    let thumbnail = v
        .pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
        .and_then(|t| t.as_array())
        .and_then(|arr| arr.last())
        .and_then(|t| t.get("url"))
        .and_then(|u| u.as_str())
        .unwrap_or("")
        .to_string();

    Some(Track {
        id,
        title: if title.is_empty() { "Unknown".to_string() } else { title },
        artist: if artist.is_empty() { "Unknown".to_string() } else { artist },
        duration,
        thumbnail,
        url: None,
        cached_path: None,
    })
}

fn collect_ytm(v: &Value, limit: usize, out: &mut Vec<Track>) {
    if out.len() >= limit {
        return;
    }
    match v {
        Value::Object(map) => {
            if let Some(item) = map.get("musicResponsiveListItemRenderer") {
                if let Some(t) = parse_ytm_item(item) {
                    out.push(t);
                }
                return;
            }
            for val in map.values() {
                collect_ytm(val, limit, out);
                if out.len() >= limit {
                    return;
                }
            }
        }
        Value::Array(arr) => {
            for x in arr {
                collect_ytm(x, limit, out);
                if out.len() >= limit {
                    return;
                }
            }
        }
        _ => {}
    }
}

const YTM_SONGS: &str = "EgWKAQIIAWoKEAkQBRAKEAMQBA==";
const YTM_VIDEOS: &str = "EgWKAQIQAWoKEAkQChAFEAMQBA==";

fn search_ytm(query: &str, limit: u32, filter: &str) -> Result<Vec<Track>> {
    let body = json!({
        "context": { "client": {
            "clientName": "WEB_REMIX",
            "clientVersion": "1.20241201.01.00",
            "hl": "ru",
            "gl": "RU"
        }},
        "query": query,
        "params": filter
    });
    let data = innertube("search", &body, WEB_UA)?;
    let mut out = Vec::new();
    collect_ytm(&data, limit as usize, &mut out);
    Ok(out)
}

fn search_innertube(query: &str, limit: u32) -> Result<Vec<Track>> {
    let q = query.to_string();
    let songs_job = std::thread::spawn(move || search_ytm(&q, 12, YTM_SONGS));
    let videos = search_ytm(query, 12, YTM_VIDEOS);
    let songs = songs_job
        .join()
        .unwrap_or_else(|_| Err(anyhow!("поиск музыки прерван")));

    let mut out: Vec<Track> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for list in [songs, videos] {
        if let Ok(list) = list {
            for t in list {
                if seen.insert(t.id.clone()) {
                    out.push(t);
                    if out.len() >= limit as usize {
                        return Ok(out);
                    }
                }
            }
        }
    }
    if out.is_empty() {
        return Err(anyhow!("поиск музыки не дал результатов"));
    }
    Ok(out)
}

pub fn search(query: &str, limit: u32) -> Result<Vec<Track>> {
    match search_innertube(query, limit) {
        Ok(t) => Ok(t),
        Err(primary) => match ytdlp::search(query, limit) {
            Ok(list) => Ok(list
                .into_iter()
                .filter(|f| f.duration >= 20 && f.duration <= 1200)
                .map(|f| Track {
                    id: f.id,
                    title: f.title,
                    artist: f.artist,
                    duration: f.duration,
                    thumbnail: f.thumbnail,
                    url: None,
                    cached_path: None,
                })
                .collect()),
            Err(_) => Err(primary),
        },
    }
}

fn resolve_innertube(video_id: &str) -> Result<Resolved> {
    let body = json!({
        "context": { "client": {
            "clientName": "IOS",
            "clientVersion": IOS_VERSION,
            "clientId": "5",
            "deviceMake": "Apple",
            "deviceModel": "iPhone16,2",
            "osName": "iPhone",
            "osVersion": "17.5.1.21F90",
            "hl": "ru",
            "gl": "RU"
        }},
        "videoId": video_id,
        "contentCheckOk": true,
        "racyCheckOk": true
    });
    let data = innertube("player", &body, IOS_UA)?;
    let status = data
        .pointer("/playabilityStatus/status")
        .and_then(|x| x.as_str())
        .unwrap_or("");
    if status != "OK" {
        let reason = data
            .pointer("/playabilityStatus/reason")
            .and_then(|x| x.as_str())
            .unwrap_or("видео недоступно");
        return Err(anyhow!("YouTube: {}", reason));
    }

    let formats = data
        .pointer("/streamingData/adaptiveFormats")
        .and_then(|x| x.as_array())
        .cloned()
        .unwrap_or_default();

    let audio: Vec<&Value> = formats
        .iter()
        .filter(|f| {
            f.get("mimeType")
                .and_then(|m| m.as_str())
                .map(|m| m.starts_with("audio/"))
                .unwrap_or(false)
                && f.get("url").and_then(|u| u.as_str()).is_some()
        })
        .collect();
    if audio.is_empty() {
        return Err(anyhow!("нет доступных аудио-форматов"));
    }

    let bitrate = |f: &&Value| -> u64 {
        f.get("bitrate")
            .and_then(|b| b.as_u64().or_else(|| b.as_str().and_then(|s| s.parse().ok())))
            .unwrap_or(0)
    };
    let is_mp4 = |f: &&Value| -> bool {
        f.get("mimeType")
            .and_then(|m| m.as_str())
            .map(|m| m.contains("mp4"))
            .unwrap_or(false)
    };

    let best = audio
        .iter()
        .copied()
        .filter(is_mp4)
        .max_by_key(bitrate)
        .or_else(|| audio.iter().copied().max_by_key(bitrate))
        .expect("audio is not empty");

    let url = best
        .get("url")
        .and_then(|u| u.as_str())
        .ok_or_else(|| anyhow!("нет ссылки на аудио"))?
        .to_string();
    let mime = best
        .get("mimeType")
        .and_then(|m| m.as_str())
        .unwrap_or("audio/mp4")
        .to_string();

    let title = data
        .pointer("/videoDetails/title")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    let artist = data
        .pointer("/videoDetails/author")
        .and_then(|x| x.as_str())
        .unwrap_or("")
        .to_string();
    let duration = data
        .pointer("/videoDetails/lengthSeconds")
        .and_then(|x| x.as_str().and_then(|s| s.parse().ok()).or_else(|| x.as_u64()))
        .unwrap_or(0);
    let thumbnail = data
        .pointer("/videoDetails/thumbnail/thumbnails")
        .and_then(|x| x.as_array())
        .and_then(|a| a.last())
        .and_then(|t| t.get("url"))
        .and_then(|u| u.as_str())
        .unwrap_or("")
        .to_string();

    Ok(Resolved {
        track: Track {
            id: video_id.to_string(),
            title: if title.is_empty() { video_id.to_string() } else { title },
            artist,
            duration,
            thumbnail,
            url: Some(url),
            cached_path: None,
        },
        mime,
    })
}

pub fn resolve(video_id: &str) -> Result<Resolved> {
    match resolve_innertube(video_id) {
        Ok(r) => Ok(r),
        Err(primary) => {
            let url = ytdlp::stream_url(video_id).map_err(|e| {
                anyhow!("{} (резервный способ: {})", primary, e)
            })?;
            Ok(Resolved {
                track: Track {
                    id: video_id.to_string(),
                    title: video_id.to_string(),
                    artist: String::new(),
                    duration: 0,
                    thumbnail: String::new(),
                    url: Some(url),
                    cached_path: None,
                },
                mime: "audio/mp4".to_string(),
            })
        }
    }
}

fn collect_radio(v: &Value, limit: usize, out: &mut Vec<Track>) {
    if out.len() >= limit {
        return;
    }
    match v {
        Value::Object(map) => {
            if let Some(item) = map.get("playlistPanelVideoRenderer") {
                if let Some(t) = parse_radio_item(item) {
                    out.push(t);
                }
                return;
            }
            for val in map.values() {
                collect_radio(val, limit, out);
                if out.len() >= limit {
                    return;
                }
            }
        }
        Value::Array(arr) => {
            for x in arr {
                collect_radio(x, limit, out);
                if out.len() >= limit {
                    return;
                }
            }
        }
        _ => {}
    }
}

fn parse_radio_item(v: &Value) -> Option<Track> {
    let id = v.get("videoId").and_then(|x| x.as_str())?.to_string();
    if id.is_empty() {
        return None;
    }
    let title = v.get("title").map(|x| text_of(Some(x))).unwrap_or_default();
    let byline = v
        .get("longBylineText")
        .map(|x| text_of(Some(x)))
        .unwrap_or_default();
    let artist = byline
        .split('•')
        .next()
        .unwrap_or("")
        .trim()
        .to_string();
    let duration = v
        .get("lengthText")
        .map(|x| parse_duration_text(&text_of(Some(x))))
        .unwrap_or(0);
    if duration < 20 || duration > 1200 {
        return None;
    }
    let thumbnail = v
        .pointer("/thumbnail/thumbnails")
        .and_then(|t| t.as_array())
        .and_then(|arr| arr.last())
        .and_then(|t| t.get("url"))
        .and_then(|u| u.as_str())
        .unwrap_or("")
        .to_string();
    Some(Track {
        id,
        title: if title.is_empty() { "Unknown".to_string() } else { title },
        artist: if artist.is_empty() { "Unknown".to_string() } else { artist },
        duration,
        thumbnail,
        url: None,
        cached_path: None,
    })
}

fn related_innertube(video_id: &str, limit: u32) -> Result<Vec<Track>> {
    let body = json!({
        "context": { "client": {
            "clientName": "WEB_REMIX",
            "clientVersion": "1.20241201.01.00",
            "hl": "ru",
            "gl": "RU"
        }},
        "videoId": video_id,
        "playlistId": format!("RDAMVM{}", video_id)
    });
    let data = innertube("next", &body, WEB_UA)?;
    let mut out = Vec::new();
    collect_radio(&data, limit as usize, &mut out);
    out.retain(|t| t.id != video_id);
    Ok(out)
}

pub fn related(video_id: &str, artist: &str, limit: u32) -> Result<Vec<Track>> {
    let want = if limit == 0 { 15 } else { limit as usize };
    if let Ok(list) = related_innertube(video_id, limit.max(15)) {
        if !list.is_empty() {
            return Ok(list.into_iter().take(want).collect());
        }
    }
    let q = artist.trim();
    if q.is_empty() {
        return Err(anyhow!("похожие треки не найдены"));
    }
    let list = search_ytm(q, (want as u32) + 5, YTM_SONGS)?;
    let out: Vec<Track> = list
        .into_iter()
        .filter(|t| t.id != video_id)
        .take(want)
        .collect();
    if out.is_empty() {
        return Err(anyhow!("похожие треки не найдены"));
    }
    Ok(out)
}

pub fn download(url: &str) -> Result<reqwest::blocking::Response> {
    let resp = http()?
        .get(url)
        .header("User-Agent", IOS_UA)
        .header("Range", "bytes=0-")
        .send()
        .context("загрузка аудио")?;
    let status = resp.status();
    if !status.is_success() {
        return Err(anyhow!("сервер аудио ответил HTTP {}", status.as_u16()));
    }
    Ok(resp)
}
