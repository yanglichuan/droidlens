package scanner

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/yanglichuan/droidlens/internal/filetype"
)

// Options controls which entries are included during directory scanning.
type Options struct {
	ShowHidden   bool
	ShowBuild    bool
	CompactDirs  bool
}

// Node represents a directory or file in the project tree.
type Node struct {
	Name       string        `json:"name"`
	Path       string        `json:"path"`
	IsDir      bool          `json:"isDir"`
	Size       int64         `json:"size,omitempty"`
	ModTime    int64         `json:"modTime,omitempty"`
	CreateTime int64         `json:"createTime,omitempty"`
	Kind       filetype.Kind `json:"kind,omitempty"`
	Language   string        `json:"language,omitempty"`
	IsHidden   bool          `json:"isHidden,omitempty"`
	FileCount  int           `json:"fileCount,omitempty"`
	Children   []*Node       `json:"children,omitempty"`
}

// FlatFile is a compact file entry used by Quick Open and search indexing.
type FlatFile struct {
	Name       string        `json:"name"`
	Path       string        `json:"path"`
	Size       int64         `json:"size"`
	ModTime    int64         `json:"modTime"`
	CreateTime int64         `json:"createTime"`
	Kind       filetype.Kind `json:"kind"`
	Language   string        `json:"language"`
	IsBinary   bool          `json:"isBinary"`
}

// KindStat summarizes file counts and byte sizes per semantic file kind.
type KindStat struct {
	Kind       filetype.Kind `json:"kind"`
	FileCount  int           `json:"fileCount"`
	TotalBytes int64         `json:"totalBytes"`
}

// ScanResult holds the full tree, flat index, stats, and scan latency.
type ScanResult struct {
	RootName    string     `json:"rootName"`
	RootPath    string     `json:"rootPath"`
	Tree        *Node      `json:"tree"`
	Files       []FlatFile `json:"files"`
	KindStats   []KindStat `json:"kindStats"`
	TotalFiles  int        `json:"totalFiles"`
	TotalDirs   int        `json:"totalDirs"`
	TotalBytes  int64      `json:"totalBytes"`
	ScanMs      float64    `json:"scanMs"`
	ShowHidden  bool       `json:"showHidden"`
	ShowBuild   bool       `json:"showBuild"`
	CompactDirs bool       `json:"compactDirs"`
}

type scanAccumulator struct {
	rootPath   string
	opts       Options
	files      []FlatFile
	kindMap    map[filetype.Kind]*KindStat
	totalDirs  int
	totalBytes int64
}

// Scan traverses rootPath according to opts and returns the tree and flat index.
func Scan(rootPath string, opts Options) (*ScanResult, error) {
	startedAt := time.Now()
	absRoot, err := filepath.Abs(rootPath)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(absRoot)
	if err != nil {
		return nil, err
	}
	acc := &scanAccumulator{
		rootPath: absRoot,
		opts:     opts,
		kindMap:  make(map[filetype.Kind]*KindStat),
	}
	rootNode, err := acc.walkDir(absRoot, "", info.Name())
	if err != nil {
		return nil, err
	}
	if opts.CompactDirs {
		compactTree(rootNode, true)
	}
	return &ScanResult{
		RootName:    info.Name(),
		RootPath:    absRoot,
		Tree:        rootNode,
		Files:       acc.files,
		KindStats:   sortedKindStats(acc.kindMap),
		TotalFiles:  len(acc.files),
		TotalDirs:   acc.totalDirs,
		TotalBytes:  acc.totalBytes,
		ScanMs:      float64(time.Since(startedAt).Microseconds()) / 1000.0,
		ShowHidden:  opts.ShowHidden,
		ShowBuild:   opts.ShowBuild,
		CompactDirs: opts.CompactDirs,
	}, nil
}

