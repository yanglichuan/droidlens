# ◆ DroidLens — Ultra-Fast Android Project Code Viewer

> **告别动辄吃掉 8GB 内存的 Android Studio！** 毫秒级启动、极低内存占用（~2.3 MB）、高对比度霓虹色彩区分文件类型的本地 Android 工程代码查看器。
>
> **Go 原生引擎底层（零外部依赖、单二进制内嵌 Web UI） + 高对比度 Web 工作台。**

---

## ✨ 核心特性 (Features)

- **⚡ Go 原生高性能引擎**：单文件原生二进制（仅 ~6 MB），零外部依赖；并发 Goroutine 全文搜索 + 内存索引缓存，全项目扫描 **< 5ms**，常驻内存仅 **2~4 MB**。
- **🎨 高对比度霓虹色彩体系**：每种文件类型拥有专属的高饱和度标志色、缩写徽章（Badge）、文件树高亮着色、以及 Tab 顶部色条，一眼区分所有文件：
  | 文件类型 | 徽章 | 标志色 | 适用文件 |
  | :--- | :---: | :--- | :--- |
  | **Kotlin** | `KT` | `#C084FC` 电光紫 | `.kt` |
  | **Java** | `JV` | `#FB923C` 烈焰橙 | `.java` |
  | **Gradle** | `GR` | `#34D399` 霓虹绿 | `.gradle`, `.gradle.kts`, `.kts` |
  | **Manifest** | `MF` | `#FF4D6D` 信号红 | `AndroidManifest.xml` |
  | **XML** | `XM` | `#22D3EE` 极光青 | Layout / Values / Drawable `.xml` |
  | **Markdown** | `MD` | `#F472B6` 玫瑰粉 | `.md`, `.markdown` |
  | **JSON** | `JS` | `#FACC15` 太阳黄 | `.json` |
  | **TOML** | `TM` | `#A3E635` 酸橙绿 | `libs.versions.toml`, `.toml` |
  | **Properties** | `PR` | `#38BDF8` 天空蓝 | `.properties`, `.ini`, `.env` |
  | **ProGuard / C++ / Image** | `PG` / `C+` / `IM` | `#F97316` / `#818CF8` / `#FB7185` | `.pro`, `.cpp/.h`, `.png/.webp/.svg` |
- **🙈 默认隐藏点目录与构建产物**：默认自动隐藏 `.git`、`.gradle`、`.idea`、`.kotlin` 等点文件/点目录以及 `build/` 目录，并在工具栏提供一键开关（`.* Hidden`、`build/`、`Pkg` 空包折叠）。
- **📱 Android 工程专属洞察面板 (Overview)**：自动解析 `settings.gradle(.kts)`、`build.gradle(.kts)` 与 `AndroidManifest.xml`，一键展示 `applicationId`、`minSdk`/`targetSdk`/`compileSdk`、模块列表、权限清单、核心依赖、文件色彩光谱条与关键入口快捷跳转。
- **🌈 深度语法高亮与实时预览**：
  - 离线内置针对 Android 优化的词法高亮引擎（支持 Kotlin / Java / Gradle DSL / XML 资源引用与颜色色块预览 / JSON / TOML / Properties / ProGuard / C++ / Shell / Markdown）。
  - **Markdown 渲染预览 + 源码切换**。
  - **Android Vector Drawable (`<vector>`) 实时转 SVG 矢量预览**，图片资源棋盘格透明预览。
  - **右侧 Symbol Outline 符号大纲**：自动提取 `@Composable`、`class`/`interface`/`object`/`fun`、Gradle Block、XML `android:id` 与 Markdown 标题，点击平滑跳转。
- **🔍 并发全文搜索 & Quick Open (`⌘K` / `⌘P`)**：支持正则、大小写敏感、按文件类型过滤，毫秒级返回结果并高亮定位到行。
- **⏻ 一键停止自身服务 (`Stop Server`)**：页面右上角提供醒目的红色 **Stop Server** 按钮，二次确认后调用 `/api/shutdown` 优雅关闭 Go 后端进程并释放端口与内存。

