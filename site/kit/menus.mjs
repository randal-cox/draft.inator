// A site's menus as lines, one on each: "Name = address", and "  Name = address = note" inside the one above. For Try it.
export function readNav(text) {
  const nav = [];
  for (const line of text.split('\n')) {
    const [label, href = '', note = ''] = line.split('=').map(s => s.trim());
    if (!label) continue;
    const top = nav.at(-1);
    if (/^\s/.test(line) && top) { (top.items ||= []).push({ href: href || '#', label, ...(note ? { note } : {}) }); delete top.href; }
    else nav.push({ href: href || '#', label });
  }
  return nav;
}
