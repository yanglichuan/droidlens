window.DroidOutline = (() => {
  function extract(content, language) {
    if (!content) return [];
    const lines = content.split('\n');
    const symbols = [];

    if (language === 'kotlin') extractKotlin(lines, symbols);
    else if (language === 'java') extractJava(lines, symbols);
    else if (language === 'gradle') extractGradle(lines, symbols);
    else if (language === 'xml') extractXml(lines, symbols);
    else if (language === 'markdown') extractMarkdown(lines, symbols);
    else if (language === 'toml') extractToml(lines, symbols);

    return symbols;
  }

  function extractKotlin(lines, out) {
    let prevComposable = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('@Composable')) {
        prevComposable = true;
        continue;
      }
      const cls = line.match(/^(?:(?:public|private|internal|protected|open|abstract|sealed|data|enum|inner|value)\s+)*(class|interface|object)\s+([A-Za-z0-9_]+)/);
      if (cls) {
        out.push({ kind: cls[1][0].toUpperCase(), color: '#38BDF8', name: cls[2], line: i + 1 });
        prevComposable = false;
        continue;
      }
      const fn = line.match(/^(?:(?:public|private|internal|protected|override|suspend|inline|operator)\s+)*fun\s+(?:<[^>]+>\s+)?(?:[A-Za-z0-9_?.]+\.)?([A-Za-z0-9_]+)\s*\(/);
      if (fn) {
        out.push({
          kind: prevComposable ? '@C' : 'fn',
          color: prevComposable ? '#FACC15' : '#C084FC',
          name: fn[1],
          line: i + 1
        });
        prevComposable = false;
        continue;
      }
      if (line !== '' && !line.startsWith('@')) prevComposable = false;
    }
  }

  function extractJava(lines, out) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const cls = line.match(/^(?:(?:public|private|protected|abstract|final|static)\s+)*(class|interface|enum|record)\s+([A-Za-z0-9_]+)/);
      if (cls) {
        out.push({ kind: cls[1][0].toUpperCase(), color: '#FB923C', name: cls[2], line: i + 1 });
        continue;
      }
      const method = line.match(/^(?:public|private|protected)\s+(?:static\s+)?(?:final\s+)?[\w<>[\],\s]+\s+([a-zA-Z0-9_]+)\s*\([^;]*\)\s*(?:throws\s+[\w,\s]+)?\{/);
      if (method) {
        out.push({ kind: 'm', color: '#FACC15', name: method[1], line: i + 1 });
      }
    }
  }

  function extractGradle(lines, out) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(\s*)([a-zA-Z0-9_]+)\s*\{/);
      if (m && m[1].length <= 4) {
        out.push({ kind: '{}', color: '#34D399', name: m[2], line: i + 1 });
      }
    }
  }

  function extractXml(lines, out) {
    for (let i = 0; i < lines.length; i++) {
      const idMatch = lines[i].match(/android:id\s*=\s*"@\+?id\/([^"]+)"/);
      if (idMatch) {
        out.push({ kind: 'id', color: '#22D3EE', name: idMatch[1], line: i + 1 });
        continue;
      }
      const nameMatch = lines[i].match(/<(?:string|color|style|activity|service|receiver)\s+[^>]*name\s*=\s*"([^"]+)"/);
      if (nameMatch) {
        out.push({ kind: '<>', color: '#FB7185', name: nameMatch[1], line: i + 1 });
      }
    }
  }

  function extractMarkdown(lines, out) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^(#{1,4})\s+(.+)/);
      if (m) {
        out.push({ kind: `H${m[1].length}`, color: '#F472B6', name: m[2].trim(), line: i + 1 });
      }
    }
  }

  function extractToml(lines, out) {
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].trim().match(/^\[([^\]]+)\]$/);
      if (m) {
        out.push({ kind: '[]', color: '#A3E635', name: m[1], line: i + 1 });
      }
    }
  }

  return { extract };
})();
