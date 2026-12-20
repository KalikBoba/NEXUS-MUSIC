package rustcore

import (
	"encoding/json"
	"strconv"
	"time"
)

const (
	searchTimeout  = 15 * time.Second
	audioTimeout   = 25 * time.Second
	cacheTimeout   = 10 * time.Minute
	smallTimeout   = 10 * time.Second
)

func Search(query string, limit int) ([]Track, error) {
	if limit <= 0 {
		limit = 8
	}
	out, err := run(searchTimeout, nil, "search", query, "--limit", strconv.Itoa(limit))
	if err != nil {
		return nil, err
	}
	var tracks []Track
	if err := json.Unmarshal(out, &tracks); err != nil {
		return nil, err
	}
	return tracks, nil
}

func GetAudioRaw(videoID string) (*Track, error) {
	out, err := run(audioTimeout, nil, "get-audio", videoID)
	if err != nil {
		return nil, err
	}
	var t Track
	if err := json.Unmarshal(out, &t); err != nil {
		return nil, err
	}
	return &t, nil
}

func YtdlpURL(videoID string) (string, error) {
	out, err := run(30*time.Second, nil, "stream-url", videoID)
	if err != nil {
		return "", err
	}
	var res struct {
		URL string `json:"url"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return "", err
	}
	if res.URL == "" {
		return "", nil
	}
	return res.URL, nil
}

func RelatedTracks(videoID, artist string, limit int) ([]Track, error) {
	if limit <= 0 {
		limit = 15
	}
	out, err := run(searchTimeout, nil, "related", videoID, "--artist", artist, "--limit", strconv.Itoa(limit))
	if err != nil {
		return nil, err
	}
	var tracks []Track
	if err := json.Unmarshal(out, &tracks); err != nil {
		return nil, err
	}
	return tracks, nil
}

func CacheTrim(limitMB int) (int, error) {
	if limitMB < 0 {
		limitMB = 0
	}
	out, err := run(cacheTimeout, nil, "cache-trim", "--limit-mb", strconv.Itoa(limitMB))
	if err != nil {
		return 0, err
	}
	var res struct {
		Removed int `json:"removed"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return 0, err
	}
	return res.Removed, nil
}

func CacheList() ([]CacheItem, error) {
	out, err := run(smallTimeout, nil, "cache-list")
	if err != nil {
		return nil, err
	}
	var items []CacheItem
	if err := json.Unmarshal(out, &items); err != nil {
		return nil, err
	}
	return items, nil
}

func CacheClear() (int, error) {
	out, err := run(cacheTimeout, nil, "cache-clear")
	if err != nil {
		return 0, err
	}
	var res struct {
		Removed int `json:"removed"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return 0, err
	}
	return res.Removed, nil
}

type AuthStatus struct {
	Registered bool    `json:"registered"`
	Login      *string `json:"login"`
}

func GetAuthStatus() (AuthStatus, error) {
	out, err := run(smallTimeout, nil, "auth-status")
	if err != nil {
		return AuthStatus{}, err
	}
	var res AuthStatus
	if err := json.Unmarshal(out, &res); err != nil {
		return AuthStatus{}, err
	}
	return res, nil
}

type credentials struct {
	Login    string `json:"login"`
	Password string `json:"password"`
}

func Register(login, password string) (string, error) {
	body, err := json.Marshal(credentials{Login: login, Password: password})
	if err != nil {
		return "", err
	}
	out, err := run(smallTimeout, body, "register")
	if err != nil {
		return "", err
	}
	var res struct {
		OK    bool   `json:"ok"`
		Login string `json:"login"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return "", err
	}
	if !res.OK {
		return "", nil
	}
	return res.Login, nil
}

func Login(login, password string) (bool, error) {
	body, err := json.Marshal(credentials{Login: login, Password: password})
	if err != nil {
		return false, err
	}
	out, err := run(smallTimeout, body, "login")
	if err != nil {
		return false, err
	}
	var res struct {
		OK bool `json:"ok"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return false, err
	}
	return res.OK, nil
}

func AutoLogin() (string, error) {
	out, err := run(smallTimeout, nil, "auto-login")
	if err != nil {
		return "", err
	}
	var res struct {
		Login *string `json:"login"`
	}
	if err := json.Unmarshal(out, &res); err != nil {
		return "", err
	}
	if res.Login == nil {
		return "", nil
	}
	return *res.Login, nil
}

func Logout() error {
	_, err := run(smallTimeout, nil, "logout")
	return err
}
