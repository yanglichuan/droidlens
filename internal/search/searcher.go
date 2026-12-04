package search

import (
	"bufio"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/yanglichuan/droidlens/internal/filetype"
	"github.com/yanglichuan/droidlens/internal/scanner"
)

const (
	maxSearchFileBytes = 2 * 1024 * 1024
	defaultMaxResults  = 250
	maxLineSnippetLen  = 240
)

// Query defines parameters for a concurrent full-text project search.
type Query struct {
	Text          string
	CaseSensitive bool
	UseRegex      bool
	KindFilter    string
	MaxResults    int
}

// Match describes a single line match inside a project file.
type Match struct {
	Path      string        `json:"path"`
	Name      string        `json:"name"`
	Kind      filetype.Kind `json:"kind"`
	Line      int           `json:"line"`
	Column    int           `json:"column"`
	Length    int           `json:"length"`
	Preview   string        `json:"preview"`
}

// Result contains search matches and execution telemetry.
type Result struct {
	Query        string  `json:"query"`
	Matches      []Match `json:"matches"`
	FilesScanned int     `json:"filesScanned"`
	Truncated    bool    `json:"truncated"`
	DurationMs   float64 `json:"durationMs"`
}

type lineMatcher func(line string) (col int, length int, ok bool)

// Execute searches files concurrently using a bounded worker pool.
func Execute(rootPath string, files []scanner.FlatFile, q Query) (*Result, error) {
	startedAt := time.Now()
	if strings.TrimSpace(q.Text) == "" {
		return &Result{Query: q.Text, Matches: []Match{}}, nil
	}
	if q.MaxResults <= 0 {
		q.MaxResults = defaultMaxResults
	}
	matcher, err := buildMatcher(q)
	if err != nil {
		return nil, err
	}
	candidates := filterCandidates(files, q.KindFilter)
	matches, truncated := runWorkers(rootPath, candidates, matcher, q.MaxResults)
	sortMatches(matches)
	return &Result{
		Query:        q.Text,
		Matches:      matches,
		FilesScanned: len(candidates),
		Truncated:    truncated,
		DurationMs:   float64(time.Since(startedAt).Microseconds()) / 1000.0,
	}, nil
}

func buildMatcher(q Query) (lineMatcher, error) {
	if q.UseRegex {
		pattern := q.Text
		if !q.CaseSensitive {
			pattern = "(?i)" + pattern
		}
		re, err := regexp.Compile(pattern)
		if err != nil {
			return nil, err
		}
		return func(line string) (int, int, bool) {
			loc := re.FindStringIndex(line)
			if loc == nil {
				return 0, 0, false
			}
			return loc[0], loc[1] - loc[0], true
		}, nil
	}
	needle := q.Text
	if !q.CaseSensitive {
		needle = strings.ToLower(needle)
	}
	return func(line string) (int, int, bool) {
		haystack := line
		if !q.CaseSensitive {
			haystack = strings.ToLower(line)
		}
		idx := strings.Index(haystack, needle)
		if idx < 0 {
			return 0, 0, false
		}
		return idx, len(q.Text), true
	}, nil
}

func filterCandidates(files []scanner.FlatFile, kindFilter string) []scanner.FlatFile {
	out := make([]scanner.FlatFile, 0, len(files))
	filterLower := strings.ToLower(strings.TrimSpace(kindFilter))
	for _, f := range files {
		if f.IsBinary || f.Size == 0 || f.Size > maxSearchFileBytes {
			continue
		}
		if filterLower != "" && string(f.Kind) != filterLower {
			continue
		}
		out = append(out, f)
	}
	return out
}

func runWorkers(rootPath string, candidates []scanner.FlatFile, match lineMatcher, maxResults int) ([]Match, bool) {
	workerCount := runtime.NumCPU()
	if workerCount < 2 {
		workerCount = 2
	}
	if workerCount > 8 {
		workerCount = 8
	}

	jobs := make(chan scanner.FlatFile, len(candidates))
	for _, f := range candidates {
		jobs <- f
	}
	close(jobs)

	var (
		mu        sync.Mutex
		wg        sync.WaitGroup
		results   = make([]Match, 0, 64)
		truncated bool
	)

	for i := 0; i < workerCount; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for file := range jobs {
				mu.Lock()
				done := len(results) >= maxResults
				mu.Unlock()
				if done {
					return
				}
				fileMatches := scanSingleFile(rootPath, file, match, maxResults)
				if len(fileMatches) == 0 {
					continue
				}
				mu.Lock()
				remaining := maxResults - len(results)
				if remaining <= 0 {
					truncated = true
				} else if len(fileMatches) > remaining {
					results = append(results, fileMatches[:remaining]...)
					truncated = true
				} else {
					results = append(results, fileMatches...)
				}
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	return results, truncated
}

func scanSingleFile(rootPath string, file scanner.FlatFile, match lineMatcher, capLimit int) []Match {
	f, err := os.Open(filepath.Join(rootPath, filepath.FromSlash(file.Path)))
	if err != nil {
		return nil
	}
	defer f.Close()

	var found []Match
	sc := bufio.NewScanner(f)
	sc.Buffer(make([]byte, 32*1024), 512*1024)
	lineNo := 0
	for sc.Scan() {
		lineNo++
		line := sc.Text()
		col, length, ok := match(line)
		if !ok {
			continue
		}
		preview, adjCol := trimSnippet(line, col)
		found = append(found, Match{
			Path:    file.Path,
			Name:    file.Name,
			Kind:    file.Kind,
			Line:    lineNo,
			Column:  adjCol,
			Length:  length,
			Preview: preview,
		})
		if len(found) >= capLimit {
			break
		}
	}
	return found
}

func trimSnippet(line string, col int) (string, int) {
	trimmedLeft := strings.TrimLeft(line, " \t")
	offset := len(line) - len(trimmedLeft)
	adjCol := col - offset
	if adjCol < 0 {
		adjCol = 0
	}
	if len(trimmedLeft) > maxLineSnippetLen {
		start := 0
		if adjCol > 80 {
			start = adjCol - 60
			adjCol = 60
		}
		end := start + maxLineSnippetLen
		if end > len(trimmedLeft) {
			end = len(trimmedLeft)
		}
		return trimmedLeft[start:end], adjCol
	}
	return trimmedLeft, adjCol
}

func sortMatches(matches []Match) {
	sort.Slice(matches, func(i, j int) bool {
		if matches[i].Path != matches[j].Path {
			return matches[i].Path < matches[j].Path
		}
		return matches[i].Line < matches[j].Line
	})
}
