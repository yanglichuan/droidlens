window.DroidFileTypes = (() => {
  const TYPES = {
    kotlin:     { label: 'Kotlin',     badge: 'KT', color: '#C084FC', text: '#E9D5FF', bg: 'rgba(192,132,252,0.16)', border: 'rgba(192,132,252,0.55)', glow: 'rgba(192,132,252,0.45)' },
    java:       { label: 'Java',       badge: 'JV', color: '#FB923C', text: '#FED7AA', bg: 'rgba(251,146,60,0.16)',  border: 'rgba(251,146,60,0.55)',  glow: 'rgba(251,146,60,0.45)' },
    gradle:     { label: 'Gradle',     badge: 'GR', color: '#34D399', text: '#A7F3D0', bg: 'rgba(52,211,153,0.16)',  border: 'rgba(52,211,153,0.55)',  glow: 'rgba(52,211,153,0.45)' },
    manifest:   { label: 'Manifest',   badge: 'MF', color: '#FF4D6D', text: '#FFC2CD', bg: 'rgba(255,77,109,0.20)',  border: 'rgba(255,77,109,0.65)',  glow: 'rgba(255,77,109,0.50)' },
    xml:        { label: 'XML',        badge: 'XM', color: '#22D3EE', text: '#CFFAFE', bg: 'rgba(34,211,238,0.16)',  border: 'rgba(34,211,238,0.55)',  glow: 'rgba(34,211,238,0.45)' },
    markdown:   { label: 'Markdown',   badge: 'MD', color: '#F472B6', text: '#FBCFE8', bg: 'rgba(244,114,182,0.16)', border: 'rgba(244,114,182,0.55)', glow: 'rgba(244,114,182,0.45)' },
    json:       { label: 'JSON',       badge: 'JS', color: '#FACC15', text: '#FEF08A', bg: 'rgba(250,204,21,0.16)',  border: 'rgba(250,204,21,0.55)',  glow: 'rgba(250,204,21,0.45)' },
    toml:       { label: 'TOML',       badge: 'TM', color: '#A3E635', text: '#D9F99D', bg: 'rgba(163,230,53,0.16)',  border: 'rgba(163,230,53,0.55)',  glow: 'rgba(163,230,53,0.45)' },
    properties: { label: 'Properties', badge: 'PR', color: '#38BDF8', text: '#BAE6FD', bg: 'rgba(56,189,248,0.16)',  border: 'rgba(56,189,248,0.55)',  glow: 'rgba(56,189,248,0.45)' },
    proguard:   { label: 'ProGuard',   badge: 'PG', color: '#F97316', text: '#FDBA74', bg: 'rgba(249,115,22,0.16)',  border: 'rgba(249,115,22,0.55)',  glow: 'rgba(249,115,22,0.45)' },
    cpp:        { label: 'C/C++',      badge: 'C+', color: '#818CF8', text: '#C7D2FE', bg: 'rgba(129,140,248,0.16)', border: 'rgba(129,140,248,0.55)', glow: 'rgba(129,140,248,0.45)' },
    shell:      { label: 'Shell',      badge: 'SH', color: '#2DD4BF', text: '#99F6E4', bg: 'rgba(45,212,191,0.16)',  border: 'rgba(45,212,191,0.55)',  glow: 'rgba(45,212,191,0.45)' },
    yaml:       { label: 'YAML',       badge: 'YM', color: '#E879F9', text: '#F5D0FE', bg: 'rgba(232,121,249,0.16)', border: 'rgba(232,121,249,0.55)', glow: 'rgba(232,121,249,0.45)' },
    image:      { label: 'Image',      badge: 'IM', color: '#FB7185', text: '#FECDD3', bg: 'rgba(251,113,133,0.16)', border: 'rgba(251,113,133,0.55)', glow: 'rgba(251,113,133,0.45)' },
    web:        { label: 'Web',        badge: 'WB', color: '#60A5FA', text: '#BFDBFE', bg: 'rgba(96,165,250,0.16)',  border: 'rgba(96,165,250,0.55)',  glow: 'rgba(96,165,250,0.45)' },
    text:       { label: 'Text',       badge: 'TX', color: '#94A3B8', text: '#CBD5E1', bg: 'rgba(148,163,184,0.14)', border: 'rgba(148,163,184,0.40)', glow: 'rgba(148,163,184,0.30)' },
    binary:     { label: 'Binary',     badge: 'BN', color: '#64748B', text: '#94A3B8', bg: 'rgba(100,116,139,0.14)', border: 'rgba(100,116,139,0.35)', glow: 'rgba(100,116,139,0.25)' }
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
