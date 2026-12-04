window.DroidMarkdown = (() => {
  const esc = window.DroidFileTypes.escapeHTML;

  function renderMarkdown(mdText) {
    const lines = mdText.replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      if (line.trim().startsWith('```')) {
        const lang = line.trim().slice(3).trim().toLowerCase() || 'text';
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        const hl = window.DroidHighlighter.highlightCode(codeLines.join('\n'), mapFenceLang(lang)).join('\n');
        out.push(`<pre><code>${hl}</code></pre>`);
        i++;
        continue;
      }

      if (/^#{1,6}\s/.test(line)) {
        const level = line.match(/^#+/)[0].length;
        const headingText = formatInline(line.slice(level).trim());
        out.push(`<h${level} id="md-line-${i + 1}">${headingText}</h${level}>`);
        i++;
        continue;
      }

      if (/^\|.+\|$/.test(line.trim()) && i + 1 < lines.length && /^\|[\s:-]+\|$/.test(lines[i + 1].trim())) {
        const tableLines = [];
        while (i < lines.length && /^\|.+\|$/.test(lines[i].trim())) {
          tableLines.push(lines[i]);
          i++;
        }
        out.push(renderTable(tableLines));
        continue;
      }

      if (/^>\s?/.test(line)) {
        const quoteLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          quoteLines.push(formatInline(lines[i].replace(/^>\s?/, '')));
          i++;
        }
        out.push(`<blockquote>${quoteLines.join('<br/>')}</blockquote>`);
        continue;
      }

      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(`<li>${formatInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${formatInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      if (/^(-{3,}|\*{3,})$/.test(line.trim())) {
        out.push('<hr/>');
        i++;
        continue;
      }

      if (line.trim() === '') {
        i++;
        continue;
      }

      out.push(`<p>${formatInline(line)}</p>`);
      i++;
    }
    return out.join('\n');
  }

  function renderTable(lines) {
    const parseRow = (row) => row.trim().slice(1, -1).split('|').map((c) => formatInline(c.trim()));
    const headers = parseRow(lines[0]).map((h) => `<th>${h}</th>`).join('');
    const bodyRows = lines.slice(2).map((r) => `<tr>${parseRow(r).map((c) => `<td>${c}</td>`).join('')}</tr>`).join('');
    return `<table><thead><tr>${headers}</tr></thead><tbody>${bodyRows}</tbody></table>`;
  }

  function formatInline(text) {
    let s = esc(text);
    s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img alt="$1" src="$2" />');
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return s;
  }

  function mapFenceLang(lang) {
    if (lang === 'kt' || lang === 'kotlin') return 'kotlin';
    if (lang === 'java') return 'java';
    if (lang === 'groovy' || lang === 'gradle' || lang === 'kts') return 'gradle';
    if (lang === 'xml' || lang === 'html') return 'xml';
    if (lang === 'json') return 'json';
    if (lang === 'bash' || lang === 'sh' || lang === 'zsh') return 'shell';
    return 'text';
  }

  function vectorXmlToSvg(xmlText) {
    if (!xmlText.includes('<vector')) return null;
    const vwMatch = xmlText.match(/android:viewportWidth\s*=\s*"([^"]+)"/);
    const vhMatch = xmlText.match(/android:viewportHeight\s*=\s*"([^"]+)"/);
    const vw = vwMatch ? vwMatch[1] : '24';
    const vh = vhMatch ? vhMatch[1] : '24';
    const paths = [];
    const pathRe = /<path([\s\S]*?)\/>/g;
    let match;
    while ((match = pathRe.exec(xmlText)) !== null) {
      const attrs = match[1];
      const d = (attrs.match(/android:pathData\s*=\s*"([^"]+)"/) || [])[1];
      if (!d) continue;
      let fill = (attrs.match(/android:fillColor\s*=\s*"([^"]+)"/) || [])[1] || '#38BDF8';
      if (fill.startsWith('@') || fill.startsWith('?')) fill = '#38BDF8';
      if (/^#[0-9a-fA-F]{8}$/.test(fill)) fill = `#${fill.slice(3)}${fill.slice(1, 3)}`;
      const stroke = (attrs.match(/android:strokeColor\s*=\s*"([^"]+)"/) || [])[1];
      const strokeWidth = (attrs.match(/android:strokeWidth\s*=\s*"([^"]+)"/) || [])[1] || '0';
      paths.push(`<path d="${esc(d)}" fill="${esc(fill)}"${stroke ? ` stroke="${esc(stroke)}" stroke-width="${esc(strokeWidth)}"` : ''} />`);
    }
    if (paths.length === 0) return null;
    return `<svg viewBox="0 0 ${esc(vw)} ${esc(vh)}" width="240" height="240" xmlns="http://www.w3.org/2000/svg">${paths.join('')}</svg>`;
  }

  return { renderMarkdown, vectorXmlToSvg };
})();
