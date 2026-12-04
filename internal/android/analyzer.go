package android

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"

	"github.com/yanglichuan/droidlens/internal/filetype"
	"github.com/yanglichuan/droidlens/internal/scanner"
)

// KeyFile links to an important Android project entry file.
type KeyFile struct {
	Label string        `json:"label"`
	Path  string        `json:"path"`
	Kind  filetype.Kind `json:"kind"`
}

// Overview summarizes Android project structure and metadata.
type Overview struct {
	ProjectName   string             `json:"projectName"`
	RootPath      string             `json:"rootPath"`
	IsAndroid     bool               `json:"isAndroid"`
	ApplicationID string             `json:"applicationId,omitempty"`
	Namespace     string             `json:"namespace,omitempty"`
	CompileSDK    string             `json:"compileSdk,omitempty"`
	MinSDK        string             `json:"minSdk,omitempty"`
	TargetSDK     string             `json:"targetSdk,omitempty"`
	Modules       []string           `json:"modules"`
	Permissions   []string           `json:"permissions"`
	Activities    []string           `json:"activities"`
	Dependencies  []string           `json:"dependencies"`
	KeyFiles      []KeyFile          `json:"keyFiles"`
	LargestFiles  []scanner.FlatFile `json:"largestFiles"`
	KindStats     []scanner.KindStat `json:"kindStats"`
	TotalFiles    int                `json:"totalFiles"`
	TotalDirs     int                `json:"totalDirs"`
	TotalBytes    int64              `json:"totalBytes"`
	ScanMs        float64            `json:"scanMs"`
}

var (
	reIncludeModule = regexp.MustCompile(`include\s*\(([^)]+)\)|include\s+([^\n\r]+)`)
	reQuoted        = regexp.MustCompile(`["']([^"']+)["']`)
	reAppID         = regexp.MustCompile(`applicationId\s*=?\s*["']([^"']+)["']`)
	reNamespace     = regexp.MustCompile(`namespace\s*=?\s*["']([^"']+)["']`)
	reCompileSDK    = regexp.MustCompile(`compileSdk\s*=?\s*([0-9]+)`)
	reMinSDK        = regexp.MustCompile(`minSdk\s*=?\s*([0-9]+)`)
	reTargetSDK     = regexp.MustCompile(`targetSdk\s*=?\s*([0-9]+)`)
	rePermission    = regexp.MustCompile(`uses-permission[^>]*android:name\s*=\s*["']([^"']+)["']`)
	reActivity      = regexp.MustCompile(`<activity[^>]*android:name\s*=\s*["']([^"']+)["']`)
	reDependency    = regexp.MustCompile(`(?m)^\s*(?:implementation|api|ksp|kapt|compileOnly|runtimeOnly|testImplementation|androidTestImplementation)\s*\(([^)\n]+)\)`)
)

// Analyze inspects a scanned project and extracts Android-specific insights.
func Analyze(scan *scanner.ScanResult) *Overview {
	ov := &Overview{
		ProjectName:  scan.RootName,
		RootPath:     scan.RootPath,
		Modules:      []string{},
		Permissions:  []string{},
		Activities:   []string{},
		Dependencies: []string{},
		KeyFiles:     []KeyFile{},
		LargestFiles: topLargestFiles(scan.Files, 8),
		KindStats:    scan.KindStats,
		TotalFiles:   scan.TotalFiles,
		TotalDirs:    scan.TotalDirs,
		TotalBytes:   scan.TotalBytes,
		ScanMs:       scan.ScanMs,
	}
	collectKeyFiles(scan, ov)
	parseSettingsGradle(scan.RootPath, ov)
	parseAppGradle(scan.RootPath, scan.Files, ov)
	parseManifests(scan.RootPath, scan.Files, ov)
	ov.IsAndroid = ov.ApplicationID != "" || ov.Namespace != "" || len(ov.Modules) > 0 || hasManifest(scan.Files)
	return ov
}

func collectKeyFiles(scan *scanner.ScanResult, ov *Overview) {
	candidates := []struct {
		suffix string
		label  string
	}{
		{"AndroidManifest.xml", "Manifest"},
		{"app/build.gradle.kts", "App Gradle"},
		{"app/build.gradle", "App Gradle"},
		{"build.gradle.kts", "Root Gradle"},
		{"build.gradle", "Root Gradle"},
		{"settings.gradle.kts", "Settings"},
		{"settings.gradle", "Settings"},
		{"gradle/libs.versions.toml", "Version Catalog"},
		{"README.md", "README"},
	}
	seen := make(map[string]bool)
	for _, c := range candidates {
		for _, f := range scan.Files {
			if matchKeyPath(f.Path, c.suffix) && !seen[f.Path] {
				seen[f.Path] = true
				ov.KeyFiles = append(ov.KeyFiles, KeyFile{
					Label: c.label,
					Path:  f.Path,
					Kind:  f.Kind,
				})
				if len(ov.KeyFiles) >= 8 {
					return
				}
				break
			}
		}
	}
}

