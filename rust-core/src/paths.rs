use std::path::PathBuf;

pub fn data_dir() -> PathBuf {
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("nexus-music")
}

pub fn cache_dir() -> PathBuf {
    data_dir().join("cache")
}

pub fn bin_dir() -> Option<PathBuf> {
    dirs::cache_dir().map(|c| c.join("nexus-music").join("bin"))
}

pub fn account_file() -> PathBuf {
    data_dir().join("account.json")
}

pub fn session_file() -> PathBuf {
    data_dir().join("session")
}
