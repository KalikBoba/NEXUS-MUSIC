package paths

import (
	"os"
	"path/filepath"
	"runtime"
)

func DataDir() string {
	switch runtime.GOOS {
	case "windows", "darwin":
		if dir, err := os.UserConfigDir(); err == nil && dir != "" {
			return filepath.Join(dir, "nexus-music")
		}
	default:
		if xdg := os.Getenv("XDG_DATA_HOME"); xdg != "" {
			return filepath.Join(xdg, "nexus-music")
		}
		if home, err := os.UserHomeDir(); err == nil && home != "" {
			return filepath.Join(home, ".local", "share", "nexus-music")
		}
	}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		return filepath.Join(home, ".nexus-music")
	}
	return filepath.Join(os.TempDir(), "nexus-music")
}

func CacheDir() string {
	return filepath.Join(DataDir(), "cache")
}

func ToolsDir() string {
	dir, err := os.UserCacheDir()
	if err != nil || dir == "" {
		dir = os.TempDir()
	}
	return filepath.Join(dir, "nexus-music", "bin")
}
