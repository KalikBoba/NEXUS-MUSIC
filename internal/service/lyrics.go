package service

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

type Lyrics struct {
	Synced       string `json:"synced"`
	Plain        string `json:"plain"`
	Instrumental bool   `json:"instrumental"`
}

type lrclibItem struct {
	TrackName    string  `json:"trackName"`
	ArtistName   string  `json:"artistName"`
	Duration     float64 `json:"duration"`
	Instrumental bool    `json:"instrumental"`
	PlainLyrics  string  `json:"plainLyrics"`
	SyncedLyrics string  `json:"syncedLyrics"`
}

var (
	lyricsClient = &http.Client{Timeout: 7 * time.Second}
	bracketsRe   = regexp.MustCompile(`[\(\[\{][^\)\]\}]*[\)\]\}]`)
	junkWordsRe  = regexp.MustCompile(`(?i)\b(official\s+(video|audio|music\s+video)|lyric\s+video|lyrics|m/v|hd|hq|клип|премьера|премьера\s+клипа)\b`)
	nonAlnumRe   = regexp.MustCompile(`[^a-zа-я0-9]+`)
)

func (m *MusicService) Lyrics(title, artist string, duration int) (*Lyrics, error) {
	title = strings.TrimSpace(title)
	artist = strings.TrimSpace(artist)
	if title == "" {
		return nil, fmt.Errorf("нет названия трека")
	}
	for _, q := range lyricQueries(title, artist) {
		items := lrclibSearch(q)
		if best := pickLyrics(items, title, artist, duration); best != nil {
			return best, nil
		}
	}
	return &Lyrics{}, nil
}

func normalizeText(s string) string {
	return strings.TrimSpace(nonAlnumRe.ReplaceAllString(strings.ToLower(s), " "))
}

func lyricQueries(title, artist string) []string {
	var qs []string
	add := func(s string) {
		s = strings.Join(strings.Fields(s), " ")
		if s == "" {
			return
		}
		for _, q := range qs {
			if strings.EqualFold(q, s) {
				return
			}
		}
		qs = append(qs, s)
	}

	clean := func(s string) string {
		s = bracketsRe.ReplaceAllString(s, " ")
		s = junkWordsRe.ReplaceAllString(s, " ")
		return strings.Join(strings.Fields(s), " ")
	}

	base := clean(title)
	if i := strings.Index(base, " - "); i > 0 {
		left := strings.TrimSpace(base[:i])
		right := strings.TrimSpace(base[i+3:])
		add(right + " " + left)
		add(right)
	}
	add(base + " " + artist)
	add(base)
	if raw := strings.TrimSpace(title); raw != base {
		add(raw)
	}
	if artist == "" || strings.EqualFold(artist, "unknown") {
		return qs
	}
	add(artist + " " + base)
	return qs
}

func lrclibSearch(q string) []lrclibItem {
	u := "https://lrclib.net/api/search?q=" + url.QueryEscape(q)
	req, err := http.NewRequest(http.MethodGet, u, nil)
	if err != nil {
		return nil
	}
	req.Header.Set("User-Agent", "NEXUS-MUSIC/0.3 (local desktop player)")
	req.Header.Set("Accept", "application/json")
	resp, err := lyricsClient.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil
	}
	var items []lrclibItem
	if err := json.Unmarshal(body, &items); err != nil {
		return nil
	}
	return items
}

func pickLyrics(items []lrclibItem, title, artist string, duration int) *Lyrics {
	nt := normalizeText(title)
	na := normalizeText(artist)
	bestScore := 0
	var best *lrclibItem

	for i := range items {
		it := &items[i]
		if it.PlainLyrics == "" && it.SyncedLyrics == "" && !it.Instrumental {
			continue
		}
		score := 0
		itTitle := normalizeText(it.TrackName)
		if itTitle != "" && (strings.Contains(nt, itTitle) || strings.Contains(itTitle, nt)) {
			score += 3
		}
		itArtist := normalizeText(it.ArtistName)
		if na != "" && na != "unknown" && itArtist != "" &&
			(strings.Contains(na, itArtist) || strings.Contains(itArtist, na)) {
			score += 2
		}
		if duration > 0 && it.Duration > 0 {
			diff := it.Duration - float64(duration)
			if diff < 0 {
				diff = -diff
			}
			switch {
			case diff <= 3:
				score += 4
			case diff <= 10:
				score += 2
			case diff <= 25:
				score += 1
			default:
				score -= 2
			}
		}
		if it.SyncedLyrics != "" {
			score++
		}
		if score > bestScore {
			bestScore = score
			best = it
		}
	}
	if best == nil || bestScore < 3 {
		return nil
	}
	return &Lyrics{
		Synced:       best.SyncedLyrics,
		Plain:        best.PlainLyrics,
		Instrumental: best.Instrumental,
	}
}
