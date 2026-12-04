package server

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"
)

func TestPathTraversalBlockedAndShutdownWorks(t *testing.T) {
	root := t.TempDir()
	if err := os.WriteFile(filepath.Join(root, "Main.kt"), []byte("fun main() {}"), 0o644); err != nil {
		t.Fatal(err)
	}

	var stopped atomic.Bool
	webFS := fstest.MapFS{"index.html": &fstest.MapFile{Data: []byte("<html>ok</html>")}}
	srv, err := New(Config{
		RootPath:   root,
		WebFS:      webFS,
		OnShutdown: func() { stopped.Store(true) },
	})
	if err != nil {
		t.Fatalf("New server: %v", err)
	}

	// Path traversal attempt must return 400
	req := httptest.NewRequest(http.MethodGet, "/api/file?path=../../etc/passwd", nil)
	rec := httptest.NewRecorder()
	srv.Handler().ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for path traversal, got %d", rec.Code)
	}

	// Valid file read must succeed
	reqOk := httptest.NewRequest(http.MethodGet, "/api/file?path=Main.kt", nil)
	recOk := httptest.NewRecorder()
	srv.Handler().ServeHTTP(recOk, reqOk)
	if recOk.Code != http.StatusOK {
		t.Fatalf("expected 200 for valid file, got %d", recOk.Code)
	}

	// Shutdown endpoint must invoke callback
	reqStop := httptest.NewRequest(http.MethodPost, "/api/shutdown", nil)
	recStop := httptest.NewRecorder()
	srv.Handler().ServeHTTP(recStop, reqStop)
	if recStop.Code != http.StatusOK {
		t.Fatalf("expected 200 for shutdown, got %d", recStop.Code)
	}
	time.Sleep(250 * time.Millisecond)
	if !stopped.Load() {
		t.Fatal("expected OnShutdown callback to be invoked")
	}
}
