use crate::paths::bin_dir;
use anyhow::{anyhow, Result};
use std::process::Command;

pub fn tool(name: &str) -> String {
    #[cfg(windows)]
    let exe_name = format!("{}.exe", name);
    #[cfg(not(windows))]
    let exe_name = name.to_string();

    if let Some(dir) = bin_dir() {
        let exe = dir.join(&exe_name);
        if exe.exists() {
            return exe.to_string_lossy().to_string();
        }
    }
    exe_name
}

#[cfg(windows)]
fn hide_console(cmd: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_cmd: &mut Command) {}

fn run_ytdlp(args: &[&str]) -> Result<String> {
    let mut full_args: Vec<String> = Vec::new();

    if let Some(dir) = bin_dir() {
        if dir.join("ffmpeg.exe").exists() || dir.join("ffmpeg").exists() {
            full_args.push("--ffmpeg-location".to_string());
            full_args.push(dir.to_string_lossy().to_string());
        }
    }
    for a in args {
        full_args.push(a.to_string());
    }

    let mut cmd = Command::new(tool("yt-dlp"));
    cmd.args(&full_args);
    hide_console(&mut cmd);
    let out = cmd.output()?;
    if !out.status.success() {
        return Err(anyhow!(
            "yt-dlp: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

#[derive(Debug, Clone)]
pub struct FallbackTrack {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub duration: u64,
    pub thumbnail: String,
}

pub fn search(query: &str, limit: u32) -> Result<Vec<FallbackTrack>> {
    let search_arg = format!("ytsearch{}:{}", limit, query);
    let stdout = run_ytdlp(&[
        "--dump-json",
        "--flat-playlist",
        "--no-warnings",
        "--socket-timeout",
        "10",
        &search_arg,
    ])?;

    let mut tracks = Vec::new();
    for line in stdout.lines() {
        if line.trim().is_empty() {
            continue;
        }
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(line) {
            let id = v.get("id").and_then(|x| x.as_str()).unwrap_or("").to_string();
            if id.is_empty() {
                continue;
            }
            let title = v
                .get("title")
                .and_then(|x| x.as_str())
                .unwrap_or("Unknown")
                .to_string();
            let artist = v
                .get("channel")
                .or_else(|| v.get("uploader"))
                .and_then(|x| x.as_str())
                .unwrap_or("Unknown")
                .to_string();
            let duration = v.get("duration").and_then(|x| x.as_u64()).unwrap_or(0);
            let thumbnail = v
                .get("thumbnail")
                .and_then(|x| x.as_str())
                .unwrap_or("")
                .to_string();
            tracks.push(FallbackTrack {
                id,
                title,
                artist,
                duration,
                thumbnail,
            });
        }
    }
    Ok(tracks)
}

pub fn stream_url(video_id: &str) -> Result<String> {
    let url = format!("https://www.youtube.com/watch?v={}", video_id);
    let stdout = run_ytdlp(&[
        "-g",
        "-f",
        "bestaudio[ext=m4a]/bestaudio",
        "--no-warnings",
        "--socket-timeout",
        "15",
        "--extractor-args",
        "youtube:player_client=visionos",
        &url,
    ])?;
    let first = stdout.lines().next().unwrap_or("").trim().to_string();
    if first.is_empty() {
        return Err(anyhow!("yt-dlp не вернул ссылку на аудио"));
    }
    Ok(first)
}
