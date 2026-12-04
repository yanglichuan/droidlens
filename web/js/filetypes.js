window.DroidFileTypes = (() => {
  const makeType = (kind, label, badge) => ({
    label,
    badge,
    color: `var(--ft-${kind}-color)`,
    text: `var(--ft-${kind}-text)`,
    bg: `var(--ft-${kind}-bg)`,
    border: `var(--ft-${kind}-border)`,
    glow: `var(--ft-${kind}-border)`
  });

  const TYPES = {
    kotlin:     makeType('kotlin',     'Kotlin',     'KT'),
    java:       makeType('java',       'Java',       'JV'),
    gradle:     makeType('gradle',     'Gradle',     'GR'),
    manifest:   makeType('manifest',   'Manifest',   'MF'),
    xml:        makeType('xml',        'XML',        'XM'),
    markdown:   makeType('markdown',   'Markdown',   'MD'),
    json:       makeType('json',       'JSON',       'JS'),
    toml:       makeType('toml',       'TOML',       'TM'),
    properties: makeType('properties', 'Properties', 'PR'),
    proguard:   makeType('proguard',   'ProGuard',   'PG'),
    cpp:        makeType('cpp',        'C/C++',      'C+'),
    shell:      makeType('shell',      'Shell',      'SH'),
    yaml:       makeType('yaml',       'YAML',       'YM'),
    image:      makeType('image',      'Image',      'IM'),
    web:        makeType('web',        'Web',        'WB'),
    text:       makeType('text',       'Text',       'TX'),
    binary:     makeType('binary',     'Binary',     'BN')
  };

  const FOLDER_COLORS = {
    app: '#34D399',
    src: '#38BDF8',
    main: '#38BDF8',
    kotlin: '#C084FC',
    java: '#FB923C',
    res: '#22D3EE',
    drawable: '#FB7185',
    layout: '#22D3EE',
    values: '#FACC15',
    gradle: '#34D399',
    docs: '#F472B6',
    test: '#A3E635',
    androidTest: '#A3E635'
  };

  function get(kind) {
    return TYPES[kind] || TYPES.text;
  }

  function folderColor(dirName) {
    const first = dirName.split('/')[0];
    return FOLDER_COLORS[first] || '#64748B';
  }

  function badgeHTML(kind) {
    const t = get(kind);
    return `<span class="file-badge" style="color:${t.color};background:${t.bg};border-color:${t.border}">${t.badge}</span>`;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return { TYPES, get, folderColor, badgeHTML, formatBytes, escapeHTML };
})();
