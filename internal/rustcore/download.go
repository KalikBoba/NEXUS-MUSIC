package rustcore

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"nexus-music/internal/paths"
)

const downloadChunk int64 = 1 << 20

const audioUserAgent = "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)"

type metaFile struct {
	ID        string `json:"id"`
	Title     string `json:"title"`
	Artist    string `json:"artist"`
	Duration  uint64 `json:"duration"`
	Thumbnail string `json:"thumbnail"`
	File      string `json:"file"`
}

func findCachedPath(videoID string) string {
	if !validID(videoID) {
		return ""
	}
	dir := paths.CacheDir()
	for _, ext := range []string{"m4a", "webm"} {
		p := filepath.Join(dir, videoID+"."+ext)
		if info, err := os.Stat(p); err == nil && !info.IsDir() && info.Size() > 0 {
			return p
		}
	}
	return ""
}

func validID(id string) bool {
	if id == "" || len(id) > 64 {
		return false
	}
	for _, r := range id {
		ok := (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_'
		if !ok {
			return false
		}
	}
	return true
}

func cachedTrackFromDisk(videoID string) *Track {
	p := findCachedPath(videoID)
	if p == "" {
		return nil
	}
	t := &Track{ID: videoID, Title: videoID, CachedPath: p}
	metaPath := filepath.Join(paths.CacheDir(), videoID+".json")
	if raw, err := os.ReadFile(metaPath); err == nil {
		var m metaFile
		if json.Unmarshal(raw, &m) == nil {
			if m.Title != "" {
				t.Title = m.Title
			}
			t.Artist = m.Artist
			t.Duration = m.Duration
			t.Thumbnail = m.Thumbnail
		}
	}
	return t
}

func CacheTrack(videoID string) (*Track, error) {
	if !validID(videoID) {
		return nil, errors.New("некорректный идентификатор видео")
	}
	if t := cachedTrackFromDisk(videoID); t != nil {
		return t, nil
	}

	raw, err := GetAudioRaw(videoID)
	if err == nil && raw.CachedPath != "" {
		return raw, nil
	}
	if err == nil && raw.URL != "" {
		if track, retry, derr := downloadToCache(videoID, raw); derr == nil {
			return track, nil
		} else if !retry {
			return nil, derr
		}
	}

	base := raw
	if base == nil {
		base = &Track{ID: videoID, Title: videoID}
	}
	url2, uerr := YtdlpURL(videoID)
	if uerr != nil || url2 == "" {
		if err != nil {
			return nil, err
		}
		if uerr != nil {
			return nil, uerr
		}
		return nil, errors.New("не удалось получить ссылку для загрузки")
	}
	raw2 := *base
	raw2.URL = url2

	track, retry, derr := downloadToCache(videoID, &raw2)
	if derr != nil {
		if retry {
			if fresh, ferr := RefreshAudio(videoID); ferr == nil {
				if fresh.CachedPath != "" {
					return fresh, nil
				}
				if fresh.URL != "" {
					if t2, _, e2 := downloadToCache(videoID, fresh); e2 == nil {
						return t2, nil
					}
				}
			}
		}
		return nil, derr
	}
	return track, nil
}

func urlTotal(rawURL string) int64 {
	u, err := url.Parse(rawURL)
	if err != nil {
		return 0
	}
	n, err := strconv.ParseInt(u.Query().Get("clen"), 10, 64)
	if err != nil || n < 0 {
		return 0
	}
	return n
}

func totalFromContentRange(cr string) int64 {
	if cr == "" {
		return 0
	}
	i := strings.LastIndex(cr, "/")
	if i < 0 {
		return 0
	}
	n, err := strconv.ParseInt(strings.TrimSpace(cr[i+1:]), 10, 64)
	if err != nil {
		return 0
	}
	return n
}

func downloadToCache(videoID string, raw *Track) (*Track, bool, error) {
	dir := paths.CacheDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return nil, false, err
	}
	ext := "m4a"
	lowerURL := strings.ToLower(raw.URL)
	if strings.Contains(lowerURL, "mime=audio%2fwebm") || strings.Contains(lowerURL, "mime=audio/webm") {
		ext = "webm"
	}
	finalPath := filepath.Join(dir, videoID+"."+ext)
	tmpPath := finalPath + ".part"

	f, err := os.Create(tmpPath)
	if err != nil {
		return nil, false, err
	}
	fail := func(retry bool, err error) (*Track, bool, error) {
		_ = f.Close()
		_ = os.Remove(tmpPath)
		return nil, retry, err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	total := urlTotal(raw.URL)
	var offset int64
	for {
		end := offset + downloadChunk - 1
		if total > 0 && end >= total {
			end = total - 1
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw.URL, nil)
		if err != nil {
			return fail(false, err)
		}
		req.Header.Set("User-Agent", audioUserAgent)
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", offset, end))

		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return fail(true, err)
		}
		if resp.StatusCode == http.StatusForbidden || resp.StatusCode == http.StatusGone {
			resp.Body.Close()
			return fail(true, fmt.Errorf("сервер аудио отклонил ссылку (HTTP %d)", resp.StatusCode))
		}
		if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
			resp.Body.Close()
			return fail(false, fmt.Errorf("сервер аудио ответил HTTP %d", resp.StatusCode))
		}
		if total <= 0 {
			if t := totalFromContentRange(resp.Header.Get("Content-Range")); t > 0 {
				total = t
			} else if resp.ContentLength > 0 {
				total = resp.ContentLength
			}
		}
		if resp.StatusCode == http.StatusOK && offset > 0 {
			resp.Body.Close()
			if _, err := f.Seek(0, io.SeekStart); err != nil {
				return fail(false, err)
			}
			if err := f.Truncate(0); err != nil {
				return fail(false, err)
			}
			offset = 0
			continue
		}

		n, copyErr := io.Copy(f, resp.Body)
		resp.Body.Close()
		if copyErr != nil {
			return fail(true, copyErr)
		}
		offset += n
		if total > 0 {
			if offset >= total {
				break
			}
		} else if n < downloadChunk {
			break
		}
		if n == 0 {
			break
		}
	}

	if err := f.Close(); err != nil {
		_ = os.Remove(tmpPath)
		return nil, false, err
	}
	if info, err := os.Stat(tmpPath); err != nil || info.Size() == 0 {
		_ = os.Remove(tmpPath)
		return nil, true, errors.New("загружено 0 байт")
	}
	if err := os.Rename(tmpPath, finalPath); err != nil {
		_ = os.Remove(tmpPath)
		return nil, false, err
	}

	meta := metaFile{
		ID:        videoID,
		Title:     raw.Title,
		Artist:    raw.Artist,
		Duration:  raw.Duration,
		Thumbnail: raw.Thumbnail,
		File:      filepath.Base(finalPath),
	}
	if b, err := json.Marshal(meta); err == nil {
		_ = os.WriteFile(filepath.Join(dir, videoID+".json"), b, 0o644)
	}

	out := *raw
	out.URL = ""
	out.CachedPath = finalPath
	return &out, false, nil
}
