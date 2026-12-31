// Try it: three boxes of a page's code, and the page they make, run in a frame (run.html). The code goes nowhere else:
// it is not kept, sent, or put in the address.
import { STARTERS } from './starters.mjs';

const get = id => document.getElementById(id);
const BOXES = ['js', 'html', 'css'], frame = get('result'), said = get('try-said'), wrong = get('try-error');
let starter = STARTERS[0], page = '';

const safe = (code, tag) => code.replace(new RegExp(`</${tag}`, 'gi'), `<\\/${tag}`);   // can't close its own element
const whole = report => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>My page</title>
${report ? '<script src="try-run.js" data-written></script>\n' : ''}<style${report ? ' data-try' : ''}>
${safe(get('css').value, 'style')}
</style>
</head>
<body>
${get('html').value}
<script type="module">
${safe(get('js').value, 'script')}
</script>
</body>
</html>
`;
let saying;
function say(words) { said.textContent = words; clearTimeout(saying); saying = setTimeout(() => { said.textContent = ''; }, 2500); }
function run() {
  page = whole(true); wrong.hidden = true; get('try-waiting').hidden = true;
  frame.src = 'run.html?' + Date.now();   // a fresh page each time; it asks for the code when it's ready
}
function start(s) {
  starter = s;
  for (const b of BOXES) get(b).value = s[b];
  get('starter-say').textContent = s.say;
  run();
}
addEventListener('message', e => {
  if (e.origin !== location.origin || e.source !== frame.contentWindow || e.data?.from !== 'try-run') return;
  if (e.data.type === 'ready') frame.contentWindow.postMessage({ page }, location.origin);
  else if (wrong.hidden) { wrong.textContent = e.data.text; wrong.hidden = false; }
});
for (const s of STARTERS) get('starter').append(new Option(s.title, s.id));
get('starter').addEventListener('change', e => start(STARTERS.find(s => s.id === e.target.value)));
get('run').addEventListener('click', () => { run(); say('Running'); });
get('undo').addEventListener('click', () => { start(starter); say('Back as it was'); });
get('copy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(whole(false)); say('Copied'); } catch { say('The browser didn’t allow copying'); }
});
// CSS shows as it is typed. A change to the HTML or JavaScript waits for Run, and says so.
get('css').addEventListener('input', () => { page = whole(true); frame.contentWindow.postMessage({ css: get('css').value }, location.origin); });
for (const b of ['js', 'html']) get(b).addEventListener('input', () => { get('try-waiting').hidden = false; });
document.querySelector('.try-code').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(); say('Running'); } });
start(starter);
