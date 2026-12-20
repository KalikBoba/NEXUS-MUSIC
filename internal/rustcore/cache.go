package rustcore

import (
	"strings"
	"sync"
	"time"
)

type searchEntry struct {
	tracks []Track
	at     time.Time
}

const searchTTL = 10 * time.Minute
const urlTTL = 45 * time.Minute

var (
	searchMu    sync.Mutex
	searchCache = map[string]searchEntry{}

	urlMu    sync.Mutex
	urlCache = map[string]urlEntry{}

	cacheMu      sync.Mutex
	cacheStarted = map[string]bool{}
	prefetchSem  = make(chan struct{}, 3)
)

type urlEntry struct {
	track Track
	at    time.Time
}

func copyTracks(src []Track) []Track {
	out := make([]Track, len(src))
	copy(out, src)
	return out
}

func SearchCached(query string, limit int) ([]Track, error) {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return []Track{}, nil
	}
	key := q + "|" + itoa(limit)

	searchMu.Lock()
	if e, ok := searchCache[key]; ok && time.Since(e.at) < searchTTL {
		tracks := copyTracks(e.tracks)
		searchMu.Unlock()
		return tracks, nil
	}
	searchMu.Unlock()

	tracks, err := Search(query, limit)
	if err != nil {
		return nil, err
	}
	if tracks == nil {
		tracks = []Track{}
	}

	searchMu.Lock()
	if len(searchCache) > 64 {
		searchCache = map[string]searchEntry{}
	}
	searchCache[key] = searchEntry{tracks: copyTracks(tracks), at: time.Now()}
	searchMu.Unlock()
	return tracks, nil
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	neg := n < 0
	if neg {
		n = -n
	}
	var b [20]byte
	i := len(b)
	for n > 0 {
		i--
		b[i] = byte('0' + n%10)
		n /= 10
	}
	if neg {
		i--
		b[i] = '-'
	}
	return string(b[i:])
}

func cachedURL(videoID string) (Track, bool) {
	urlMu.Lock()
	defer urlMu.Unlock()
	e, ok := urlCache[videoID]
	if !ok || time.Since(e.at) >= urlTTL {
		return Track{}, false
	}
	return e.track, true
}

func storeURL(track Track) {
	if track.URL == "" {
		return
	}
	urlMu.Lock()
	urlCache[track.ID] = urlEntry{track: track, at: time.Now()}
	urlMu.Unlock()
}

func dropURL(videoID string) {
	urlMu.Lock()
	delete(urlCache, videoID)
	urlMu.Unlock()
}

func GetAudio(videoID string) (*Track, error) {
	if t, ok := cachedURL(videoID); ok {
		startBackgroundCache(videoID)
		return &t, nil
	}
	return resolveAndRemember(videoID)
}

func RefreshAudio(videoID string) (*Track, error) {
	dropURL(videoID)
	return resolveAndRemember(videoID)
}

func resolveAndRemember(videoID string) (*Track, error) {
	raw, err := GetAudioRaw(videoID)
	if err != nil {
		return nil, err
	}
	if raw.CachedPath != "" {
		dropURL(videoID)
		return raw, nil
	}
	storeURL(*raw)
	startBackgroundCache(videoID)
	return raw, nil
}

func Prefetch(videoIDs []string) {
	for _, id := range videoIDs {
		if id == "" {
			continue
		}
		if _, ok := cachedURL(id); ok {
			continue
		}
		go func(id string) {
			prefetchSem <- struct{}{}
			defer func() { <-prefetchSem }()
			raw, err := GetAudioRaw(id)
			if err != nil {
				return
			}
			if raw.CachedPath != "" {
				dropURL(id)
				return
			}
			storeURL(*raw)
		}(id)
	}
}

type cacheCall struct {
	done  chan struct{}
	track *Track
	err   error
}

var (
	cacheCallsMu sync.Mutex
	cacheCalls   = map[string]*cacheCall{}
)

func CacheTrackShared(videoID string) (*Track, error) {
	cacheCallsMu.Lock()
	if c, ok := cacheCalls[videoID]; ok {
		cacheCallsMu.Unlock()
		<-c.done
		return c.track, c.err
	}
	c := &cacheCall{done: make(chan struct{})}
	cacheCalls[videoID] = c
	cacheCallsMu.Unlock()

	c.track, c.err = CacheTrack(videoID)
	close(c.done)

	cacheCallsMu.Lock()
	delete(cacheCalls, videoID)
	cacheCallsMu.Unlock()
	return c.track, c.err
}

func startBackgroundCache(videoID string) {
	cacheMu.Lock()
	if cacheStarted[videoID] {
		cacheMu.Unlock()
		return
	}
	cacheStarted[videoID] = true
	cacheMu.Unlock()

	go func() {
		defer func() {
			cacheMu.Lock()
			delete(cacheStarted, videoID)
			cacheMu.Unlock()
		}()
		if _, err := CacheTrackShared(videoID); err == nil {
			dropURL(videoID)
		}
	}()
}
