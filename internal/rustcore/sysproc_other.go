//go:build !windows

package rustcore

import "os/exec"

func hideWindow(cmd *exec.Cmd) {}
