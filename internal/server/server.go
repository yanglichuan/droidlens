package server

import (
	"compress/gzip"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/yanglichuan/droidlens/internal/android"
	"github.com/yanglichuan/droidlens/internal/filetype"
	"github.com/yanglichuan/droidlens/internal/scanner"
	"github.com/yanglichuan/droidlens/internal/search"
)

const maxTextReadBytes = 5 * 1024 * 1024

// Config configures the DroidLens HTTP server.
type Config struct {
	RootPath   string
	WebFS      fs.FS
	OnShutdown func()
}

type cacheKey struct {
	root        string
	showHidden  bool
	showBuild   bool
	compactDirs bool
}

// Server serves the DroidLens API and embedded Web UI.
type Server struct {
	mu           sync.RWMutex
	rootPath     string
	scanCache    map[cacheKey]*scanner.ScanResult
	webFS        fs.FS
	onShutdown   func()
	startedAt    time.Time
	requestCount atomic.Int64
	shutdownOnce sync.Once
	mux          *http.ServeMux
}

// New creates a configured Server instance.
func New(cfg Config) (*Server, error) {
	absRoot, err := filepath.Abs(cfg.RootPath)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(absRoot)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		return nil, errors.New("root path must be a directory")
	}
	s := &Server{
		rootPath:   absRoot,
		scanCache:  make(map[cacheKey]*scanner.ScanResult),
		webFS:      cfg.WebFS,
		onShutdown: cfg.OnShutdown,
		startedAt:  time.Now(),
		mux:        http.NewServeMux(),
	}
	s.registerRoutes()
	return s, nil
}

// Handler returns the root HTTP handler with gzip and telemetry middleware.
func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.requestCount.Add(1)
		if !strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") || strings.HasPrefix(r.URL.Path, "/api/raw") {
			s.mux.ServeHTTP(w, r)
			return
		}
		w.Header().Set("Content-Encoding", "gzip")
		w.Header().Add("Vary", "Accept-Encoding")
		gz := gzip.NewWriter(w)
		defer gz.Close()
		s.mux.ServeHTTP(&gzipResponseWriter{ResponseWriter: w, writer: gz}, r)
	})
}

type gzipResponseWriter struct {
	http.ResponseWriter
	writer io.Writer
}

func (g *gzipResponseWriter) Write(b []byte) (int, error) {
	return g.writer.Write(b)
}

func (s *Server) registerRoutes() {
	s.mux.HandleFunc("GET /api/tree", s.handleTree)
	s.mux.HandleFunc("GET /api/overview", s.handleOverview)
	s.mux.HandleFunc("GET /api/file", s.handleFile)
	s.mux.HandleFunc("GET /api/raw", s.handleRaw)
	s.mux.HandleFunc("GET /api/search", s.handleSearch)
	s.mux.HandleFunc("GET /api/stats", s.handleStats)
	s.mux.HandleFunc("POST /api/refresh", s.handleRefresh)
	s.mux.HandleFunc("POST /api/project", s.handleSwitchProject)
	s.mux.HandleFunc("POST /api/open", s.handleOpenExternal)
	s.mux.HandleFunc("POST /api/shutdown", s.handleShutdown)
	s.mux.Handle("/", http.FileServer(http.FS(s.webFS)))
}

func (s *Server) currentRoot() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.rootPath
}

func (s *Server) getScan(opts scanner.Options) (*scanner.ScanResult, error) {
	root := s.currentRoot()
	key := cacheKey{
		root:        root,
		showHidden:  opts.ShowHidden,
		showBuild:   opts.ShowBuild,
		compactDirs: opts.CompactDirs,
	}
	s.mu.RLock()
	cached, ok := s.scanCache[key]
	s.mu.RUnlock()
	if ok {
		return cached, nil
	}
	res, err := scanner.Scan(root, opts)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	s.scanCache[key] = res
	s.mu.Unlock()
	return res, nil
}

func parseScanOpts(r *http.Request) scanner.Options {
	q := r.URL.Query()
	return scanner.Options{
		ShowHidden:  q.Get("hidden") == "1" || q.Get("hidden") == "true",
		ShowBuild:   q.Get("build") == "1" || q.Get("build") == "true",
		CompactDirs: q.Get("compact") != "0" && q.Get("compact") != "false",
	}
}

