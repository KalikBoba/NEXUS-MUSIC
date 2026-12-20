use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Track {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub duration: u64,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub thumbnail: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cached_path: Option<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct CacheItem {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub duration: u64,
    pub path: String,
    pub size: u64,
}
