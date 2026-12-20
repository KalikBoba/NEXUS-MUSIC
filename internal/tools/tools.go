package tools

import (
	"archive/zip"
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"

	"nexus-music/internal/paths"
)

var (
	mu     sync.RWMutex
	status = "Проверка инструментов..."
	ready  bool
)

func Status() string {
	mu.RLock()
	defer mu.RUnlock()
	if ready {
		return "Готово"
	}
	return status
}

func setStatus(s string) {
	mu.Lock()
	status = s
	mu.Unlock()
}

func Ready() bool {
	mu.RLock()
	defer mu.RUnlock()
	return ready
}

func ToolPath(name string) string {
	return toolPath(name)
}

func toolPath(name string) string {
	exe := name
	if runtime.GOOS == "windows" {
		exe = name + ".exe"
	}
	return filepath.Join(paths.ToolsDir(), exe)
}

func exists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir() && info.Size() > 0
}

func EnsureTools() error {
	defer func() {
		mu.Lock()
		ready = true
		mu.Unlock()
	}()

	if runtime.GOOS != "windows" {
		setStatus("Проверка yt-dlp...")
		if _, err := exec.LookPath("yt-dlp"); err != nil {
			setStatus("yt-dlp не найден в PATH")
		}
		return nil
	}

	dir := paths.ToolsDir()
	if err := os.MkdirAll(dir, 0o755); err != nil {
		setStatus("Ошибка папки инструментов")
		return err
	}

	if !exists(toolPath("yt-dlp")) {
		setStatus("Загрузка yt-dlp...")
		if err := downloadWithRetries(
			"https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe",
			toolPath("yt-dlp"), 5*1024*1024,
		); err != nil {
			setStatus("Ошибка загрузки yt-dlp")
			return fmt.Errorf("yt-dlp: %w", err)
		}
	}

	if !exists(toolPath("ffmpeg")) {
		setStatus("Загрузка ffmpeg...")
		if err := downloadFFmpeg(); err != nil {
			setStatus("Ошибка загрузки ffmpeg")
			return fmt.Errorf("ffmpeg: %w", err)
		}
	}

	setStatus("Инструменты готовы")
	return nil
}

func UpdateTools() (string, error) {
	if runtime.GOOS != "windows" {
		return "обновление доступно только на Windows", nil
	}
	url := "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
	dest := toolPath("yt-dlp")
	mu.Lock()
	status = "Обновление yt-dlp..."
	ready = false
	mu.Unlock()
	var lastErr error
	for attempt := 1; attempt <= 2; attempt++ {
		same, err := sameRemoteSize(url, dest)
		if err == nil && same {
			finishToolsUpdate()
			return "yt-dlp уже последней версии", nil
		}
		if err := downloadWithRetries(url, dest, 5*1024*1024); err != nil {
			lastErr = err
			continue
		}
		finishToolsUpdate()
		return "yt-dlp обновлён", nil
	}
	finishToolsUpdate()
	return "", fmt.Errorf("не удалось обновить yt-dlp: %w", lastErr)
}

func finishToolsUpdate() {
	mu.Lock()
	ready = true
	status = "Готово"
	mu.Unlock()
}

func sameRemoteSize(url, local string) (bool, error) {
	info, err := os.Stat(local)
	if err != nil || info.IsDir() || info.Size() == 0 {
		return false, fmt.Errorf("нет локального файла")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, "HEAD", url, nil)
	if err != nil {
		return false, err
	}
	req.Header.Set("User-Agent", "NEXUS-MUSIC/0.2")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return false, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return false, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	if resp.ContentLength <= 0 {
		return false, fmt.Errorf("размер неизвестен")
	}
	return resp.ContentLength == info.Size(), nil
}

func downloadWithRetries(url, dest string, minSize int64) error {
	var lastErr error
	for attempt := 1; attempt <= 3; attempt++ {
		if err := downloadFile(url, dest); err != nil {
			lastErr = err
			time.Sleep(time.Duration(attempt) * time.Second)
			continue
		}
		if info, err := os.Stat(dest); err != nil || info.Size() < minSize {
			lastErr = fmt.Errorf("файл повреждён или слишком мал")
			_ = os.Remove(dest)
			continue
		}
		return nil
	}
	return lastErr
}

func downloadFile(url, dest string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		return err
	}
	req.Header.Set("User-Agent", "NEXUS-MUSIC/0.2")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("HTTP %d", resp.StatusCode)
	}

	tmp := dest + ".tmp"
	_ = os.Remove(tmp)
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	cleanup := func() {
		_ = f.Close()
		_ = os.Remove(tmp)
	}

	if _, err := io.Copy(f, resp.Body); err != nil {
		cleanup()
		return err
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if err := os.Rename(tmp, dest); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	return nil
}

func downloadFFmpeg() error {
	url := "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"
	zipPath := toolPath("ffmpeg") + ".zip"

	if err := downloadWithRetries(url, zipPath, 10*1024*1024); err != nil {
		return err
	}
	defer os.Remove(zipPath)

	return extractFFmpeg(zipPath, toolPath("ffmpeg"))
}

func extractFFmpeg(zipPath, dest string) error {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return err
	}
	defer r.Close()

	for _, f := range r.File {
		name := strings.ToLower(f.Name)
		if !strings.HasSuffix(name, "ffmpeg.exe") {
			continue
		}
		rc, err := f.Open()
		if err != nil {
			return err
		}
		out, err := os.Create(dest + ".tmp")
		if err != nil {
			rc.Close()
			return err
		}
		_, copyErr := io.Copy(out, rc)
		rc.Close()
		closeErr := out.Close()
		if copyErr != nil {
			_ = os.Remove(dest + ".tmp")
			return copyErr
		}
		if closeErr != nil {
			_ = os.Remove(dest + ".tmp")
			return closeErr
		}
		return os.Rename(dest+".tmp", dest)
	}
	return fmt.Errorf("ffmpeg.exe не найден в архиве")
}
