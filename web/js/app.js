(() => {
  const FT = window.DroidFileTypes;
  const HL = window.DroidHighlighter;
  const MD = window.DroidMarkdown;
  const OL = window.DroidOutline;
  const esc = FT.escapeHTML;

  const state = {
    scan: null,
    overview: null,
    stats: null,
    showHidden: false,
    showBuild: false,
    compactDirs: true,
    treeFilter: '',
    kindFilter: '',
    sortBy: localStorage.getItem('droidlens.sortBy') || 'name',
    sortDesc: localStorage.getItem('droidlens.sortDesc') === '1',
    expandedDirs: new Set(['', 'app', 'app/src', 'app/src/main']),
    tabs: [],
    activeTab: '__overview__',
    fileCache: new Map(),
    viewModes: new Map(),
    wrapLines: false,
    searchCase: false,
    searchRegex: false,
    qoSelected: 0,
    qoItems: [],
    statsTimer: null
  };

  const el = {};

  document.addEventListener('DOMContentLoaded', () => {
    bindDomRefs();
    bindEvents();
    initTheme();
    initSidebarResize();
    loadProject();
    state.statsTimer = setInterval(refreshStats, 5000);
  });

  function bindDomRefs() {
    const ids = [
      'btn-home', 'btn-project-switch', 'project-name-label', 'project-dropdown',
      'input-custom-path', 'btn-open-custom-path', 'sibling-projects-list',
      'btn-quick-open', 'btn-theme-switch', 'theme-icon', 'theme-label', 'theme-dropdown',
      'btn-toggle-outline', 'btn-refresh', 'btn-stop-server',
      'mode-files', 'mode-search', 'panel-explorer', 'panel-search',
      'input-tree-filter', 'btn-clear-tree-filter', 'toggle-hidden', 'toggle-build',
      'toggle-compact', 'btn-collapse-all', 'btn-expand-all', 'select-sort-by', 'btn-sort-order', 'kind-filter-strip',
      'file-tree', 'input-search-query', 'btn-run-search', 'opt-case', 'opt-regex',
      'opt-search-kind', 'search-meta', 'search-results', 'sidebar', 'sidebar-resizer',
      'tabs-bar', 'file-toolbar', 'viewport', 'outline-panel', 'outline-count', 'outline-list',
      'status-file-badge', 'status-path', 'status-scan', 'status-files', 'status-mem',
      'modal-quick-open', 'input-quick-open', 'quick-open-list',
      'modal-stop', 'btn-cancel-stop', 'btn-confirm-stop', 'stopped-overlay', 'stopped-stats',
      'context-menu'
    ];
    ids.forEach((id) => { el[id] = document.getElementById(id); });
  }

  function bindEvents() {
    el['btn-home'].addEventListener('click', () => activateTab('__overview__'));
    el['btn-refresh'].addEventListener('click', async () => {
      await fetch('/api/refresh', { method: 'POST' });
      state.fileCache.clear();
      loadProject();
    });
    el['btn-toggle-outline'].addEventListener('click', () => {
      el['outline-panel'].classList.toggle('hidden');
      el['btn-toggle-outline'].classList.toggle('active');
    });

    // Project switcher & Theme switcher
    el['btn-project-switch'].addEventListener('click', (e) => {
      e.stopPropagation();
      el['theme-dropdown'].classList.add('hidden');
      el['project-dropdown'].classList.toggle('hidden');
    });
    el['btn-theme-switch'].addEventListener('click', (e) => {
      e.stopPropagation();
      el['project-dropdown'].classList.add('hidden');
      el['theme-dropdown'].classList.toggle('hidden');
    });
    el['theme-dropdown'].querySelectorAll('[data-theme-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyTheme(btn.dataset.themePick);
        el['theme-dropdown'].classList.add('hidden');
      });
    });
    document.addEventListener('click', (e) => {
      if (!el['project-dropdown'].contains(e.target) && e.target !== el['btn-project-switch']) {
        el['project-dropdown'].classList.add('hidden');
      }
      if (!el['theme-dropdown'].contains(e.target) && !el['btn-theme-switch'].contains(e.target)) {
        el['theme-dropdown'].classList.add('hidden');
      }
    });
    el['btn-open-custom-path'].addEventListener('click', () => switchProject(el['input-custom-path'].value));
    el['input-custom-path'].addEventListener('keydown', (e) => {
      if (e.key === 'Enter') switchProject(el['input-custom-path'].value);
    });

    // Sidebar modes
    el['mode-files'].addEventListener('click', () => setSidebarMode('files'));
    el['mode-search'].addEventListener('click', () => setSidebarMode('search'));

    // Explorer controls (debounced + IME-safe for 20k+ file repos)
    let filterTimer = null;
    let isComposing = false;
    const triggerTreeFilter = () => {
      state.treeFilter = el['input-tree-filter'].value.trim().toLowerCase();
      el['btn-clear-tree-filter'].classList.toggle('hidden', !state.treeFilter);
      renderTree();
    };
    el['input-tree-filter'].addEventListener('compositionstart', () => { isComposing = true; });
    el['input-tree-filter'].addEventListener('compositionend', () => {
      isComposing = false;
      clearTimeout(filterTimer);
      triggerTreeFilter();
    });
    el['input-tree-filter'].addEventListener('input', () => {
      el['btn-clear-tree-filter'].classList.toggle('hidden', !el['input-tree-filter'].value.trim());
      if (isComposing) return;
      clearTimeout(filterTimer);
      filterTimer = setTimeout(triggerTreeFilter, 120);
    });
    el['btn-clear-tree-filter'].addEventListener('click', () => {
      clearTimeout(filterTimer);
      el['input-tree-filter'].value = '';
      state.treeFilter = '';
      el['btn-clear-tree-filter'].classList.add('hidden');
      renderTree();
    });

    // Single delegated click listener for the entire file tree (O(1) listeners)
    el['file-tree'].addEventListener('click', async (e) => {
      const copyBtn = e.target.closest('.tree-copy-btn');
      if (copyBtn) {
        e.stopPropagation();
        const rel = copyBtn.dataset.copyPath || '';
        const text = e.altKey ? buildAbsPath(rel) : rel;
        await copyToClipboard(text);
        copyBtn.textContent = '✓';
        copyBtn.classList.add('copied');
        setTimeout(() => {
          copyBtn.textContent = '⧉';
          copyBtn.classList.remove('copied');
        }, 1000);
        return;
      }
      const row = e.target.closest('.tree-row');
      if (!row) return;
      if (row.dataset.dir !== undefined) {
        const p = row.dataset.dir;
        if (state.expandedDirs.has(p)) state.expandedDirs.delete(p);
        else state.expandedDirs.add(p);
        renderTree();
      } else if (row.dataset.file) {
        openFile(row.dataset.file);
      }
    });
    el['toggle-hidden'].addEventListener('click', () => {
      state.showHidden = !state.showHidden;
      el['toggle-hidden'].classList.toggle('active', state.showHidden);
      loadTreeAndOverview();
    });
    el['toggle-build'].addEventListener('click', () => {
      state.showBuild = !state.showBuild;
      el['toggle-build'].classList.toggle('active', state.showBuild);
      loadTreeAndOverview();
    });
    el['toggle-compact'].addEventListener('click', () => {
      state.compactDirs = !state.compactDirs;
      el['toggle-compact'].classList.toggle('active', state.compactDirs);
      loadTreeAndOverview();
    });
    el['btn-collapse-all'].addEventListener('click', () => {
      state.expandedDirs.clear();
      state.expandedDirs.add('');
      renderTree();
    });
    el['btn-expand-all'].addEventListener('click', () => {
      if (state.scan) collectAllDirPaths(state.scan.tree, state.expandedDirs);
      renderTree();
    });
    el['select-sort-by'].value = state.sortBy;
    el['btn-sort-order'].textContent = state.sortDesc ? '↓' : '↑';
    el['select-sort-by'].addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      state.sortDesc = state.sortBy === 'mtime' || state.sortBy === 'ctime' || state.sortBy === 'size';
      localStorage.setItem('droidlens.sortBy', state.sortBy);
      localStorage.setItem('droidlens.sortDesc', state.sortDesc ? '1' : '0');
      el['btn-sort-order'].textContent = state.sortDesc ? '↓' : '↑';
      renderTree();
    });
    el['btn-sort-order'].addEventListener('click', () => {
      state.sortDesc = !state.sortDesc;
      localStorage.setItem('droidlens.sortDesc', state.sortDesc ? '1' : '0');
      el['btn-sort-order'].textContent = state.sortDesc ? '↓' : '↑';
      renderTree();
    });

    // Search
    el['btn-run-search'].addEventListener('click', runSearch);
    el['input-search-query'].addEventListener('keydown', (e) => {
      if (e.key === 'Enter') runSearch();
    });
    el['opt-case'].addEventListener('click', () => {
      state.searchCase = !state.searchCase;
      el['opt-case'].classList.toggle('active', state.searchCase);
      if (el['input-search-query'].value.trim()) runSearch();
    });
    el['opt-regex'].addEventListener('click', () => {
      state.searchRegex = !state.searchRegex;
      el['opt-regex'].classList.toggle('active', state.searchRegex);
      if (el['input-search-query'].value.trim()) runSearch();
    });
    el['opt-search-kind'].addEventListener('change', () => {
      if (el['input-search-query'].value.trim()) runSearch();
    });

    // Quick Open
    el['btn-quick-open'].addEventListener('click', openQuickOpen);
    el['modal-quick-open'].addEventListener('click', (e) => {
      if (e.target === el['modal-quick-open']) closeQuickOpen();
    });
    el['input-quick-open'].addEventListener('input', renderQuickOpenList);
    el['input-quick-open'].addEventListener('keydown', handleQuickOpenKey);

    // Stop Server
    el['btn-stop-server'].addEventListener('click', () => el['modal-stop'].classList.remove('hidden'));
    el['btn-cancel-stop'].addEventListener('click', () => el['modal-stop'].classList.add('hidden'));
    el['modal-stop'].addEventListener('click', (e) => {
      if (e.target === el['modal-stop']) el['modal-stop'].classList.add('hidden');
    });
    el['btn-confirm-stop'].addEventListener('click', executeStopServer);

    // Right-click context menu on file tree & tabs
    let ctxTargetPath = '';
    const hideContextMenu = () => { el['context-menu'].classList.add('hidden'); };
    const showContextMenu = (e, relPath) => {
      if (!relPath) return;
      e.preventDefault();
      ctxTargetPath = relPath;
      const menu = el['context-menu'];
      menu.classList.remove('hidden');
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const mw = menu.offsetWidth || 215;
      const mh = menu.offsetHeight || 155;
      menu.style.left = `${Math.min(e.clientX, vw - mw - 8)}px`;
      menu.style.top = `${Math.min(e.clientY, vh - mh - 8)}px`;
    };
    el['file-tree'].addEventListener('contextmenu', (e) => {
      const row = e.target.closest('.tree-row');
      if (!row) return;
      const rel = row.dataset.file || row.dataset.dir || '';
      showContextMenu(e, rel);
    });
    el['tabs-bar'].addEventListener('contextmenu', (e) => {
      const tab = e.target.closest('[data-tab]');
      if (!tab || tab.dataset.tab === '__overview__') return;
      showContextMenu(e, tab.dataset.tab);
    });
    el['context-menu'].addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-ctx-action]');
      if (!btn || !ctxTargetPath) return;
      const action = btn.dataset.ctxAction;
      hideContextMenu();
      if (action === 'open-external') {
        await openExternal(ctxTargetPath, false);
      } else if (action === 'reveal-finder') {
        await openExternal(ctxTargetPath, true);
      } else if (action === 'copy-rel') {
        await copyToClipboard(ctxTargetPath);
      } else if (action === 'copy-abs') {
        await copyToClipboard(buildAbsPath(ctxTargetPath));
      }
    });
    document.addEventListener('click', (e) => {
      if (!el['context-menu'].contains(e.target)) hideContextMenu();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hideContextMenu();
    });

    // Global keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === 'k' || e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        openQuickOpen();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSidebarMode('search');
        el['input-search-query'].focus();
      } else if (e.key === 'Escape') {
        closeQuickOpen();
        el['modal-stop'].classList.add('hidden');
      }
    });
  }

  async function loadProject() {
    await Promise.all([loadTreeAndOverview(), refreshStats()]);
    renderTabs();
    renderActiveView();
  }

  async function loadTreeAndOverview() {
    const qs = `hidden=${state.showHidden ? 1 : 0}&build=${state.showBuild ? 1 : 0}&compact=${state.compactDirs ? 1 : 0}`;
    const [treeRes, ovRes] = await Promise.all([
      fetch(`/api/tree?${qs}`).then((r) => r.json()),
      fetch(`/api/overview?${qs}`).then((r) => r.json())
    ]);
    state.scan = treeRes;
    state.overview = ovRes;
    if (treeRes.files) {
      for (let i = 0; i < treeRes.files.length; i++) {
        treeRes.files[i]._lcPath = treeRes.files[i].path.toLowerCase();
        treeRes.files[i]._lcName = treeRes.files[i].name.toLowerCase();
      }
    }
    el['project-name-label'].textContent = treeRes.rootName;
    el['status-scan'].textContent = `SCAN ${treeRes.scanMs.toFixed(1)}ms`;
    el['status-files'].textContent = `${treeRes.totalFiles} FILES`;
    autoExpandTopLevel(treeRes.tree);
    renderKindFilterStrip();
    renderTree();
    if (state.activeTab === '__overview__') renderOverview();
  }

  function autoExpandTopLevel(root) {
    if (!root || !root.children) return;
    state.expandedDirs.add('');
    root.children.forEach((child) => {
      if (child.isDir && (child.name === 'app' || child.name === 'gradle' || child.name.startsWith('app/'))) {
        state.expandedDirs.add(child.path);
      }
    });
  }

  async function refreshStats() {
    try {
      const stats = await fetch('/api/stats').then((r) => r.json());
      state.stats = stats;
      el['status-mem'].textContent = `MEM ${stats.memoryMB.toFixed(1)} MB`;
      renderSiblingProjects(stats.siblings || [], stats.rootPath);
    } catch (_) {
      // Server may have stopped
    }
  }

  function renderSiblingProjects(siblings, currentPath) {
    if (!siblings.length) {
      el['sibling-projects-list'].innerHTML = '<div class="outline-empty">No sibling Gradle projects found.</div>';
      return;
    }
    el['sibling-projects-list'].innerHTML = siblings.map((p) => {
      const isCur = p.path === currentPath;
      return `<button class="sibling-item ${isCur ? 'current' : ''}" data-path="${esc(p.path)}">
        <span>${esc(p.name)}</span>
        <span style="font-size:10px;opacity:0.7">${isCur ? 'ACTIVE' : 'ANDROID'}</span>
      </button>`;
    }).join('');
    el['sibling-projects-list'].querySelectorAll('.sibling-item').forEach((btn) => {
      btn.addEventListener('click', () => switchProject(btn.dataset.path));
    });
  }

  async function switchProject(targetPath) {
    if (!targetPath || !targetPath.trim()) return;
    const res = await fetch('/api/project', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: targetPath.trim() })
    });
    if (!res.ok) {
      const err = await res.json();
      alert(err.error || 'Failed to switch project');
      return;
    }
    el['project-dropdown'].classList.add('hidden');
    state.tabs = [];
    state.fileCache.clear();
    state.activeTab = '__overview__';
    state.expandedDirs = new Set(['']);
    state.kindFilter = '';
    await loadProject();
  }

  function renderKindFilterStrip() {
    if (!state.scan) return;
    const stats = state.scan.kindStats.slice(0, 8);
    el['kind-filter-strip'].innerHTML = stats.map((st) => {
      const t = FT.get(st.kind);
      const isActive = state.kindFilter === st.kind;
      return `<button class="kind-chip ${isActive ? 'active' : ''}" data-kind="${st.kind}"
        style="color:${t.color};background:${t.bg};border-color:${isActive ? t.color : t.border};--chip-glow:${t.glow}">
        <span>${t.badge}</span><span class="kind-chip-count">${st.fileCount}</span>
      </button>`;
    }).join('');
    el['kind-filter-strip'].querySelectorAll('.kind-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        state.kindFilter = state.kindFilter === chip.dataset.kind ? '' : chip.dataset.kind;
        renderKindFilterStrip();
        renderTree();
      });
    });
  }

  const MAX_FILTER_RESULTS = 200;
  const MAX_TREE_ROWS = 800;

  function renderTree() {
    if (!state.scan || !state.scan.tree) return;
    if (state.treeFilter || state.kindFilter) {
      renderFilteredFlatList();
      return;
    }
    const htmlParts = [];
    const budget = { rendered: 0, truncated: false };
    renderTreeChildren(state.scan.tree.children || [], 0, htmlParts, budget);
    if (budget.truncated) {
      htmlParts.push(`<div class="outline-empty">Showing first ${MAX_TREE_ROWS} visible rows. Use Filter or ⌘K to jump directly.</div>`);
    }
    el['file-tree'].innerHTML = htmlParts.length
      ? htmlParts.join('')
      : '<div class="outline-empty">No files found.</div>';
  }

  function compareEntries(a, b) {
    if (Boolean(a.isDir) !== Boolean(b.isDir)) {
      return a.isDir ? -1 : 1;
    }
    let diff = 0;
    if (state.sortBy === 'mtime') {
      diff = (a.modTime || 0) - (b.modTime || 0);
    } else if (state.sortBy === 'ctime') {
      diff = (a.createTime || 0) - (b.createTime || 0);
    } else if (state.sortBy === 'size') {
      diff = (a.size || 0) - (b.size || 0);
    } else if (state.sortBy === 'kind') {
      diff = String(a.kind || '').localeCompare(String(b.kind || ''));
    }
    if (diff === 0) {
      diff = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    }
    return state.sortDesc ? -diff : diff;
  }

  function formatShortTime(unixSec) {
    if (!unixSec) return '';
    const d = new Date(unixSec * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    const now = new Date();
    if (d.getFullYear() === now.getFullYear()) {
      return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function rowMetaHint(entry, fallbackText) {
    if (state.sortBy === 'mtime') return formatShortTime(entry.modTime);
    if (state.sortBy === 'ctime') return formatShortTime(entry.createTime);
    return fallbackText;
  }

  function renderFilteredFlatList() {
    const files = state.scan.files || [];
    const term = state.treeFilter;
    const kind = state.kindFilter;
    const matched = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (kind && f.kind !== kind) continue;
      if (term && !f._lcPath.includes(term)) continue;
      matched.push(f);
    }
    const totalMatches = matched.length;
    if (totalMatches === 0) {
      el['file-tree'].innerHTML = '<div class="outline-empty">No matching files.</div>';
      return;
    }

    if (state.sortBy !== 'name' || state.sortDesc) {
      matched.sort(compareEntries);
    }
    const visible = matched.slice(0, MAX_FILTER_RESULTS);

    const parts = [];
    if (totalMatches > MAX_FILTER_RESULTS) {
      parts.push(`<div class="outline-empty" style="padding:6px 10px;text-align:left;font-family:var(--font-mono);font-size:10.5px">Showing ${MAX_FILTER_RESULTS} of ${totalMatches.toLocaleString()} matches — type more to narrow</div>`);
    }
    for (let i = 0; i < visible.length; i++) {
      const f = visible[i];
      const t = FT.get(f.kind);
      const isActive = state.activeTab === f.path;
      const slash = f.path.lastIndexOf('/');
      const dirHint = slash > 0 ? f.path.slice(0, slash) : '';
      const rightLabel = rowMetaHint(f, dirHint || FT.formatBytes(f.size));
      parts.push(`<div class="tree-row ${isActive ? 'active' : ''}" data-file="${esc(f.path)}" title="${esc(f.path)}"
        style="padding-left:10px;--active-color:${t.color};--active-bg:${t.bg}">
        ${FT.badgeHTML(f.kind)}
        <span class="tree-file-name" style="color:${t.text}">${esc(f.name)}</span>
        <button class="tree-copy-btn" data-copy-path="${esc(f.path)}" title="Copy relative path (Alt+Click for absolute)">⧉</button>
        <span class="tree-file-size" style="max-width:110px;overflow:hidden;text-overflow:ellipsis">${esc(rightLabel)}</span>
      </div>`);
    }
    el['file-tree'].innerHTML = parts.join('');
  }

  function renderTreeChildren(nodes, depth, out, budget) {
    const ordered = (state.sortBy === 'name' && !state.sortDesc) ? nodes : [...nodes].sort(compareEntries);
    for (let i = 0; i < ordered.length; i++) {
      if (budget.rendered >= MAX_TREE_ROWS) {
        budget.truncated = true;
        return;
      }
      const node = ordered[i];
      const padLeft = 10 + depth * 14;
      const hiddenCls = node.isHidden ? 'is-hidden-entry' : '';
      budget.rendered++;
      if (node.isDir) {
        const isOpen = state.expandedDirs.has(node.path);
        const fColor = FT.folderColor(node.name);
        const dirRight = (state.sortBy === 'mtime' || state.sortBy === 'ctime')
          ? rowMetaHint(node, String(node.fileCount || 0))
          : String(node.fileCount || 0);
        out.push(`<div class="tree-row ${hiddenCls}" data-dir="${esc(node.path)}" style="padding-left:${padLeft}px">
          <span class="tree-caret ${isOpen ? 'open' : ''}">▶</span>
          <svg class="folder-icon" viewBox="0 0 24 24" fill="${fColor}" opacity="${isOpen ? '0.95' : '0.78'}">
            <path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/>
          </svg>
          <span class="tree-dir-name">${esc(node.name)}</span>
          <button class="tree-copy-btn" data-copy-path="${esc(node.path)}" title="Copy folder path (Alt+Click for absolute)">⧉</button>
          <span class="tree-dir-count">${esc(dirRight)}</span>
        </div>`);
        if (isOpen && node.children) {
          renderTreeChildren(node.children, depth + 1, out, budget);
        }
      } else {
        const t = FT.get(node.kind);
        const isActive = state.activeTab === node.path;
        const fileRight = rowMetaHint(node, FT.formatBytes(node.size));
        out.push(`<div class="tree-row ${isActive ? 'active' : ''} ${hiddenCls}" data-file="${esc(node.path)}"
          style="padding-left:${padLeft + 14}px;--active-color:${t.color};--active-bg:${t.bg}">
          ${FT.badgeHTML(node.kind)}
          <span class="tree-file-name" style="color:${t.text}">${esc(node.name)}</span>
          <button class="tree-copy-btn" data-copy-path="${esc(node.path)}" title="Copy relative path (Alt+Click for absolute)">⧉</button>
          <span class="tree-file-size">${esc(fileRight)}</span>
        </div>`);
      }
    }
  }

  function collectAllDirPaths(node, set) {
    if (!node || !node.isDir) return;
    set.add(node.path);
    (node.children || []).forEach((c) => collectAllDirPaths(c, set));
  }

  async function openFile(relPath, targetLine = null) {
    if (!state.tabs.includes(relPath)) state.tabs.push(relPath);
    state.activeTab = relPath;
    renderTabs();
    renderTree();

    if (!state.fileCache.has(relPath)) {
      el['viewport'].innerHTML = '<div class="outline-empty" style="padding-top:60px">Loading file...</div>';
      const res = await fetch(`/api/file?path=${encodeURIComponent(relPath)}`);
      const payload = await res.json();
      if (!res.ok) {
        el['viewport'].innerHTML = `<div class="outline-empty">${esc(payload.error || 'Failed to open file')}</div>`;
        return;
      }
      state.fileCache.set(relPath, payload);
    }
    renderActiveView(targetLine);
  }

  function activateTab(tabId) {
    state.activeTab = tabId;
    renderTabs();
    renderTree();
    renderActiveView();
  }

  function closeTab(tabId, e) {
    e.stopPropagation();
    const idx = state.tabs.indexOf(tabId);
    if (idx >= 0) state.tabs.splice(idx, 1);
    if (state.activeTab === tabId) {
      state.activeTab = state.tabs[idx] || state.tabs[idx - 1] || '__overview__';
    }
    renderTabs();
    renderTree();
    renderActiveView();
  }

  function renderTabs() {
    const overviewActive = state.activeTab === '__overview__';
    let html = `<div class="tab-item ${overviewActive ? 'active' : ''}" data-tab="__overview__" style="--tab-color:#34D399">
      <span style="color:#34D399">◆</span><span>Overview</span>
    </div>`;

    for (const path of state.tabs) {
      const fileMeta = state.fileCache.get(path) || (state.scan && state.scan.files.find((f) => f.path === path));
      const kind = fileMeta ? fileMeta.kind : 'text';
      const name = path.split('/').pop();
      const t = FT.get(kind);
      const isActive = state.activeTab === path;
      html += `<div class="tab-item ${isActive ? 'active' : ''}" data-tab="${esc(path)}" style="--tab-color:${t.color}" title="${esc(path)}">
        ${FT.badgeHTML(kind)}
        <span style="color:${isActive ? t.text : ''}">${esc(name)}</span>
        <button class="tab-close" data-close="${esc(path)}">×</button>
      </div>`;
    }
    el['tabs-bar'].innerHTML = html;
    el['tabs-bar'].querySelectorAll('[data-tab]').forEach((tab) => {
      tab.addEventListener('click', () => activateTab(tab.dataset.tab));
    });
    el['tabs-bar'].querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', (e) => closeTab(btn.dataset.close, e));
    });
  }

  function renderActiveView(targetLine = null) {
    if (state.activeTab === '__overview__') {
      el['file-toolbar'].classList.add('hidden');
      renderOverview();
      renderOutline([]);
      updateStatus('OVERVIEW', state.scan ? state.scan.rootPath : '', '#34D399');
      return;
    }
    const file = state.fileCache.get(state.activeTab);
    if (!file) return;
    renderFileToolbar(file);
    renderFileViewport(file, targetLine);
    renderOutline(OL.extract(file.content || '', file.language));
    const t = FT.get(file.kind);
    updateStatus(t.label.toUpperCase(), file.path, t.color);
  }

  const THEME_META = {
    obsidian: { icon: '☾', label: 'Obsidian' },
    daylight: { icon: '☀', label: 'Daylight' },
    midnight: { icon: '✦', label: 'Midnight' }
  };

  function initTheme() {
    applyTheme(localStorage.getItem('droidlens.theme') || 'obsidian');
  }

  function applyTheme(themeId) {
    const id = THEME_META[themeId] ? themeId : 'obsidian';
    document.documentElement.dataset.theme = id;
    localStorage.setItem('droidlens.theme', id);
    el['theme-icon'].textContent = THEME_META[id].icon;
    el['theme-label'].textContent = THEME_META[id].label;
    el['theme-dropdown'].querySelectorAll('[data-theme-pick]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.themePick === id);
    });
  }

  function updateStatus(label, pathText, color) {
    el['status-file-badge'].textContent = label;
    el['status-file-badge'].style.color = color;
    el['status-file-badge'].style.background = 'var(--bg-surface)';
    el['status-path'].textContent = pathText;
  }

  async function openExternal(relPath, reveal = false) {
    const res = await fetch('/api/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: relPath, reveal })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || 'Failed to open with external app');
    }
  }

  function buildAbsPath(relPath) {
    const root = (state.scan && state.scan.rootPath) ? state.scan.rootPath.replace(/\/+$/, '') : '';
    if (!root) return relPath;
    return relPath ? `${root}/${relPath}` : root;
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }

  function flashButtonLabel(btn, doneText) {
    const orig = btn.textContent;
    btn.textContent = doneText;
    btn.classList.add('active');
    setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove('active');
    }, 1200);
  }

  function renderFileToolbar(file) {
    const t = FT.get(file.kind);
    const isMd = file.kind === 'markdown';
    const hasVector = file.kind === 'xml' && (file.content || '').includes('<vector');
    const mode = state.viewModes.get(file.path) || (isMd ? 'preview' : 'code');

    const parts = file.path.split('/');
    const crumb = parts.map((p, i) => i === parts.length - 1 ? `<strong style="color:${t.text}">${esc(p)}</strong>` : esc(p)).join(' / ');

    let modeToggle = '';
    if (isMd || hasVector) {
      const previewLabel = isMd ? 'Preview' : 'Vector SVG';
      modeToggle = `<div class="view-mode-group">
        <button class="view-mode-btn ${mode === 'preview' ? 'active' : ''}" data-vmode="preview">${previewLabel}</button>
        <button class="view-mode-btn ${mode === 'code' ? 'active' : ''}" data-vmode="code">Source</button>
      </div>`;
    }

    el['file-toolbar'].classList.remove('hidden');
    el['file-toolbar'].style.setProperty('--bar-tint', t.bg);
    el['file-toolbar'].innerHTML = `
      <div class="breadcrumb-path" id="breadcrumb-copy" style="cursor:pointer" title="Click to copy relative path">${FT.badgeHTML(file.kind)} <span>${crumb}</span></div>
      <div class="file-toolbar-actions">
        ${modeToggle}
        <span class="file-meta-pill">${file.lines ? `${file.lines} lines · ` : ''}${FT.formatBytes(file.size)}</span>
        <button id="btn-open-external" class="toggle-chip" title="Open file with OS default application">↗ Open</button>
        <button id="btn-copy-rel-path" class="toggle-chip" title="Copy relative file path">Copy Path</button>
        <button id="btn-copy-abs-path" class="toggle-chip" title="Copy full absolute file path">Copy Abs</button>
        <button id="btn-wrap-lines" class="toggle-chip ${state.wrapLines ? 'active' : ''}">Wrap</button>
        <button id="btn-copy-code" class="toggle-chip">Copy Code</button>
      </div>
    `;

    el['file-toolbar'].querySelectorAll('[data-vmode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewModes.set(file.path, btn.dataset.vmode);
        renderActiveView();
      });
    });
    const openExtBtn = document.getElementById('btn-open-external');
    if (openExtBtn) {
      openExtBtn.addEventListener('click', () => openExternal(file.path, false));
    }
    const relBtn = document.getElementById('btn-copy-rel-path');
    if (relBtn) {
      relBtn.addEventListener('click', async () => {
        await copyToClipboard(file.path);
        flashButtonLabel(relBtn, 'Copied!');
      });
    }
    const crumbEl = document.getElementById('breadcrumb-copy');
    if (crumbEl && relBtn) {
      crumbEl.addEventListener('click', async () => {
        await copyToClipboard(file.path);
        flashButtonLabel(relBtn, 'Copied!');
      });
    }
    const absBtn = document.getElementById('btn-copy-abs-path');
    if (absBtn) {
      absBtn.addEventListener('click', async () => {
        await copyToClipboard(buildAbsPath(file.path));
        flashButtonLabel(absBtn, 'Copied!');
      });
    }
    const wrapBtn = document.getElementById('btn-wrap-lines');
    if (wrapBtn) {
      wrapBtn.addEventListener('click', () => {
        state.wrapLines = !state.wrapLines;
        renderActiveView();
      });
    }
    const copyBtn = document.getElementById('btn-copy-code');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        if (!file.content) return;
        await copyToClipboard(file.content);
        flashButtonLabel(copyBtn, 'Copied!');
      });
    }
  }

  function renderFileViewport(file, targetLine) {
    if (file.isImage) {
      const rawUrl = `/api/raw?path=${encodeURIComponent(file.path)}`;
      el['viewport'].innerHTML = `<div class="media-preview-wrap">
        <div class="checkerboard"><img src="${rawUrl}" alt="${esc(file.name)}" /></div>
        <div class="file-meta-pill">${esc(file.path)} · ${FT.formatBytes(file.size)}</div>
      </div>`;
      return;
    }
    if (file.isBinary) {
      el['viewport'].innerHTML = `<div class="media-preview-wrap">
        <div class="stopped-badge">BINARY FILE</div>
        <div style="color:var(--text-secondary)">${esc(file.name)} (${FT.formatBytes(file.size)}) cannot be displayed as text.</div>
      </div>`;
      return;
    }

    const mode = state.viewModes.get(file.path) || (file.kind === 'markdown' ? 'preview' : 'code');
    if (file.kind === 'markdown' && mode === 'preview') {
      el['viewport'].innerHTML = `<article class="md-preview">${MD.renderMarkdown(file.content || '')}</article>`;
      return;
    }
    if (file.kind === 'xml' && mode === 'preview') {
      const svg = MD.vectorXmlToSvg(file.content || '');
      if (svg) {
        el['viewport'].innerHTML = `<div class="media-preview-wrap">
          <div class="checkerboard">${svg}</div>
          <div class="file-meta-pill">Android Vector Drawable Live Preview · ${esc(file.name)}</div>
        </div>`;
        return;
      }
    }

    const highlighted = HL.highlightCode(file.content || '', file.language);
    const rows = highlighted.map((html, idx) =>
      `<div class="code-line" id="L${idx + 1}" data-line="${idx + 1}"><span class="line-num">${idx + 1}</span><span class="line-code">${html || ' '}</span></div>`
    ).join('');
    el['viewport'].innerHTML = `<div class="code-container ${state.wrapLines ? 'wrap-lines' : ''}">${rows}</div>`;

    if (targetLine) scrollToLine(targetLine);
  }

  function scrollToLine(lineNo) {
    const lineEl = document.getElementById(`L${lineNo}`) || document.getElementById(`md-line-${lineNo}`);
    if (!lineEl) return;
    lineEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    lineEl.classList.add('flash-line');
    setTimeout(() => lineEl.classList.remove('flash-line'), 1800);
  }

  function renderOutline(symbols) {
    el['outline-count'].textContent = symbols.length;
    if (!symbols.length) {
      el['outline-list'].innerHTML = '<div class="outline-empty">No symbols extracted for this view.</div>';
      return;
    }
    el['outline-list'].innerHTML = symbols.map((s) => `
      <div class="outline-item" data-jump="${s.line}">
        <span class="sym-badge" style="color:${s.color};background:${s.color}22">${esc(s.kind)}</span>
        <span class="sym-name" title="${esc(s.name)}">${esc(s.name)}</span>
        <span class="sym-line">:${s.line}</span>
      </div>
    `).join('');
    el['outline-list'].querySelectorAll('[data-jump]').forEach((item) => {
      item.addEventListener('click', () => scrollToLine(Number(item.dataset.jump)));
    });
  }

  function renderOverview() {
    const ov = state.overview;
    if (!ov) return;
    const totalFiles = Math.max(ov.totalFiles, 1);

    const spectrumSegs = ov.kindStats.map((st) => {
      const t = FT.get(st.kind);
      const pct = ((st.fileCount / totalFiles) * 100).toFixed(2);
      return `<div class="spectrum-seg" data-filter-kind="${st.kind}" title="${t.label}: ${st.fileCount} files (${pct}%)"
        style="width:${pct}%;background:${t.color}"></div>`;
    }).join('');

    const legendItems = ov.kindStats.map((st) => {
      const t = FT.get(st.kind);
      return `<button class="legend-pill" data-filter-kind="${st.kind}" style="--pill-color:${t.color}">
        ${FT.badgeHTML(st.kind)}
        <span style="color:${t.text};font-weight:700">${t.label}</span>
        <span style="color:var(--text-muted)">${st.fileCount}</span>
      </button>`;
    }).join('');

    const keyFilesHtml = ov.keyFiles.map((kf) => {
      const t = FT.get(kf.kind);
      return `<button class="key-file-btn" data-open-file="${esc(kf.path)}" style="--kf-color:${t.color}">
        ${FT.badgeHTML(kf.kind)}
        <div><span class="key-file-label">${esc(kf.label)}</span><span class="key-file-path">${esc(kf.path)}</span></div>
      </button>`;
    }).join('');

    const largestHtml = ov.largestFiles.map((f) => {
      const t = FT.get(f.kind);
      return `<div class="outline-item" data-open-file="${esc(f.path)}">
        ${FT.badgeHTML(f.kind)}
        <span class="sym-name" style="color:${t.text}">${esc(f.path)}</span>
        <span class="sym-line">${FT.formatBytes(f.size)}</span>
      </div>`;
    }).join('');

    el['viewport'].innerHTML = `<div class="overview-page">
      <section class="overview-hero">
        <div>
          <div class="hero-eyebrow">${ov.isAndroid ? '● ANDROID GRADLE PROJECT' : '● CODE WORKSPACE'}</div>
          <h1 class="hero-title">${esc(ov.projectName)}</h1>
          <div class="hero-sub">${esc(ov.applicationId || ov.namespace || ov.rootPath)}</div>
        </div>
        <div class="sdk-strip">
          ${ov.compileSdk ? `<div class="sdk-box"><div class="sdk-box-label">Compile SDK</div><div class="sdk-box-val">${esc(ov.compileSdk)}</div></div>` : ''}
          ${ov.targetSdk ? `<div class="sdk-box"><div class="sdk-box-label">Target SDK</div><div class="sdk-box-val">${esc(ov.targetSdk)}</div></div>` : ''}
          ${ov.minSdk ? `<div class="sdk-box"><div class="sdk-box-label">Min SDK</div><div class="sdk-box-val">${esc(ov.minSdk)}</div></div>` : ''}
          <div class="sdk-box"><div class="sdk-box-label">Files</div><div class="sdk-box-val" style="color:#34D399">${ov.totalFiles}</div></div>
          <div class="sdk-box"><div class="sdk-box-label">Scan Time</div><div class="sdk-box-val" style="color:#C084FC">${ov.scanMs.toFixed(1)}<span style="font-size:12px">ms</span></div></div>
        </div>
      </section>

      <section class="spectrum-card">
        <div class="section-heading">
          <span>File Color Spectrum</span>
          <span style="font-family:var(--font-mono);color:var(--text-muted)">Click any type to filter Explorer</span>
        </div>
        <div class="spectrum-bar">${spectrumSegs}</div>
        <div class="spectrum-legend">${legendItems}</div>
      </section>

      ${keyFilesHtml ? `<section class="spectrum-card">
        <div class="section-heading"><span>Quick-Jump Android Entry Points</span></div>
        <div class="key-files-grid">${keyFilesHtml}</div>
      </section>` : ''}

      <div class="overview-grid">
        <section class="info-card">
          <div class="section-heading"><span>Modules & Manifest Permissions</span></div>
          ${ov.modules.length ? `<div class="tag-cloud">${ov.modules.map((m) => `<span class="meta-tag mod">${esc(m)}</span>`).join('')}</div>` : ''}
          ${ov.permissions.length ? `<div class="tag-cloud">${ov.permissions.map((p) => `<span class="meta-tag perm">${esc(p)}</span>`).join('')}</div>` : '<div class="outline-empty">No permissions declared.</div>'}
        </section>

        <section class="info-card">
          <div class="section-heading"><span>Key Dependencies (${ov.dependencies.length})</span></div>
          <div class="tag-cloud">
            ${ov.dependencies.length ? ov.dependencies.slice(0, 14).map((d) => `<span class="meta-tag">${esc(d)}</span>`).join('') : '<div class="outline-empty">No Gradle dependencies detected.</div>'}
          </div>
        </section>

        <section class="info-card">
          <div class="section-heading"><span>Largest Source Files</span></div>
          <div>${largestHtml}</div>
        </section>
      </div>
    </div>`;

    el['viewport'].querySelectorAll('[data-open-file]').forEach((btn) => {
      btn.addEventListener('click', () => openFile(btn.dataset.openFile));
    });
    el['viewport'].querySelectorAll('[data-filter-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.kindFilter = btn.dataset.filterKind;
        setSidebarMode('files');
        renderKindFilterStrip();
        renderTree();
      });
    });
  }

  function setSidebarMode(mode) {
    const isFiles = mode === 'files';
    el['mode-files'].classList.toggle('active', isFiles);
    el['mode-search'].classList.toggle('active', !isFiles);
    el['panel-explorer'].classList.toggle('hidden', !isFiles);
    el['panel-search'].classList.toggle('hidden', isFiles);
  }

  async function runSearch() {
    const q = el['input-search-query'].value.trim();
    if (!q) return;
    const params = new URLSearchParams({
      q,
      case: state.searchCase ? '1' : '0',
      regex: state.searchRegex ? '1' : '0',
      kind: el['opt-search-kind'].value,
      hidden: state.showHidden ? '1' : '0',
      build: state.showBuild ? '1' : '0'
    });
    el['search-meta'].textContent = 'Searching with Go goroutines...';
    const res = await fetch(`/api/search?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) {
      el['search-meta'].textContent = data.error || 'Search error';
      return;
    }
    el['search-meta'].textContent = `${data.matches.length}${data.truncated ? '+' : ''} matches in ${data.filesScanned} files (${data.durationMs.toFixed(1)}ms)`;
    if (!data.matches.length) {
      el['search-results'].innerHTML = '<div class="outline-empty">No matches found.</div>';
      return;
    }
    el['search-results'].innerHTML = data.matches.map((m) => {
      const t = FT.get(m.kind);
      const before = esc(m.preview.slice(0, m.column));
      const hit = esc(m.preview.slice(m.column, m.column + m.length));
      const after = esc(m.preview.slice(m.column + m.length));
      return `<div class="search-item" data-spath="${esc(m.path)}" data-sline="${m.line}" style="--item-color:${t.color}">
        <div class="search-item-head">
          ${FT.badgeHTML(m.kind)}
          <span class="search-item-path" style="color:${t.text}">${esc(m.path)}</span>
          <span class="search-item-line">L${m.line}</span>
        </div>
        <div class="search-item-preview">${before}<span class="search-hl">${hit}</span>${after}</div>
      </div>`;
    }).join('');
    el['search-results'].querySelectorAll('.search-item').forEach((item) => {
      item.addEventListener('click', () => openFile(item.dataset.spath, Number(item.dataset.sline)));
    });
  }

  function openQuickOpen() {
    el['modal-quick-open'].classList.remove('hidden');
    el['input-quick-open'].value = '';
    state.qoSelected = 0;
    renderQuickOpenList();
    el['input-quick-open'].focus();
  }

  function closeQuickOpen() {
    el['modal-quick-open'].classList.add('hidden');
  }

  function renderQuickOpenList() {
    if (!state.scan) return;
    const term = el['input-quick-open'].value.trim().toLowerCase();
    const list = state.scan.files.filter((f) => !term || f.path.toLowerCase().includes(term)).slice(0, 40);
    state.qoItems = list;
    state.qoSelected = Math.min(state.qoSelected, Math.max(list.length - 1, 0));
    el['quick-open-list'].innerHTML = list.map((f, idx) => {
      const t = FT.get(f.kind);
      return `<div class="qo-item ${idx === state.qoSelected ? 'selected' : ''}" data-qo-idx="${idx}">
        ${FT.badgeHTML(f.kind)}
        <span class="qo-name" style="color:${t.text}">${esc(f.name)}</span>
        <span class="qo-path">${esc(f.path)}</span>
      </div>`;
    }).join('') || '<div class="outline-empty">No files match your query.</div>';
    el['quick-open-list'].querySelectorAll('.qo-item').forEach((item) => {
      item.addEventListener('click', () => {
        const picked = state.qoItems[Number(item.dataset.qoIdx)];
        if (picked) {
          closeQuickOpen();
          openFile(picked.path);
        }
      });
    });
  }

  function handleQuickOpenKey(e) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.qoSelected = Math.min(state.qoSelected + 1, state.qoItems.length - 1);
      renderQuickOpenList();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.qoSelected = Math.max(state.qoSelected - 1, 0);
      renderQuickOpenList();
    } else if (e.key === 'Enter' && state.qoItems[state.qoSelected]) {
      e.preventDefault();
      const picked = state.qoItems[state.qoSelected];
      closeQuickOpen();
      openFile(picked.path);
    }
  }

  async function executeStopServer() {
    clearInterval(state.statsTimer);
    el['modal-stop'].classList.add('hidden');
    let statsMsg = '';
    try {
      const res = await fetch('/api/shutdown', { method: 'POST' }).then((r) => r.json());
      statsMsg = `Uptime: ${res.uptimeSec}s · Requests served: ${res.requestCount}`;
    } catch (_) {
      statsMsg = 'Shutdown signal delivered.';
    }
    el['stopped-stats'].textContent = statsMsg;
    el['stopped-overlay'].classList.remove('hidden');
  }

  function initSidebarResize() {
    let dragging = false;
    el['sidebar-resizer'].addEventListener('mousedown', () => {
      dragging = true;
      el['sidebar-resizer'].classList.add('dragging');
      document.body.style.cursor = 'col-resize';
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      const w = Math.max(220, Math.min(540, e.clientX));
      el['sidebar'].style.width = `${w}px`;
    });
    document.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      el['sidebar-resizer'].classList.remove('dragging');
      document.body.style.cursor = '';
    });
  }
})();
