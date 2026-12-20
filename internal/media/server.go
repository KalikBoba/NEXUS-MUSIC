package media

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

const streamUserAgent = "com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)"

const maxRangeChunk int64 = 1 << 20

func totalFromURL(raw string) int64 {
	u, err := url.Parse(raw)
	if err != nil {
		return 0
	}
	n, err := strconv.ParseInt(u.Query().Get("clen"), 10, 64)
	if err != nil || n < 0 {
		return 0
	}
	return n
}

func parseRange(rng string, total int64) (start, end int64) {
	start, end = 0, -1
	spec := strings.TrimPrefix(strings.TrimSpace(rng), "bytes=")
	if i := strings.Index(spec, ","); i >= 0 {
		spec = spec[:i]
	}
	parts := strings.SplitN(spec, "-", 2)
	if len(parts) != 2 {
		return start, end
	}
	a, b := strings.TrimSpace(parts[0]), strings.TrimSpace(parts[1])
	if a == "" {
		if n, err := strconv.ParseInt(b, 10, 64); err == nil && n > 0 && total > 0 {
			if n >= total {
				return 0, total - 1
			}
			return total - n, total - 1
		}
		return start, end
	}
	if n, err := strconv.ParseInt(a, 10, 64); err == nil && n >= 0 {
		start = n
	}
	if b != "" {
		if n, err := strconv.ParseInt(b, 10, 64); err == nil && n >= start {
			end = n
		}
	}
	return start, end
}

type streamEntry struct {
	primary string
}

type fbEntry struct {
	url string
	at  time.Time
}

type fbCall struct {
	done chan struct{}
	url  string
	err  error
}

const fallbackTTL = 30 * time.Minute

type Server struct {
	cacheDir string
	token    string
	listener net.Listener
	http     *http.Server

	mu      sync.RWMutex
	streams map[string]*streamEntry
	client  *http.Client

	resolveFallback func(videoID string) (string, error)
	fbMu            sync.Mutex
	fbCache         map[string]fbEntry
	fbCalls         map[string]*fbCall
}

func randomToken() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return hex.EncodeToString(b)
}

func Start(cacheDir string) (*Server, error) {
	_ = mime.AddExtensionType(".m4a", "audio/mp4")
	_ = mime.AddExtensionType(".webm", "audio/webm")

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	s := &Server{
		cacheDir: filepath.Clean(cacheDir),
		token:    randomToken(),
		listener: ln,
		streams:  map[string]*streamEntry{},
		fbCache:  map[string]fbEntry{},
		fbCalls:  map[string]*fbCall{},
		client: &http.Client{
			Transport: &http.Transport{
				Proxy:                 http.ProxyFromEnvironment,
				DialContext:           (&net.Dialer{Timeout: 10 * time.Second}).DialContext,
				TLSHandshakeTimeout:   10 * time.Second,
				ResponseHeaderTimeout: 15 * time.Second,
				IdleConnTimeout:       90 * time.Second,
			},
		},
	}
	s.http = &http.Server{Handler: http.HandlerFunc(s.handle)}
	go func() { _ = s.http.Serve(ln) }()
	return s, nil
}

func (s *Server) SetFallbackResolver(fn func(videoID string) (string, error)) {
	s.mu.Lock()
	s.resolveFallback = fn
	s.mu.Unlock()
}

func (s *Server) Close() {
	if s.http != nil {
		_ = s.http.Close()
	}
}

func (s *Server) baseURL() string {
	return "http://" + s.listener.Addr().String()
}

func (s *Server) FileURL(path string) string {
	name := filepath.Base(path)
	return fmt.Sprintf("%s/m/%s/%s", s.baseURL(), s.token, name)
}

func (s *Server) RegisterStream(videoID, remoteURL string) string {
	s.mu.Lock()
	s.streams[videoID] = &streamEntry{primary: remoteURL}
	s.mu.Unlock()
	return fmt.Sprintf("%s/s/%s/%s", s.baseURL(), s.token, videoID)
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

func (s *Server) handle(w http.ResponseWriter, r *http.Request) {
	switch {
	case strings.HasPrefix(r.URL.Path, "/m/"+s.token+"/"):
		s.handleFile(w, r, strings.TrimPrefix(r.URL.Path, "/m/"+s.token+"/"))
	case strings.HasPrefix(r.URL.Path, "/s/"+s.token+"/"):
		s.handleStream(w, r, strings.TrimPrefix(r.URL.Path, "/s/"+s.token+"/"))
	default:
		http.NotFound(w, r)
	}
}

func (s *Server) handleFile(w http.ResponseWriter, r *http.Request, name string) {
	if name == "" || name != filepath.Base(name) || strings.Contains(name, "..") {
		http.NotFound(w, r)
		return
	}
	full := filepath.Join(s.cacheDir, name)
	info, err := os.Stat(full)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}

	switch strings.ToLower(filepath.Ext(name)) {
	case ".m4a":
		w.Header().Set("Content-Type", "audio/mp4")
	case ".webm":
		w.Header().Set("Content-Type", "audio/webm")
	}
	w.Header().Set("Accept-Ranges", "bytes")
	http.ServeFile(w, r, full)
}