func (a *scanAccumulator) walkDir(absPath, relPath, name string) (*Node, error) {
	entries, err := os.ReadDir(absPath)
	if err != nil {
		return &Node{Name: name, Path: relPath, IsDir: true}, nil
	}
	node := &Node{
		Name:     name,
		Path:     relPath,
		IsDir:    true,
		IsHidden: filetype.IsDotEntry(name),
	}
	for _, entry := range entries {
		child := a.processEntry(absPath, relPath, entry)
		if child != nil {
			node.Children = append(node.Children, child)
			node.FileCount += childFileCount(child)
		}
	}
	sortNodes(node.Children)
	return node, nil
}

func (a *scanAccumulator) processEntry(parentAbs, parentRel string, entry os.DirEntry) *Node {
	name := entry.Name()
	isDot := filetype.IsDotEntry(name)
	if isDot && !a.opts.ShowHidden {
		return nil
	}
	if entry.Type()&os.ModeSymlink != 0 {
		return nil
	}
	childRel := name
	if parentRel != "" {
		childRel = parentRel + "/" + name
	}
	childAbs := filepath.Join(parentAbs, name)
	if entry.IsDir() {
		if !a.opts.ShowBuild && filetype.IsBuildDir(name) {
			return nil
		}
		a.totalDirs++
		dirNode, _ := a.walkDir(childAbs, childRel, name)
		if info, err := entry.Info(); err == nil {
			dirNode.ModTime = info.ModTime().Unix()
			dirNode.CreateTime = fileBirthTime(info)
		}
		return dirNode
	}
	return a.buildFileNode(childRel, name, entry)
}

func (a *scanAccumulator) buildFileNode(relPath, name string, entry os.DirEntry) *Node {
	var size, modTime, createTime int64
	if info, err := entry.Info(); err == nil {
		size = info.Size()
		modTime = info.ModTime().Unix()
		createTime = fileBirthTime(info)
	}
	meta := filetype.Classify(name)
	a.totalBytes += size
	a.recordKindStat(meta.Kind, size)
	a.files = append(a.files, FlatFile{
		Name:       name,
		Path:       relPath,
		Size:       size,
		ModTime:    modTime,
		CreateTime: createTime,
		Kind:       meta.Kind,
		Language:   meta.Language,
		IsBinary:   meta.IsBinary,
	})
	return &Node{
		Name:       name,
		Path:       relPath,
		IsDir:      false,
		Size:       size,
		ModTime:    modTime,
		CreateTime: createTime,
		Kind:       meta.Kind,
		Language:   meta.Language,
		IsHidden:   filetype.IsDotEntry(name),
	}
}

func (a *scanAccumulator) recordKindStat(kind filetype.Kind, size int64) {
	stat, exists := a.kindMap[kind]
	if !exists {
		stat = &KindStat{Kind: kind}
		a.kindMap[kind] = stat
	}
	stat.FileCount++
	stat.TotalBytes += size
}

func childFileCount(n *Node) int {
	if n.IsDir {
		return n.FileCount
	}
	return 1
}

func sortNodes(nodes []*Node) {
	sort.Slice(nodes, func(i, j int) bool {
		if nodes[i].IsDir != nodes[j].IsDir {
			return nodes[i].IsDir
		}
		return strings.ToLower(nodes[i].Name) < strings.ToLower(nodes[j].Name)
	})
}

func compactTree(node *Node, isRoot bool) {
	if !node.IsDir {
		return
	}
	for !isRoot && len(node.Children) == 1 && node.Children[0].IsDir {
		child := node.Children[0]
		node.Name = node.Name + "/" + child.Name
		node.Path = child.Path
		node.Children = child.Children
	}
	for _, child := range node.Children {
		compactTree(child, false)
	}
}

func sortedKindStats(kindMap map[filetype.Kind]*KindStat) []KindStat {
	stats := make([]KindStat, 0, len(kindMap))
	for _, stat := range kindMap {
		stats = append(stats, *stat)
	}
	sort.Slice(stats, func(i, j int) bool {
		if stats[i].FileCount != stats[j].FileCount {
			return stats[i].FileCount > stats[j].FileCount
		}
		return stats[i].Kind < stats[j].Kind
	})
	return stats
}
