// The website's menus and Copy buttons. The menus are <details>, so they open without this; it closes one when another
// opens, on Escape (back to its name), and on a click or a Tab elsewhere, and marks the page you are on.
const menus = [...document.querySelectorAll('.menu')];
for (const m of menus) {
  m.addEventListener('toggle', () => { if (m.open) for (const o of menus) if (o !== m) o.open = false; });
  m.addEventListener('keydown', e => { if (e.key === 'Escape' && m.open) { m.open = false; m.querySelector('summary').focus(); } });
  m.addEventListener('focusout', e => { if (e.relatedTarget && !m.contains(e.relatedTarget)) m.open = false; });
}
document.addEventListener('pointerdown', e => { for (const m of menus) if (!m.contains(e.target)) m.open = false; });
const plain = u => u.pathname.replace(/index\.html$/, '').replace(/\.html$/, '');
for (const a of document.querySelectorAll('.mast nav a')) {
  const u = new URL(a.href);
  if (u.origin !== location.origin || u.hash || plain(u) !== plain(location)) continue;
  a.setAttribute('aria-current', 'page');
  a.closest('.menu')?.classList.add('here');
}
for (const b of document.querySelectorAll('.copy')) b.addEventListener('click', async () => {
  const from = document.getElementById(b.dataset.copy);
  try { await navigator.clipboard.writeText(from.textContent); b.textContent = 'Copied'; } catch {
    getSelection().selectAllChildren(from); b.textContent = 'Selected';   // no clipboard here: ready for the copy key
  }
  setTimeout(() => { b.textContent = 'Copy'; }, 2000);
});
