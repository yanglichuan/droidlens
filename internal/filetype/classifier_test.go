package filetype

import "testing"

func TestClassifyAndroidFiles(t *testing.T) {
	cases := []struct {
		name     string
		wantKind Kind
		wantLang string
		wantBin  bool
	}{
		{"MainActivity.kt", KindKotlin, "kotlin", false},
		{"LegacyHelper.java", KindJava, "java", false},
		{"build.gradle.kts", KindGradle, "gradle", false},
		{"settings.gradle", KindGradle, "gradle", false},
		{"AndroidManifest.xml", KindManifest, "xml", false},
		{"activity_main.xml", KindXML, "xml", false},
		{"README.md", KindMarkdown, "markdown", false},
		{"libs.versions.toml", KindTOML, "toml", false},
		{"gradle.properties", KindProperties, "properties", false},
		{"proguard-rules.pro", KindProGuard, "proguard", false},
		{"ic_launcher.png", KindImage, "image", true},
		{"app-release.apk", KindBinary, "binary", true},
	}
	for _, tc := range cases {
		got := Classify(tc.name)
		if got.Kind != tc.wantKind || got.Language != tc.wantLang || got.IsBinary != tc.wantBin {
			t.Errorf("Classify(%q) = %+v, want kind=%s lang=%s bin=%v", tc.name, got, tc.wantKind, tc.wantLang, tc.wantBin)
		}
	}
}

func TestDotAndBuildDetection(t *testing.T) {
	if !IsDotEntry(".git") || !IsDotEntry(".gradle") || IsDotEntry("app") {
		t.Fatal("unexpected IsDotEntry result")
	}
	if !IsBuildDir("build") || !IsBuildDir("node_modules") || IsBuildDir("src") {
		t.Fatal("unexpected IsBuildDir result")
	}
}