func (s *Server) handleTree(w http.ResponseWriter, r *http.Request) {
	res, err := s.getScan(parseScanOpts(r))
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleOverview(w http.ResponseWriter, r *http.Request) {
	opts := parseScanOpts(r)
	opts.CompactDirs = false
	res, err := s.getScan(opts)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, android.Analyze(res))
}

type filePayload struct {
	Path      string        `json:"path"`
	Name      string        `json:"name"`
	Size      int64         `json:"size"`
	Lines     int           `json:"lines"`
	Kind      filetype.Kind `json:"kind"`
	Language  string        `json:"language"`
	IsBinary  bool          `json:"isBinary"`
	IsImage   bool          `json:"isImage"`
	Truncated bool          `json:"truncated"`
	Content   string        `json:"content,omitempty"`
	ModTime   string        `json:"modTime"`
}

func (s *Server) handleFile(w http.ResponseWriter, r *http.Request) {
	relPath := r.URL.Query().Get("path")
	absPath, err := s.safeResolvePath(relPath)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	info, err := os.Stat(absPath)
	if err != nil {
		writeError(w, http.StatusNotFound, "file not found")
		return
	}
	if info.IsDir() {
		writeError(w, http.StatusBadRequest, "path is a directory")
		return
	}
	payload, err := readFilePayload(relPath, absPath, info)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, payload)
}

func readFilePayload(relPath, absPath string, info os.FileInfo) (*filePayload, error) {
	meta := filetype.Classify(info.Name())
	payload := &filePayload{
		Path:     filepath.ToSlash(relPath),
		Name:     info.Name(),
		Size:     info.Size(),
		Kind:     meta.Kind,
		Language: meta.Language,
		IsBinary: meta.IsBinary,
		IsImage:  meta.IsImage,
		ModTime:  info.ModTime().Format("2006-01-02 15:04:05"),
	}
	if meta.IsBinary && !meta.IsImage {
		return payload, nil
	}
	if meta.IsImage && strings.ToLower(filepath.Ext(info.Name())) != ".svg" {
		return payload, nil
	}
	f, err := os.Open(absPath)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	limit := int64(maxTextReadBytes)
	if info.Size() > limit {
		payload.Truncated = true
	}
	buf, err := io.ReadAll(io.LimitReader(f, limit))
	if err != nil {
		return nil, err
	}
	if filetype.LooksBinary(buf) {
		payload.IsBinary = true
		return payload, nil
	}
	text := string(buf)
	payload.Content = text
	payload.Lines = strings.Count(text, "\n") + 1
	return payload, nil
}

func (s *Server) handleRaw(w http.ResponseWriter, r *http.Request) {
	relPath := r.URL.Query().Get("path")
	absPath, err := s.safeResolvePath(relPath)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	ext := strings.ToLower(filepath.Ext(absPath))
	if contentType := mime.TypeByExtension(ext); contentType != "" {
		w.Header().Set("Content-Type", contentType)
	}
	http.ServeFile(w, r, absPath)
}

