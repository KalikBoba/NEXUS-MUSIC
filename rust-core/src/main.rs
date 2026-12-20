mod api;
mod auth;
mod cache;
mod paths;
mod track;
mod ytdlp;

use anyhow::{anyhow, Result};
use clap::{Parser, Subcommand};
use serde::Deserialize;
use serde_json::{json, Value};
use std::io::Read;

#[derive(Parser)]
#[command(name = "rust-core", about = "NEXUS MUSIC core")]
struct Cli {
    #[command(subcommand)]
    command: Commands,
}

#[derive(Subcommand)]
enum Commands {
    Search {
        query: String,
        #[arg(long, default_value_t = 8)]
        limit: u32,
    },
    GetAudio {
        video_id: String,
    },
    CacheTrack {
        video_id: String,
    },
    StreamUrl {
        video_id: String,
    },
    Related {
        video_id: String,
        #[arg(long, default_value = "")]
        artist: String,
        #[arg(long, default_value_t = 15)]
        limit: u32,
    },
    CacheList,
    CacheTrim {
        #[arg(long)]
        limit_mb: u64,
    },
    CacheClear,
    AuthStatus,
    Register,
    Login,
    AutoLogin,
    Logout,
}

#[derive(Deserialize)]
struct Credentials {
    login: String,
    password: String,
}

fn read_credentials() -> Result<Credentials> {
    let mut buf = String::new();
    std::io::stdin()
        .read_to_string(&mut buf)
        .map_err(|e| anyhow!("не удалось прочитать stdin: {}", e))?;
    serde_json::from_str::<Credentials>(&buf).map_err(|e| anyhow!("неверный формат данных: {}", e))
}

fn main() {
    let cli = Cli::parse();
    let result: Result<Value> = match cli.command {
        Commands::Search { query, limit } => {
            api::search(&query, limit).and_then(|t| Ok(serde_json::to_value(t)?))
        }
        Commands::GetAudio { video_id } => {
            cache::get_audio(&video_id).and_then(|t| Ok(serde_json::to_value(t)?))
        }
        Commands::CacheTrack { video_id } => {
            cache::cache_track(&video_id).and_then(|t| Ok(serde_json::to_value(t)?))
        }
        Commands::StreamUrl { video_id } => {
            ytdlp::stream_url(&video_id).and_then(|u| Ok(json!({ "url": u })))
        }
        Commands::Related { video_id, artist, limit } => {
            api::related(&video_id, &artist, limit).and_then(|t| Ok(serde_json::to_value(t)?))
        }
        Commands::CacheList => cache::cache_list().and_then(|t| Ok(serde_json::to_value(t)?)),
        Commands::CacheTrim { limit_mb } => {
            cache::cache_trim(limit_mb).and_then(|n| Ok(json!({ "removed": n })))
        }
        Commands::CacheClear => {
            cache::cache_clear().and_then(|n| Ok(json!({ "removed": n })))
        }
        Commands::AuthStatus => auth::status().and_then(|(registered, login)| {
            Ok(json!({ "registered": registered, "login": login }))
        }),
        Commands::Register => read_credentials().and_then(|c| {
            auth::register(&c.login, &c.password).and_then(|login| Ok(json!({ "ok": true, "login": login })))
        }),
        Commands::Login => read_credentials().and_then(|c| {
            auth::login(&c.login, &c.password)
                .and_then(|login| Ok(json!({ "ok": login.is_some(), "login": login })))
        }),
        Commands::AutoLogin => {
            auth::auto_login().and_then(|login| Ok(json!({ "login": login })))
        }
        Commands::Logout => auth::logout().and_then(|_| Ok(json!({ "ok": true }))),
    };

    match result {
        Ok(v) => println!("{}", v),
        Err(e) => {
            eprintln!("{}", json!({ "error": e.to_string() }));
            std::process::exit(1);
        }
    }
}
