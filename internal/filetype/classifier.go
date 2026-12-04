package filetype

import (
	"path/filepath"
	"strings"
)

// Kind identifies the semantic file category used for coloring and highlighting.
type Kind string

const (
	KindKotlin     Kind = "kotlin"
	KindJava       Kind = "java"
	KindGradle     Kind = "gradle"
	KindManifest   Kind = "manifest"
	KindXML        Kind = "xml"
	KindMarkdown   Kind = "markdown"
	KindJSON       Kind = "json"
	KindTOML       Kind = "toml"
	KindProperties Kind = "properties"
	KindProGuard   Kind = "proguard"
	KindCPP        Kind = "cpp"
	KindShell      Kind = "shell"
	KindYAML       Kind = "yaml"
	KindImage      Kind = "image"
	KindWeb        Kind = "web"
	KindText       Kind = "text"
	KindBinary     Kind = "binary"
)

// Meta describes classification metadata for a file.
type Meta struct {
	Kind     Kind   `json:"kind"`
	Language string `json:"language"`
	IsBinary bool   `json:"isBinary"`
	IsImage  bool   `json:"isImage"`
}

var buildDirNames = map[string]bool{
	"build":               true,
	"bin":                 true,
	"gen":                 true,
	"obj":                 true,
	"generated":           true,
	"intermediates":       true,
	"outputs":             true,
	"captures":            true,
	"externalnativebuild": true,
	"build-cache":         true,
	"node_modules":        true,
	"__pycache__":         true,
	"target":              true,
	"dist":                true,
	"out":                 true,
}

var imageExtensions = map[string]bool{
	".png":  true,
	".jpg":  true,
	".jpeg": true,
	".webp": true,
	".gif":  true,
	".svg":  true,
	".ico":  true,
	".bmp":  true,
}

var binaryExtensions = map[string]bool{
	".jar": true, ".aar": true, ".apk": true, ".aab": true,
	".dex": true, ".class": true, ".so": true, ".o": true,
	".a": true, ".dylib": true, ".dll": true, ".exe": true,
	".zip": true, ".tar": true, ".gz": true, ".7z": true,
	".keystore": true, ".jks": true, ".p12": true,
	".ttf": true, ".otf": true, ".woff": true, ".woff2": true,
	".pdf": true, ".mp3": true, ".mp4": true, ".ogg": true, ".wav": true,
	".db": true, ".sqlite": true, ".bin": true, ".flat": true,
}

// IsDotEntry reports whether a directory or file name starts with a dot.
func IsDotEntry(name string) bool {
	return strings.HasPrefix(name, ".")
}

// IsBuildDir reports whether a directory name is a generated build/vendor directory.
func IsBuildDir(name string) bool {
	lower := strings.ToLower(name)
	if buildDirNames[lower] {
		return true
	}
	return strings.HasPrefix(lower, "cmake-build-")
}

// Classify returns the file kind, syntax language, and binary/image flags for a filename.
func Classify(name string) Meta {
	lower := strings.ToLower(name)
	if lower == "androidmanifest.xml" {
		return Meta{Kind: KindManifest, Language: "xml"}
	}
	if lower == "gradlew" || lower == "gradlew.bat" {
		return Meta{Kind: KindShell, Language: "shell"}
	}
	if lower == "cmakelists.txt" {
		return Meta{Kind: KindCPP, Language: "cpp"}
	}
	if strings.HasSuffix(lower, ".gradle.kts") || strings.HasSuffix(lower, ".gradle") {
		return Meta{Kind: KindGradle, Language: "gradle"}
	}
	return classifyByExtension(strings.ToLower(filepath.Ext(lower)))
}

func classifyByExtension(ext string) Meta {
	if imageExtensions[ext] {
		return Meta{Kind: KindImage, Language: "image", IsBinary: ext != ".svg", IsImage: true}
	}
	if binaryExtensions[ext] {
		return Meta{Kind: KindBinary, Language: "binary", IsBinary: true}
	}
	switch ext {
	case ".kt":
		return Meta{Kind: KindKotlin, Language: "kotlin"}
	case ".kts":
		return Meta{Kind: KindGradle, Language: "gradle"}
	case ".java":
		return Meta{Kind: KindJava, Language: "java"}
	case ".xml", ".xsd":
		return Meta{Kind: KindXML, Language: "xml"}
	case ".md", ".markdown":
		return Meta{Kind: KindMarkdown, Language: "markdown"}
	case ".json", ".jsonc":
		return Meta{Kind: KindJSON, Language: "json"}
	case ".toml":
		return Meta{Kind: KindTOML, Language: "toml"}
	case ".properties", ".cfg", ".conf", ".ini", ".env":
		return Meta{Kind: KindProperties, Language: "properties"}
	case ".pro":
		return Meta{Kind: KindProGuard, Language: "proguard"}
	case ".c", ".cc", ".cpp", ".cxx", ".h", ".hpp", ".hh":
		return Meta{Kind: KindCPP, Language: "cpp"}
	case ".sh", ".bash", ".zsh", ".bat", ".cmd", ".py":
		return Meta{Kind: KindShell, Language: "shell"}
	case ".yml", ".yaml":
		return Meta{Kind: KindYAML, Language: "yaml"}
	case ".html", ".htm", ".css", ".js", ".ts", ".jsx", ".tsx":
		return Meta{Kind: KindWeb, Language: "web"}
	default:
		return Meta{Kind: KindText, Language: "text"}
	}
}

// LooksBinary checks the first chunk of file bytes for NUL bytes indicating binary content.
func LooksBinary(sample []byte) bool {
	limit := len(sample)
	if limit > 8192 {
		limit = 8192
	}
	for i := 0; i < limit; i++ {
		if sample[i] == 0 {
			return true
		}
	}
	return false
}
