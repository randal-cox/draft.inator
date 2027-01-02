// Markdown as HTML, for looking at a project's documents on your own computer. It knows what these documents use: headings,
// paragraphs, lists in lists, tables, code, quotes, links, pictures, bold, italics, and HTML as it is. The published page is made by
// GitHub, so that one counts. For your own documents only: HTML in them is not made safe.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ITEM = /^( *)([-*+]|\d+[.)])( +)(.*)$/, FENCE = /^ *(`{3,}|~{3,}) *([\w-]*)[^`]*$/, RULE = /^ {0,3}(?:(?:- *){3,}|(?:\* *){3,}|(?:_ *){3,})$/, HEAD = /^(#{1,6}) +(.*?)(?: +#+)?$/, DASHES = /^ *\|?(?: *:?-+:? *\|)+ *(?::?-+:?)? *$/;
const HTML = /^ {0,3}<(?:!--|\/?(?:address|article|aside|blockquote|br|center|details|dialog|div|dl|figure|footer|form|h[1-6]|header|hr|iframe|img|main|nav|ol|p|picture|pre|section|style|summary|table|ul|video)\b)/i;

/** The address of a heading, as GitHub makes it. */
export const slug = s => s.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');

/** Headings with the address GitHub gives each, for links to them. */
export function withIds(html, address = slug) {
  const seen = new Map();
  return html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (all, n, inner) => {
    const words = inner.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'), id = address(words), k = seen.get(id) || 0;
    seen.set(id, k + 1);
    return `<h${n} id="${esc(k ? `${id}-${k}` : id)}">${inner}</h${n}>`;
  });
}

