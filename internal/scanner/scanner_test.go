package scanner

import (
	"os"
	"path/filepath"
	"testing"
)

func TestScanHidesDotAndBuildByDefault(t *testing.T) {
	root := t.TempDir()
	mustWrite(t, filepath.Join(root, ".git", "config"), "core")
	mustWrite(t, filepath.Join(root, ".env"), "SECRET=1")
	mustWrite(t, filepath.Join(root, "build", "output.txt"), "generated")
	mustWrite(t, filepath.Join(root, "app", "src", "main", "Main.kt"), "fun main() {}")
	mustWrite(t, filepath.Join(root, "build.gradle.kts"), "plugins {}")

	res, err := Scan(root, Options{ShowHidden: false, ShowBuild: false, CompactDirs: true})
	if err != nil {
		t.Fatalf("Scan failed: %v", err)
	}
	if res.TotalFiles != 2 {
		t.Fatalf("expected 2 visible files, got %d (%+v)", res.TotalFiles, res.Files)
	}

	resAll, err := Scan(root, Options{ShowHidden: true, ShowBuild: true, CompactDirs: false})
	if err != nil {
		t.Fatalf("Scan all failed: %v", err)
	}
	if resAll.TotalFiles != 5 {
		t.Fatalf("expected 5 total files with hidden+build, got %d", resAll.TotalFiles)
	}
}

func mustWrite(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}
