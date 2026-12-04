package main

import (
	"context"
	"embed"
	"flag"
	"fmt"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	"github.com/yanglichuan/droidlens/internal/instance"
	"github.com/yanglichuan/droidlens/internal/server"
)

//go:embed web/*
var embeddedWeb embed.FS

func main() {
	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "stop":
			runStopCommand()
			return
		case "list", "ls":
			runListCommand()
			return
		}
	}

	var (
		port    = flag.Int("port", 8765, "HTTP port to listen on (0 for random free port)")
		host    = flag.String("host", "127.0.0.1", "Host interface to bind")
		dir     = flag.String("dir", "", "Android project directory to inspect")
		noOpen  = flag.Bool("no-open", false, "Do not automatically open browser")
	)
	flag.Parse()

	targetDir := resolveTargetDir(*dir, flag.Args())
	webFS, err := fs.Sub(embeddedWeb, "web")
	if err != nil {
		log.Fatalf("embed web fs: %v", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	srv, err := server.New(server.Config{
		RootPath:   targetDir,
		WebFS:      webFS,
		OnShutdown: stop,
	})
	if err != nil {
		log.Fatalf("init server: %v", err)
	}

	listener, err := listenWithFallback(*host, *port)
	if err != nil {
		log.Fatalf("listen %s:%d: %v", *host, *port, err)
	}

	httpServer := &http.Server{
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	url := fmt.Sprintf("http://%s", listener.Addr().String())
	unregister := instance.Register(url, targetDir)
	defer unregister()
	printBanner(targetDir, url)

	if !*noOpen {
		go openBrowser(url)
	}

	go func() {
		if serveErr := httpServer.Serve(listener); serveErr != nil && serveErr != http.ErrServerClosed {
			log.Fatalf("http serve: %v", serveErr)
		}
	}()

	<-ctx.Done()
	log.Println("Shutting down DroidLens gracefully...")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(shutdownCtx)
	log.Println("DroidLens stopped cleanly.")
}

func runStopCommand() {
	stopped := instance.StopAll()
	if len(stopped) == 0 {
		fmt.Println("  ◆ No running DroidLens instances found.")
		return
	}
	for _, rec := range stopped {
		fmt.Printf("  ✓ Stopped PID %d  (%s · %s)\n", rec.PID, rec.URL, rec.Dir)
	}
	fmt.Printf("  ◆ Stopped %d DroidLens instance(s).\n", len(stopped))
}

func runListCommand() {
	active := instance.List()
	if len(active) == 0 {
		fmt.Println("  ◆ No running DroidLens instances.")
		return
	}
	fmt.Printf("  ◆ Running DroidLens instances (%d):\n", len(active))
	for _, rec := range active {
		fmt.Printf("  ├─ PID %-6d  %s  →  %s\n", rec.PID, rec.URL, rec.Dir)
	}
}

func listenWithFallback(host string, preferredPort int) (net.Listener, error) {
	if preferredPort == 0 {
		return net.Listen("tcp", fmt.Sprintf("%s:0", host))
	}
	for offset := 0; offset < 50; offset++ {
		ln, err := net.Listen("tcp", fmt.Sprintf("%s:%d", host, preferredPort+offset))
		if err == nil {
			return ln, nil
		}
	}
	return net.Listen("tcp", fmt.Sprintf("%s:0", host))
}

func resolveTargetDir(flagDir string, args []string) string {
	candidate := flagDir
	if candidate == "" && len(args) > 0 {
		candidate = args[0]
	}
	if candidate == "" {
		cwd, err := os.Getwd()
		if err != nil {
			log.Fatalf("getwd: %v", err)
		}
		return cwd
	}
	candidate = strings.Trim(strings.TrimSpace(candidate), `"'`)
	if candidate == "~" || strings.HasPrefix(candidate, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			if candidate == "~" {
				candidate = home
			} else {
				candidate = filepath.Join(home, candidate[2:])
			}
		}
	}
	abs, err := filepath.Abs(candidate)
	if err != nil {
		log.Fatalf("resolve dir: %v", err)
	}
	return abs
}

func printBanner(rootDir, url string) {
	fmt.Printf("\n  ◆ DroidLens — Ultra-Fast Android Code Viewer\n")
	fmt.Printf("  ├─ Project : %s\n", rootDir)
	fmt.Printf("  ├─ Web UI  : %s\n", url)
	fmt.Printf("  └─ Control : Click 'Stop Server' in UI or press Ctrl+C\n\n")
}

func openBrowser(url string) {
	time.Sleep(250 * time.Millisecond)
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "darwin":
		cmd = exec.Command("open", url)
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}