---

## 📸 界面截图 (Screenshots)

### 1. Android 工程全景看板 & 高对比度文件树
> 展示 SDK 版本、文件色彩光谱（File Color Spectrum）、关键入口快捷卡片、默认隐藏点目录的文件树，以及右上角醒目的 `Stop Server` 按钮。

![Android Project Overview](docs/screenshots/overview.png)

### 2. Kotlin 源码高亮 + 多彩标签页 + 右侧符号大纲
> 不同类型的标签页顶部带有专属颜色指示条，支持 `@Composable` / 注解 / 类型高亮与右侧 Symbol Outline 一键跳转。

![Kotlin Code Viewer](docs/screenshots/kotlin-code.png)

### 3. Go 并发全文搜索
> 基于 Goroutine 工作池的毫秒级全项目代码搜索，支持按文件类型、正则、大小写过滤，点击直达对应代码行。

![Concurrent Full-Text Search](docs/screenshots/search-view.png)

### 4. Markdown 文档富文本预览
> 支持在渲染预览（表格、代码块高亮、引用）与原始源码之间一键切换。

![Markdown Rich Preview](docs/screenshots/markdown-preview.png)

---

## 🚀 快速开始 (Quick Start)

### 方式一：源码构建单文件二进制（推荐）

```bash
git clone https://github.com/yanglichuan/droidlens.git
cd droidlens
go build -ldflags="-s -w" -o droidlens .

# 查看任意 Android 工程（默认自动打开浏览器）
./droidlens /path/to/your-android-project
```

### 方式二：直接 `go run` 启动

```bash
go run . -dir /path/to/your-android-project -port 8765
```

### 命令行参数

| 参数 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `-dir` | 当前目录（或第一个位置参数） | 要查看的 Android 工程根目录 |
| `-port` | `8765` | HTTP 服务监听端口（`0` 表示自动分配空闲端口） |
| `-host` | `127.0.0.1` | 监听地址 |
| `-no-open` | `false` | 启动时不自动打开默认浏览器 |

---

## ⌨️ 快捷键 (Shortcuts)

- `⌘K` / `⌘P`（或 `Ctrl+K` / `Ctrl+P`）：打开 Quick Open 快速文件跳转
- `⌘⇧F`（或 `Ctrl+Shift+F`）：切换到并发全文搜索面板
- `Esc`：关闭弹窗

---

## 🏗️ 技术架构 (Architecture)

```text
droidlens/
├── main.go                       # CLI 入口、embed.FS 打包、优雅停机信号处理
├── internal/
│   ├── filetype/classifier.go    # Android 文件语义分类、点文件与构建目录识别
│   ├── scanner/scanner.go        # 高性能目录树扫描、空包折叠、文件类型统计
│   ├── android/analyzer.go       # Gradle & AndroidManifest 静态元数据解析
│   ├── search/searcher.go        # Goroutine 并发工作池全文搜索引擎
│   └── server/server.go          # Gzip HTTP 服务、路径穿越防护、/api/shutdown
├── web/                          # 内嵌至 Go 二进制的零依赖前端界面
│   ├── index.html
│   ├── css/styles.css
│   └── js/
│       ├── filetypes.js          # 高对比度色彩与徽章映射
│       ├── highlighter.js        # 离线多语言语法高亮引擎（含 XML Hex 色块）
│       ├── markdown.js           # Markdown 渲染器 + Android Vector 转 SVG
│       ├── outline.js            # 符号大纲提取器
│       └── app.js                # 工作台交互与状态管理
└── docs/screenshots/             # 真实运行截图
```

---

## 🧪 运行测试

```bash
go test -v -race ./...
```

---

## 📄 License

MIT License