func (s *Server) fallbackURL(ctx context.Context, id string) (string, error) {
	s.fbMu.Lock()
	if e, ok := s.fbCache[id]; ok && time.Since(e.at) < fallbackTTL && e.url != "" {
		s.fbMu.Unlock()
		return e.url, nil
	}
	if c, ok := s.fbCalls[id]; ok {
		s.fbMu.Unlock()
		select {
		case <-c.done:
			return c.url, c.err
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
	c := &fbCall{done: make(chan struct{})}
	s.fbCalls[id] = c
	s.fbMu.Unlock()

	s.mu.RLock()
	resolver := s.resolveFallback
	s.mu.RUnlock()
	if resolver == nil {
		c.err = errors.New("резервный источник не настроен")
	} else {
		c.url, c.err = resolver(id)
	}
	close(c.done)

	s.fbMu.Lock()
	delete(s.fbCalls, id)
	if c.err == nil && c.url != "" {
		if len(s.fbCache) > 64 {
			s.fbCache = map[string]fbEntry{}
		}
		s.fbCache[id] = fbEntry{url: c.url, at: time.Now()}
	}
	s.fbMu.Unlock()
	return c.url, c.err
}

func (s *Server) copyRange(ctx context.Context, w io.Writer, rawURL string, start, end int64) (int64, error) {
	need := end - start + 1
	if need <= 0 {
		return 0, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("User-Agent", streamUserAgent)
	req.Header.Set("Range", fmt.Sprintf("bytes=%d-%d", start, end))

	resp, err := s.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		return 0, fmt.Errorf("источник ответил HTTP %d", resp.StatusCode)
	}
	if resp.StatusCode == http.StatusOK && start > 0 {
		return 0, errors.New("источник проигнорировал Range")
	}
	n, err := io.CopyN(w, resp.Body, need)
	if err == io.EOF {
		if n >= need {
			return n, nil
		}
		return n, io.ErrUnexpectedEOF
	}
	return n, err
}

func (s *Server) handleStream(w http.ResponseWriter, r *http.Request, id string) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !validID(id) {
		http.NotFound(w, r)
		return
	}
	s.mu.RLock()
	entry := s.streams[id]
	s.mu.RUnlock()
	if entry == nil || entry.primary == "" {
		http.NotFound(w, r)
		return
	}

	ctx := r.Context()
	total := totalFromURL(entry.primary)
	start, end := parseRange(r.Header.Get("Range"), total)

	if total <= 0 {
		chunkEnd := start + maxRangeChunk - 1
		if end >= start && end < chunkEnd {
			chunkEnd = end
		}
		if w.Header().Get("Content-Type") == "" {
			w.Header().Set("Content-Type", "audio/mp4")
		}
		setRangeHeaders(w, start, chunkEnd, 0)
		if r.Method == http.MethodHead {
			return
		}
		if n, err := s.copyRange(ctx, w, entry.primary, start, chunkEnd); err == nil || n > 0 {
			_ = n
			return
		}
		fb, err := s.fallbackURL(ctx, id)
		if err != nil {
			return
		}
		_, _ = s.copyRange(ctx, w, fb, start, chunkEnd)
		return
	}

	if start >= total {
		w.Header().Set("Content-Range", fmt.Sprintf("bytes */%d", total))
		http.Error(w, "range not satisfiable", http.StatusRequestedRangeNotSatisfiable)
		return
	}
	if end < start || end >= total {
		end = total - 1
	}

	w.Header().Set("Content-Type", "audio/mp4")
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Cache-Control", "no-store")
	setRangeHeaders(w, start, end, total)
	w.WriteHeader(http.StatusPartialContent)
	if r.Method == http.MethodHead {
		return
	}
	flusher, _ := w.(http.Flusher)

	offset := start
	primaryFailed := false
	for offset <= end {
		chunkEnd := offset + maxRangeChunk - 1
		if chunkEnd > end {
			chunkEnd = end
		}
		usePrimary := !primaryFailed && offset < maxRangeChunk

		var n int64
		var err error
		if usePrimary {
			n, err = s.copyRange(ctx, w, entry.primary, offset, chunkEnd)
			if err == nil && n > 0 {
				offset += n
				if flusher != nil {
					flusher.Flush()
				}
				continue
			}
			primaryFailed = true
			offset += n
			if offset > end {
				break
			}
			if ctx.Err() != nil {
				return
			}
			chunkEnd = offset + maxRangeChunk - 1
			if chunkEnd > end {
				chunkEnd = end
			}
		}

		fb, ferr := s.fallbackURL(ctx, id)
		if ferr != nil || fb == "" {
			return
		}
		n, err = s.copyRange(ctx, w, fb, offset, chunkEnd)
		offset += n
		if flusher != nil {
			flusher.Flush()
		}
		if err != nil {
			return
		}
	}
}

func setRangeHeaders(w http.ResponseWriter, start, end, total int64) {
	w.Header().Set("Accept-Ranges", "bytes")
	if total > 0 {
		w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, end, total))
		w.Header().Set("Content-Length", strconv.FormatInt(end-start+1, 10))
		w.WriteHeader(http.StatusPartialContent)
		return
	}
	w.Header().Set("Content-Range", fmt.Sprintf("bytes %d-%d/*", start, end))
}
