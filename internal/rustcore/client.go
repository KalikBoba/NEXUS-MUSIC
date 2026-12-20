package rustcore

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
)

func HideWindowCmd(cmd *exec.Cmd) {
	hideWindow(cmd)
}

func binaryPath() (string, error) {
	name := "rust-core"
	if runtime.GOOS == "windows" {
		name = "rust-core.exe"
	}

	var candidates []string
	if exe, err := os.Executable(); err == nil {
		dir := filepath.Dir(exe)
		candidates = append(candidates,
			filepath.Join(dir, name),
			filepath.Join(dir, "rust-core", "target", "release", name),
			filepath.Join(dir, "..", "rust-core", "target", "release", name),
		)
	}
	if wd, err := os.Getwd(); err == nil {
		dir := wd
		for i := 0; i < 4; i++ {
			candidates = append(candidates,
				filepath.Join(dir, "bin", name),
				filepath.Join(dir, "rust-core", "target", "release", name),
			)
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && !info.IsDir() {
			return c, nil
		}
	}
	return "", fmt.Errorf("файл %s не найден рядом с приложением — пересоберите проект (task build)", name)
}

func run(timeout time.Duration, stdin []byte, args ...string) ([]byte, error) {
	bin, err := binaryPath()
	if err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	cmd := exec.CommandContext(ctx, bin, args...)
	hideWindow(cmd)
	if stdin != nil {
		cmd.Stdin = bytes.NewReader(stdin)
	}
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	out, err := cmd.Output()
	if err != nil {
		if ctx.Err() == context.DeadlineExceeded {
			return nil, fmt.Errorf("rust-core не ответил за %s", timeout)
		}
		if ee, ok := err.(*exec.ExitError); ok {
			var e struct {
				Error string `json:"error"`
			}
			if json.Unmarshal(stderr.Bytes(), &e) == nil && e.Error != "" {
				return nil, errors.New(e.Error)
			}
			msg := bytes.TrimSpace(stderr.Bytes())
			if len(msg) > 0 {
				return nil, errors.New(string(msg))
			}
			return nil, fmt.Errorf("rust-core завершился с кодом %d", ee.ExitCode())
		}
		return nil, err
	}
	return out, nil
}