func (s *Server) handleSearch(w http.ResponseWriter, r *http.Request) {
	opts := parseScanOpts(r)
	opts.CompactDirs = false
	scanRes, err := s.getScan(opts)
	if err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	q := r.URL.Query()
	res, err := search.Execute(s.currentRoot(), scanRes.Files, search.Query{
		Text:          q.Get("q"),
		CaseSensitive: q.Get("case") == "1" || q.Get("case") == "true",
		UseRegex:      q.Get("regex") == "1" || q.Get("regex") == "true",
		KindFilter:    q.Get("kind"),
	})
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleStats(w http.ResponseWriter, r *http.Request) {
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	root := s.currentRoot()
	writeJSON(w, http.StatusOK, map[string]any{
		"rootPath":     root,
		"rootName":     filepath.Base(root),
		"uptimeSec":    int(time.Since(s.startedAt).Seconds()),
		"memoryMB":     float64(mem.Alloc) / (1024 * 1024),
		"goroutines":   runtime.NumGoroutine(),
		"requestCount": s.requestCount.Load(),
		"goVersion":    runtime.Version(),
		"siblings":     discoverSiblingProjects(root),
	})
}

func (s *Server) handleRefresh(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.scanCache = make(map[cacheKey]*scanner.ScanResult)
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func expandHomeDir(p string) string {
	trimmed := strings.Trim(strings.TrimSpace(p), `"'`)
	if trimmed == "~" || strings.HasPrefix(trimmed, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			if trimmed == "~" {
				return home
			}
			return filepath.Join(home, trimmed[2:])
		}
	}
	return trimmed
}

func (s *Server) handleSwitchProject(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path string `json:"path"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	target := expandHomeDir(body.Path)
	if target == "" {
		writeError(w, http.StatusBadRequest, "path is required")
		return
	}
	absTarget, err := filepath.Abs(target)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	info, err := os.Stat(absTarget)
	if err != nil || !info.IsDir() {
		writeError(w, http.StatusBadRequest, "directory does not exist")
		return
	}
	s.mu.Lock()
	s.rootPath = absTarget
	s.scanCache = make(map[cacheKey]*scanner.ScanResult)
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "rootPath": absTarget})
}

func (s *Server) handleOpenExternal(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Path   string `json:"path"`
		Reveal bool   `json:"reveal"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	absPath, err := s.safeResolvePath(body.Path)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if _, err := os.Stat(absPath); err != nil {
		writeError(w, http.StatusNotFound, "path does not exist")
		return
	}
	if err := openWithOSDefault(absPath, body.Reveal); err != nil {
		writeError(w, http.StatusInternalServerError, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "path": absPath})
}

func openWithOSDefault(absPath string, reveal bool) error {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		if reveal {
			cmd = exec.Command("open", "-R", absPath)
		} else {
			cmd = exec.Command("open", absPath)
		}
	case "windows":
		if reveal {
			cmd = exec.Command("explorer", "/select,"+absPath)
		} else {
			cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", absPath)
		}
	default:
		target := absPath
		if reveal {
			target = filepath.Dir(absPath)
		}
		cmd = exec.Command("xdg-open", target)
	}
	return cmd.Start()
}

func (s *Server) handleShutdown(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":       "stopping",
		"uptimeSec":    int(time.Since(s.startedAt).Seconds()),
		"requestCount": s.requestCount.Load(),
	})
	if flusher, ok := w.(http.Flusher); ok {
		flusher.Flush()
	}
	s.shutdownOnce.Do(func() {
		if s.onShutdown != nil {
			go func() {
				time.Sleep(150 * time.Millisecond)
				s.onShutdown()
			}()
		}
	})
}

func (s *Server) safeResolvePath(relPath string) (string, error) {
	cleaned := filepath.Clean(filepath.FromSlash(strings.TrimSpace(relPath)))
	if cleaned == "." || cleaned == "" || filepath.IsAbs(cleaned) || strings.HasPrefix(cleaned, "..") {
		return "", errors.New("invalid relative path")
	}
	root := s.currentRoot()
	full := filepath.Join(root, cleaned)
	relCheck, err := filepath.Rel(root, full)
	if err != nil || strings.HasPrefix(relCheck, "..") {
		return "", errors.New("path escapes project root")
	}
	return full, nil
}

type siblingProject struct {
	Name      string `json:"name"`
	Path      string `json:"path"`
	IsAndroid bool   `json:"isAndroid"`
}

func discoverSiblingProjects(rootPath string) []siblingProject {
	parent := filepath.Dir(rootPath)
	entries, err := os.ReadDir(parent)
	if err != nil {
		return nil
	}
	var projects []siblingProject
	for _, entry := range entries {
		if !entry.IsDir() || filetype.IsDotEntry(entry.Name()) {
			continue
		}
		candidate := filepath.Join(parent, entry.Name())
		if hasGradleProject(candidate) {
			projects = append(projects, siblingProject{
				Name:      entry.Name(),
				Path:      candidate,
				IsAndroid: true,
			})
		}
		if len(projects) >= 20 {
			break
		}
	}
	return projects
}

func hasGradleProject(dir string) bool {
	for _, marker := range []string{"settings.gradle.kts", "settings.gradle", "build.gradle.kts", "build.gradle"} {
		if _, err := os.Stat(filepath.Join(dir, marker)); err == nil {
			return true
		}
	}
	return false
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
