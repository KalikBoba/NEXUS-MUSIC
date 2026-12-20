package rustcore

type Track struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Artist     string `json:"artist"`
	Duration   uint64 `json:"duration"`
	Thumbnail  string `json:"thumbnail,omitempty"`
	URL        string `json:"url,omitempty"`
	CachedPath string `json:"cached_path,omitempty"`
}

type CacheItem struct {
	ID       string `json:"id"`
	Title    string `json:"title,omitempty"`
	Artist   string `json:"artist,omitempty"`
	Duration uint64 `json:"duration,omitempty"`
	Path     string `json:"path"`
	Size     uint64 `json:"size"`
}
