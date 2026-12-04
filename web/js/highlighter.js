window.DroidHighlighter = (() => {
  const esc = window.DroidFileTypes.escapeHTML;

  const KT_KEYWORDS = new Set([
    'package','import','class','interface','object','fun','val','var','data','sealed','enum','annotation',
    'open','abstract','override','private','protected','public','internal','companion','const','lateinit',
    'suspend','inline','noinline','crossinline','reified','tailrec','operator','infix','external','expect','actual',
    'if','else','when','for','while','do','try','catch','finally','throw','return','break','continue',
    'is','in','as','by','where','init','constructor','super','this','null','true','false','typealias','get','set','value'
  ]);

  const JAVA_KEYWORDS = new Set([
    'package','import','class','interface','enum','record','extends','implements','public','private','protected',
    'static','final','abstract','synchronized','volatile','transient','native','strictfp','void','boolean','byte',
    'char','short','int','long','float','double','if','else','switch','case','default','for','while','do','try',
    'catch','finally','throw','throws','return','break','continue','new','this','super','instanceof','null','true','false','var'
  ]);

  const GRADLE_DSL = new Set([
    'plugins','android','dependencies','buildTypes','defaultConfig','compileOptions','kotlinOptions','buildFeatures',
    'packaging','sourceSets','productFlavors','signingConfigs','repositories','pluginManagement','dependencyResolutionManagement',
    'implementation','api','ksp','kapt','compileOnly','runtimeOnly','testImplementation','androidTestImplementation',
    'debugImplementation','annotationProcessor','id','alias','libs','include','rootProject','project','platform'
  ]);

  const CPP_KEYWORDS = new Set([
    'include','define','ifdef','ifndef','endif','pragma','namespace','using','class','struct','enum','union',
    'public','private','protected','virtual','override','const','constexpr','static','extern','inline','template',
    'typename','auto','void','bool','char','int','long','short','float','double','unsigned','signed','size_t',
    'if','else','switch','case','default','for','while','do','return','break','continue','new','delete','nullptr','true','false'
  ]);

  function highlightCode(source, language) {
    const lines = source.split('\n');
    if (language === 'xml') return lines.map(highlightXmlLine);
    if (language === 'json') return lines.map(highlightJsonLine);
    if (language === 'toml' || language === 'properties' || language === 'yaml') {
      return lines.map((l) => highlightConfigLine(l, language));
    }
    if (language === 'markdown') return lines.map(highlightMarkdownLine);
    if (language === 'proguard' || language === 'shell') return lines.map(highlightShellLine);
    return highlightCLike(lines, language);
  }

  function highlightCLike(lines, language) {
    const kwSet = language === 'java' ? JAVA_KEYWORDS : language === 'cpp' ? CPP_KEYWORDS : KT_KEYWORDS;
    const isGradle = language === 'gradle';
    let inBlockComment = false;

    return lines.map((line) => {
      let out = '';
      let i = 0;
      const n = line.length;

      while (i < n) {
        if (inBlockComment) {
          const end = line.indexOf('*/', i);
          if (end === -1) {
            out += `<span class="tok-cmt">${esc(line.slice(i))}</span>`;
            return out;
          }
          out += `<span class="tok-cmt">${esc(line.slice(i, end + 2))}</span>`;
          i = end + 2;
          inBlockComment = false;
          continue;
        }
        if (line[i] === '/' && line[i + 1] === '/') {
          out += `<span class="tok-cmt">${esc(line.slice(i))}</span>`;
          return out;
        }
        if (line[i] === '/' && line[i + 1] === '*') {
          const end = line.indexOf('*/', i + 2);
          if (end === -1) {
            inBlockComment = true;
            out += `<span class="tok-cmt">${esc(line.slice(i))}</span>`;
            return out;
          }
          out += `<span class="tok-cmt">${esc(line.slice(i, end + 2))}</span>`;
          i = end + 2;
          continue;
        }
        if (line[i] === '"' || line[i] === "'") {
          const quote = line[i];
          let j = i + 1;
          while (j < n && (line[j] !== quote || line[j - 1] === '\\')) j++;
          if (j < n) j++;
          out += `<span class="tok-str">${esc(line.slice(i, j))}</span>`;
          i = j;
          continue;
        }
        if (line[i] === '@' && /[A-Za-z_]/.test(line[i + 1] || '')) {
          let j = i + 1;
          while (j < n && /[A-Za-z0-9_.:]/.test(line[j])) j++;
          out += `<span class="tok-ann">${esc(line.slice(i, j))}</span>`;
          i = j;
          continue;
        }
        if (/[0-9]/.test(line[i]) && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
          let j = i;
          while (j < n && /[0-9a-fA-FxXoObB._lLfFuU]/.test(line[j])) j++;
          out += `<span class="tok-num">${esc(line.slice(i, j))}</span>`;
          i = j;
          continue;
        }
        if (/[A-Za-z_]/.test(line[i])) {
          let j = i;
          while (j < n && /[A-Za-z0-9_]/.test(line[j])) j++;
          const word = line.slice(i, j);
          if (isGradle && GRADLE_DSL.has(word)) {
            out += `<span class="tok-dsl">${esc(word)}</span>`;
          } else if (kwSet.has(word)) {
            out += `<span class="tok-kw">${esc(word)}</span>`;
          } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) {
            out += `<span class="tok-type">${esc(word)}</span>`;
          } else if (line[j] === '(') {
            out += `<span class="tok-fn">${esc(word)}</span>`;
          } else {
            out += esc(word);
          }
          i = j;
          continue;
        }
        out += esc(line[i]);
        i++;
      }
      return out;
    });
  }

  function highlightXmlLine(line) {
    const trimmed = line.trim();
    if (trimmed.startsWith('<!--')) {
      return `<span class="tok-cmt">${esc(line)}</span>`;
    }
    let html = esc(line);
    html = html.replace(/(&lt;\/?)([\w.:-]+)/g, '$1<span class="tok-tag">$2</span>');
    html = html.replace(/\b([\w-]+):([\w-]+)=/g, '<span class="tok-ns">$1</span>:<span class="tok-attr">$2</span>=');
    html = html.replace(/\s([\w-]+)=/g, ' <span class="tok-attr">$1</span>=');
    html = html.replace(/&quot;([^&]*?)&quot;/g, (_, val) => {
      if (/^(@|\?)[a-zA-Z0-9_+/.-]+$/.test(val)) {
        return `<span class="tok-res">&quot;${val}&quot;</span>`;
      }
      return `<span class="tok-str">&quot;${injectHexSwatch(val)}&quot;</span>`;
    });
    html = injectHexSwatch(html);
    return html;
  }

  function injectHexSwatch(text) {
    return text.replace(/(#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8}))\b/g, (hex) => {
      const cssColor = hex.length === 9 ? `#${hex.slice(3)}${hex.slice(1, 3)}` : hex;
      return `<span class="color-swatch" style="background:${cssColor}"></span>${hex}`;
    });
  }

  function highlightJsonLine(line) {
    let html = esc(line);
    html = html.replace(/(&quot;[^&]*?&quot;)(\s*:)/g, '<span class="tok-tag">$1</span>$2');
    html = html.replace(/:\s*(&quot;[^&]*?&quot;)/g, ': <span class="tok-str">$1</span>');
    html = html.replace(/:\s*(-?\d+(?:\.\d+)?)/g, ': <span class="tok-num">$1</span>');
    html = html.replace(/:\s*(true|false|null)\b/g, ': <span class="tok-kw">$1</span>');
    return html;
  }

  function highlightConfigLine(line, lang) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#') || trimmed.startsWith(';')) {
      return `<span class="tok-cmt">${esc(line)}</span>`;
    }
    if (lang === 'toml' && /^\[.+\]$/.test(trimmed)) {
      return `<span class="tok-dsl">${esc(line)}</span>`;
    }
    let html = esc(line);
    html = html.replace(/^(\s*[\w.-]+)(\s*[=:])/, '<span class="tok-attr">$1</span>$2');
    html = html.replace(/&quot;([^&]*?)&quot;/g, '<span class="tok-str">&quot;$1&quot;</span>');
    return html;
  }

  function highlightMarkdownLine(line) {
    const html = esc(line);
    if (/^\s*#{1,6}\s/.test(line)) return `<span class="tok-kw">${html}</span>`;
    if (/^\s*```/.test(line)) return `<span class="tok-dsl">${html}</span>`;
    if (/^\s*&gt;/.test(html)) return `<span class="tok-cmt">${html}</span>`;
    return html.replace(/`([^`]+)`/g, '<span class="tok-ann">`$1`</span>');
  }

  function highlightShellLine(line) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) return `<span class="tok-cmt">${esc(line)}</span>`;
    let html = esc(line);
    html = html.replace(/^(\s*-[\w-]+)/, '<span class="tok-dsl">$1</span>');
    html = html.replace(/&quot;([^&]*?)&quot;/g, '<span class="tok-str">&quot;$1&quot;</span>');
    return html;
  }

  return { highlightCode };
})();
