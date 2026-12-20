package service

import (
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"unicode"

	"nexus-music/internal/rustcore"
	"nexus-music/internal/tools"

	"github.com/wailsapp/wails/v3/pkg/application"
)

var CloseToTray atomic.Bool

func (m *MusicService) SetCloseToTray(on bool) {
	CloseToTray.Store(on)
}

func (m *MusicService) PickFolder() (string, error) {
	app := application.Get()
	if app == nil {
		return "", errors.New("окно приложения не готово")
	}
	path, err := app.Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		CanCreateDirectories(true).
		SetTitle("Выберите папку для сохранения").
		PromptForSingleSelection()
	if err != nil {
		return "", nil
	}
	return path, nil
}

func (m *MusicService) SaveText(defaultName, content string) (string, error) {
	app := application.Get()
	if app == nil {
		return "", errors.New("окно приложения не готово")
	}
	path, err := app.Dialog.SaveFile().
		SetMessage("Сохранить файл").
		SetFilename(defaultName).
		AddFilter("JSON", "*.json").
		PromptForSingleSelection()
	if err != nil || path == "" {
		return "", nil
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		return "", err
	}
	return path, nil
}

func (m *MusicService) ImportText() (string, error) {
	app := application.Get()
	if app == nil {
		return "", errors.New("окно приложения не готово")
	}
	path, err := app.Dialog.OpenFile().
		SetTitle("Импорт плейлистов").
		AddFilter("JSON", "*.json").
		PromptForSingleSelection()
	if err != nil || path == "" {
		return "", nil
	}
	info, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	if info.Size() > 4*1024*1024 {
		return "", errors.New("файл слишком большой")
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

func (m *MusicService) CacheTrim(limitMB int) (int, error) {
	return rustcore.CacheTrim(limitMB)
}

func (m *MusicService) RelatedTracks(videoID, artist string, limit int) ([]rustcore.Track, error) {
	return rustcore.RelatedTracks(videoID, artist, limit)
}

func (m *MusicService) UpdateTools() (string, error) {
	return tools.UpdateTools()
}

func sanitizeName(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r == '<' || r == '>' || r == ':' || r == '"' || r == '/' || r == '\\' || r == '|' || r == '?' || r == '*':
			continue
		case r < 32 || unicode.IsControl(r):
			continue
		default:
			b.WriteRune(r)
		}
	}
	out := strings.TrimSpace(strings.TrimRight(b.String(), ". "))
	if len([]rune(out)) > 120 {
		out = string([]rune(out)[:120])
	}
	return out
}

func uniquePath(path string) string {
	if _, err := os.Stat(path); err != nil {
		return path
	}
	ext := filepath.Ext(path)
	base := strings.TrimSuffix(path, ext)
	for i := 2; i < 1000; i++ {
		p := base + " (" + itoa(i) + ")" + ext
		if _, err := os.Stat(p); err != nil {
			return p
		}
	}
	return path
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	var buf [20]byte
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	return string(buf[i:])
}

func findFFmpeg() string {
	exe := "ffmpeg"
	if runtime.GOOS == "windows" {
		exe = "ffmpeg.exe"
		if p := tools.ToolPath("ffmpeg"); p != "" {
			if info, err := os.Stat(p); err == nil && !info.IsDir() {
				return p
			}
		}
	}
	if p, err := exec.LookPath(exe); err == nil {
		return p
	}
	return ""
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		_ = os.Remove(dst)
		return err
	}
	if err := out.Close(); err != nil {
		_ = os.Remove(dst)
		return err
	}
	return nil
}

func (m *MusicService) SaveTrack(videoID, title, artist, folder string) (string, error) {
	t, err := rustcore.CacheTrackShared(videoID)
	if err != nil {
		return "", err
	}
	src := t.CachedPath
	if src == "" {
		return "", errors.New("файл трека не найден в кэше")
	}
	name := sanitizeName(strings.TrimSpace(artist + " - " + title))
	if name == "" {
		name = videoID
	}

	var dest string
	if strings.TrimSpace(folder) == "" {
		app := application.Get()
		if app == nil {
			return "", errors.New("окно приложения не готово")
		}
		chosen, err := app.Dialog.SaveFile().
			SetMessage("Сохранить трек" + name).
			SetFilename(name + ".mp3").
			AddFilter("MP3", "*.mp3").
			AddFilter("Аудио", "*.m4a;*.webm").
			PromptForSingleSelection()
		if err != nil || chosen == "" {
			return "", nil
		}
		dest = chosen
		if filepath.Ext(dest) == "" {
			dest += ".mp3"
		}
	} else {
		if err := os.MkdirAll(folder, 0o755); err != nil {
			return "", err
		}
		dest = uniquePath(filepath.Join(folder, name+".mp3"))
	}

	ffmpeg := findFFmpeg()
	if ffmpeg != "" {
		args := []string{
			"-hide_banner", "-loglevel", "error", "-y",
			"-i", src, "-vn", "-c:a", "libmp3lame", "-b:a", "320k",
			"-id3v2_version", "3",
			"-metadata", "title=" + title,
			"-metadata", "artist=" + artist,
			dest,
		}
		cmd := exec.Command(ffmpeg, args...)
		rustcore.HideWindowCmd(cmd)
		if out, err := cmd.CombinedOutput(); err == nil {
			return dest, nil
		} else {
			_ = os.Remove(dest)
			if !strings.HasSuffix(strings.ToLower(dest), ".m4a") && !strings.HasSuffix(strings.ToLower(dest), ".webm") {
				dest = strings.TrimSuffix(dest, filepath.Ext(dest)) + ".m4a"
				dest = uniquePath(dest)
			}
			if cerr := copyFile(src, dest); cerr != nil {
				return "", errors.New(strings.TrimSpace(string(out)))
			}
			return dest, nil
		}
	}

	if !strings.HasSuffix(strings.ToLower(dest), ".m4a") && !strings.HasSuffix(strings.ToLower(dest), ".webm") {
		dest = strings.TrimSuffix(dest, filepath.Ext(dest)) + filepath.Ext(src)
	}
	if err := copyFile(src, dest); err != nil {
		return "", err
	}
	return dest, nil
}
