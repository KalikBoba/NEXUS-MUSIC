package service

import (
	"nexus-music/internal/media"
	"nexus-music/internal/rustcore"
	"nexus-music/internal/tools"
)

type MusicService struct {
	Media *media.Server
}

func (m *MusicService) playable(t *rustcore.Track) *rustcore.Track {
	if t == nil || m.Media == nil {
		return t
	}
	if t.CachedPath != "" {
		t.URL = m.Media.FileURL(t.CachedPath)
	} else if t.URL != "" && t.ID != "" {
		t.URL = m.Media.RegisterStream(t.ID, t.URL)
	}
	return t
}

func (m *MusicService) SearchMusic(query string, limit int) ([]rustcore.Track, error) {
	tracks, err := rustcore.SearchCached(query, limit)
	if err != nil {
		return nil, err
	}
	prefetch := make([]string, 0, 3)
	for i, t := range tracks {
		if i >= 3 {
			break
		}
		prefetch = append(prefetch, t.ID)
	}
	rustcore.Prefetch(prefetch)
	return tracks, nil
}

func (m *MusicService) PlayMusic(videoID string) (*rustcore.Track, error) {
	t, err := rustcore.GetAudio(videoID)
	if err != nil {
		return nil, err
	}
	return m.playable(t), nil
}

func (m *MusicService) RefreshAudio(videoID string) (*rustcore.Track, error) {
	t, err := rustcore.RefreshAudio(videoID)
	if err != nil {
		return nil, err
	}
	return m.playable(t), nil
}

func (m *MusicService) DownloadMusic(videoID string) (*rustcore.Track, error) {
	t, err := rustcore.CacheTrackShared(videoID)
	if err != nil {
		return nil, err
	}
	return m.playable(t), nil
}

func (m *MusicService) CacheList() ([]rustcore.CacheItem, error) {
	return rustcore.CacheList()
}

func (m *MusicService) CacheClear() (int, error) {
	return rustcore.CacheClear()
}

func (m *MusicService) Register(login, password string) (string, error) {
	return rustcore.Register(login, password)
}

func (m *MusicService) Login(login, password string) (bool, error) {
	return rustcore.Login(login, password)
}

func (m *MusicService) AuthStatus() (rustcore.AuthStatus, error) {
	return rustcore.GetAuthStatus()
}

func (m *MusicService) AutoLogin() (string, error) {
	return rustcore.AutoLogin()
}

func (m *MusicService) Logout() error {
	return rustcore.Logout()
}

type ToolState struct {
	Ready   bool   `json:"ready"`
	Message string `json:"message"`
}

func (m *MusicService) ToolsState() ToolState {
	return ToolState{Ready: tools.Ready(), Message: tools.Status()}
}