/** Words in a line: code, links, pictures, bold, and italics. */
export function inline(text) {
  const kept = [], keep = html => `\x01${kept.push(html) - 1}\x02`;
  const words = text
    .replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (m, t, c) => keep(`<code>${esc(c.replace(/\n/g, ' ').replace(/^ (.*[^ ].*) $/, '$1'))}</code>`))
    .replace(/\\([!-/:-@[-`{-~])/g, (m, c) => keep(esc(c)))
    .replace(/<(https?:\/\/[^\s>]+)>/g, (m, u) => keep(`<a href="${esc(u)}">${esc(u)}</a>`))
    .replace(/<!--[\s\S]*?-->|<\/?[a-z][^<>]*>/gi, keep)
    .replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/!\[([^\]]*)\]\(([^()\s]+)\)/g, (m, alt, src) => keep(`<img src="${src.replace(/"/g, '&quot;')}" alt="${alt.replace(/"/g, '&quot;')}">`))
    .replace(/\[([^[\]]+)\]\(([^()\s]+)(?: "([^"]*)")?\)/g, (m, t, href, title) => `${keep(`<a href="${href.replace(/"/g, '&quot;')}"${title ? ` title="${title}"` : ''}>`)}${t}${keep('</a>')}`)
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\w*])\*(?=[^\s*])([^*]*[^\s*])\*(?!\w)/g, '$1<em>$2</em>').replace(/(^|[^\w_])_(?=[^\s_])([^_]*[^\s_])_(?!\w)/g, '$1<em>$2</em>')
    .replace(/ {2,}\n/g, '<br>\n');
  const back = s => s.replace(/\x01(\d+)\x02/g, (m, n) => back(kept[n]));
  return back(words);
}

// A row's cells: a | in code, or after a \, is part of the words.
const cells = row => row.trim().replace(/^\||(?<!\\)\|$/g, '').replace(/`[^`]*`/g, c => c.replace(/(?<!\\)\|/g, '\\|')).split(/(?<!\\)\|/).map(c => inline(c.trim().replace(/\\\|/g, '|')));

/** A whole document, or what is in a list's item (`tight`: its words without a paragraph round them). */
export function markdown(text, tight = false) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n'), out = [];
  const starts = (l, next = '') => !l.trim() || HEAD.test(l) || FENCE.test(l) || RULE.test(l) || HTML.test(l) || /^ {0,3}>/.test(l) || (ITEM.test(l) && !/^ *(?!1[.)])\d/.test(l)) || (l.includes('|') && DASHES.test(next));
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const fence = FENCE.exec(l), head = HEAD.exec(l), item = ITEM.exec(l);
    if (fence) {
      const pad = /^ */.exec(l)[0].length, code = [];
      for (i++; i < lines.length && !(lines[i].trim().startsWith(fence[1]) && !lines[i].trim().replace(/[`~]/g, '')); i++) code.push(lines[i].replace(new RegExp(`^ {0,${pad}}`), ''));
      i++;
      out.push(`<pre><code${fence[2] ? ` class="language-${fence[2]}"` : ''}>${esc(code.join('\n'))}\n</code></pre>`);
    } else if (head) { out.push(`<h${head[1].length}>${inline(head[2])}</h${head[1].length}>`); i++; }
    else if (RULE.test(l)) { out.push('<hr>'); i++; }
    else if (HTML.test(l)) {
      const html = [], note = /^ *<!--/.test(l);
      do html.push(lines[i]); while (++i < lines.length && (note ? !lines[i - 1].includes('-->') : lines[i].trim()));
      out.push(html.join('\n'));
    } else if (/^ {0,3}>/.test(l)) {
      const quote = [];
      for (; i < lines.length && /^ {0,3}>/.test(lines[i]); i++) quote.push(lines[i].replace(/^ {0,3}> ?/, ''));
      out.push(`<blockquote>\n${markdown(quote.join('\n'))}\n</blockquote>`);
    } else if (item) {
      const ordered = /\d/.test(item[2]), items = [];
      let loose = false;
      for (let m; i < lines.length && (m = ITEM.exec(lines[i])) && m[1].length <= item[1].length + 1 && /\d/.test(m[2]) === ordered && !RULE.test(lines[i]);) {
        const pad = m[1].length + m[2].length + m[3].length, body = [m[4]];
        for (i++; i < lines.length; i++) {
          const line = lines[i], deep = /^ */.exec(line)[0].length;
          if (!line.trim()) { let n = i; while (n < lines.length && !lines[n].trim()) n++; if (n < lines.length && /^ */.exec(lines[n])[0].length >= pad) { body.push(''); continue; } break; }
          if (deep < pad && (!lines[i - 1].trim() || starts(line, lines[i + 1]) || ITEM.test(line))) break;
          body.push(line.slice(Math.min(deep, pad)));
        }
        let n = i; while (n < lines.length && !lines[n].trim()) n++;
        const again = n > i && n < lines.length && ITEM.exec(lines[n]);
        if (again && again[1].length <= item[1].length + 1 && /\d/.test(again[2]) === ordered) { loose = true; i = n; }
        items.push(body.join('\n'));
      }
      const first = ordered ? parseInt(item[2], 10) : 1, tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}${first !== 1 ? ` start="${first}"` : ''}>\n${items.map(b => {
        const box = /^\[([ xX])\] /.exec(b), inner = markdown(box ? b.slice(4) : b, !(loose || /\n\n(?! *(?:[-*+]|\d+[.)]) )/.test(b.replace(/(`{3,})[\s\S]*?\1/g, ''))));
        return `<li>${box ? `<input type="checkbox" disabled${box[1] === ' ' ? '' : ' checked'}> ` : ''}${inner}</li>`;
      }).join('\n')}\n</${tag}>`);
    } else if (l.includes('|') && DASHES.test(lines[i + 1] || '')) {
      const top = cells(l), side = lines[i + 1].trim().replace(/^\||\|$/g, '').split('|').map(c => (/^ *:-+: *$/.test(c) ? ' style="text-align:center"' : /-: *$/.test(c) ? ' style="text-align:right"' : '')), rows = [];
      for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) rows.push(cells(lines[i]));
      const row = (cs, t) => `<tr>${top.map((c, n) => `<${t}${side[n] || ''}>${cs[n] || ''}</${t}>`).join('')}</tr>`;
      out.push(`<table>\n<thead>\n${row(top, 'th')}\n</thead>\n<tbody>\n${rows.map(r => row(r, 'td')).join('\n')}\n</tbody>\n</table>`);
    } else {
      const words = [l.trimStart()];
      for (i++; i < lines.length && !starts(lines[i], lines[i + 1]); i++) words.push(lines[i].trimStart());
      const html = inline(words.join('\n').trimEnd());
      out.push(tight ? html : `<p>${html}</p>`);
    }
  }
  return out.join('\n');
}
