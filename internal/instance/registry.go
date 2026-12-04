package instance

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
)

// Record describes a running DroidLens server instance.
type Record struct {
	PID       int    `json:"pid"`
	URL       string `json:"url"`
	Dir       string `json:"dir"`
	StartedAt string `json:"startedAt"`
}

func registryDir() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	dir := filepath.Join(home, ".droidlens", "instances")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	return dir, nil
}

func recordPath(pid int) (string, error) {
	dir, err := registryDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, fmt.Sprintf("%d.json", pid)), nil
}

// Register persists the current running instance metadata and returns a cleanup func.
func Register(url, dir string) func() {
	pid := os.Getpid()
	p, err := recordPath(pid)
	if err != nil {
		return func() {}
	}
	rec := Record{
		PID:       pid,
		URL:       url,
		Dir:       dir,
		StartedAt: time.Now().Format(time.RFC3339),
	}
	if data, err := json.Marshal(rec); err == nil {
		_ = os.WriteFile(p, data, 0o644)
	}
	return func() { _ = os.Remove(p) }
}

// List returns all currently alive DroidLens instances, pruning stale records.
func List() []Record {
	dir, err := registryDir()
	if err != nil {
		return nil
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil
	}
	var alive []Record
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		full := filepath.Join(dir, entry.Name())
		raw, err := os.ReadFile(full)
		if err != nil {
			continue
		}
		var rec Record
		if err := json.Unmarshal(raw, &rec); err != nil || rec.PID <= 0 {
			_ = os.Remove(full)
			continue
		}
		if !isProcessAlive(rec.PID) {
			_ = os.Remove(full)
			continue
		}
		alive = append(alive, rec)
	}
	return alive
}

// StopAll gracefully stops all running DroidLens instances (excluding self).
func StopAll() []Record {
	selfPID := os.Getpid()
	seen := make(map[int]bool)
	var stopped []Record

	for _, rec := range List() {
		if rec.PID == selfPID {
			continue
		}
		seen[rec.PID] = true
		stopSingle(rec)
		stopped = append(stopped, rec)
	}

	// Fallback: catch any legacy/unregistered droidlens processes on Unix
	if runtime.GOOS != "windows" {
		for _, pid := range findOtherDroidLensPIDs(selfPID) {
			if seen[pid] {
				continue
			}
			_ = syscall.Kill(pid, syscall.SIGTERM)
			stopped = append(stopped, Record{PID: pid, URL: "(unregistered)", Dir: "-"})
		}
	}
	return stopped
}

func stopSingle(rec Record) {
	client := &http.Client{Timeout: 800 * time.Millisecond}
	resp, err := client.Post(rec.URL+"/api/shutdown", "application/json", nil)
	if err == nil {
		_ = resp.Body.Close()
	} else if runtime.GOOS != "windows" {
		_ = syscall.Kill(rec.PID, syscall.SIGTERM)
	}
	if p, err := recordPath(rec.PID); err == nil {
		_ = os.Remove(p)
	}
}

func isProcessAlive(pid int) bool {
	if runtime.GOOS == "windows" {
		return true
	}
	return syscall.Kill(pid, 0) == nil
}

func findOtherDroidLensPIDs(selfPID int) []int {
	out, err := exec.Command("pgrep", "-x", "droidlens").Output()
	if err != nil {
		return nil
	}
	var pids []int
	for _, line := range strings.Fields(string(out)) {
		if pid, err := strconv.Atoi(line); err == nil && pid > 0 && pid != selfPID {
			pids = append(pids, pid)
		}
	}
	return pids
}