func matchKeyPath(filePath, target string) bool {
	if strings.EqualFold(filePath, target) {
		return true
	}
	if strings.EqualFold(target, "AndroidManifest.xml") {
		return strings.HasSuffix(strings.ToLower(filePath), "/androidmanifest.xml")
	}
	return false
}

func parseSettingsGradle(rootPath string, ov *Overview) {
	for _, name := range []string{"settings.gradle.kts", "settings.gradle"} {
		content, err := os.ReadFile(filepath.Join(rootPath, name))
		if err != nil {
			continue
		}
		ov.Modules = extractModules(string(content))
		return
	}
}

func extractModules(content string) []string {
	seen := make(map[string]bool)
	var modules []string
	for _, match := range reIncludeModule.FindAllStringSubmatch(content, -1) {
		segment := match[1]
		if segment == "" {
			segment = match[2]
		}
		for _, q := range reQuoted.FindAllStringSubmatch(segment, -1) {
			mod := strings.TrimSpace(q[1])
			if mod != "" && !seen[mod] {
				seen[mod] = true
				modules = append(modules, mod)
			}
		}
	}
	return modules
}

func parseAppGradle(rootPath string, files []scanner.FlatFile, ov *Overview) {
	for _, f := range files {
		lower := strings.ToLower(f.Path)
		if !strings.HasSuffix(lower, "build.gradle.kts") && !strings.HasSuffix(lower, "build.gradle") {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(rootPath, filepath.FromSlash(f.Path)))
		if err != nil {
			continue
		}
		text := string(raw)
		assignFirstMatch(&ov.ApplicationID, reAppID, text)
		assignFirstMatch(&ov.Namespace, reNamespace, text)
		assignFirstMatch(&ov.CompileSDK, reCompileSDK, text)
		assignFirstMatch(&ov.MinSDK, reMinSDK, text)
		assignFirstMatch(&ov.TargetSDK, reTargetSDK, text)
		ov.Dependencies = appendUniqueDeps(ov.Dependencies, text, 24)
	}
}

func assignFirstMatch(dst *string, pattern *regexp.Regexp, text string) {
	if *dst != "" {
		return
	}
	if m := pattern.FindStringSubmatch(text); len(m) > 1 {
		*dst = strings.TrimSpace(m[1])
	}
}

func appendUniqueDeps(existing []string, text string, limit int) []string {
	seen := make(map[string]bool, len(existing))
	for _, d := range existing {
		seen[d] = true
	}
	for _, m := range reDependency.FindAllStringSubmatch(text, -1) {
		if len(existing) >= limit {
			break
		}
		dep := strings.Trim(strings.TrimSpace(m[1]), `"'`)
		if dep != "" && !seen[dep] {
			seen[dep] = true
			existing = append(existing, dep)
		}
	}
	return existing
}

func parseManifests(rootPath string, files []scanner.FlatFile, ov *Overview) {
	permSeen := make(map[string]bool)
	actSeen := make(map[string]bool)
	for _, f := range files {
		if f.Kind != filetype.KindManifest {
			continue
		}
		raw, err := os.ReadFile(filepath.Join(rootPath, filepath.FromSlash(f.Path)))
		if err != nil {
			continue
		}
		text := string(raw)
		for _, m := range rePermission.FindAllStringSubmatch(text, -1) {
			perm := strings.TrimPrefix(m[1], "android.permission.")
			if !permSeen[perm] {
				permSeen[perm] = true
				ov.Permissions = append(ov.Permissions, perm)
			}
		}
		for _, m := range reActivity.FindAllStringSubmatch(text, -1) {
			if !actSeen[m[1]] {
				actSeen[m[1]] = true
				ov.Activities = append(ov.Activities, m[1])
			}
		}
	}
}

func hasManifest(files []scanner.FlatFile) bool {
	for _, f := range files {
		if f.Kind == filetype.KindManifest {
			return true
		}
	}
	return false
}

func topLargestFiles(files []scanner.FlatFile, limit int) []scanner.FlatFile {
	codeFiles := make([]scanner.FlatFile, 0, len(files))
	for _, f := range files {
		if !f.IsBinary {
			codeFiles = append(codeFiles, f)
		}
	}
	sort.Slice(codeFiles, func(i, j int) bool {
		return codeFiles[i].Size > codeFiles[j].Size
	})
	if len(codeFiles) > limit {
		codeFiles = codeFiles[:limit]
	}
	return codeFiles
}
