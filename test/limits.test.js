// Limits (src/editor/limits.js) and the live limit meter's words: the limits a document has, from every layer; the
// closest to full; percents that never round across the limit; several limits at once; the page estimate; what is
// said as a text crosses 90% and 100%; Count's lines; the `word_count.limits` settings round trip in front matter,
// and `limits.words` as another way to write `limit`; and that it all runs in plain Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { LIMIT_UNITS, LIMIT_FROM, WORDS_PER_PAGE, NEAR, pagesEstimate, documentLimits, limitLevel, limitPercent, limitStatus,
  limitPhrase, meterText, meterLines, limitsNote, limitCrossing } from '../src/editor/limits.js';
import { describeDocument, resolveDocument, readDocumentSettings, writeDocumentSettings, withSetting, documentChanges } from '../src/editor/document.js';
import { wordCount, wordCountLine } from '../src/editor/wordcount.js';
import { limitRows, countReport } from '../src/editor/wordcount-dialog.js';

const counts = (words, characters = 0, charactersNoSpaces = 0, paragraphs = 0) => ({ words, characters, charactersNoSpaces, paragraphs });
const statusOf = (result, layers) => { const d = describeDocument(layers); return limitStatus(result, d.settings, d.from); };

test('no limit: nothing to show', () => {
  const st = limitStatus(counts(3000), resolveDocument());
  assert.deepEqual(st, { limits: [], closest: null, percent: 0, level: 'none' });
  assert.equal(meterText(st), '');
  assert.deepEqual(meterLines(st), []);
  assert.equal(limitsNote(st), 'No limits.');
  assert.deepEqual(limitRows(st), []);
});

test('one word limit: the percent, the phrase, and who set it', () => {
  const st = statusOf(counts(3240), { site: { word_count: { limit: 4000 } } });
  assert.equal(st.limits.length, 1);
  assert.equal(st.closest.unit, 'words');
  assert.equal(st.percent, 81);
  assert.equal(st.level, 'ok');
  assert.equal(limitPhrase(st.closest), '3,240 of 4,000 words (81%), set by the site');
  assert.equal(limitPhrase(st.closest, { from: false }), '3,240 of 4,000 words (81%)');
  assert.equal(meterText(st), '3,240 of 4,000 words (81%), set by the site.');
  assert.equal(limitsNote(st), 'Word limit: 4,000 words, set by the site.', 'as Count said it before');
});

test('percents never round across the limit; near at 90%, over only past 100%', () => {
  assert.equal(limitPercent(0.996), 99, 'under: down');
  assert.equal(limitPercent(1), 100);
  assert.equal(limitPercent(1.0002), 101, 'over: up');
  assert.equal(limitPercent(1.12), 112);
  assert.equal(limitPercent(0.81), 81, 'no floating-point slip (0.81 × 100 is 81.00000000000001)');
  assert.equal(limitPercent(0.29), 29, '(0.29 × 100 is 28.999999999999996)');
  assert.equal(limitLevel(0.899), 'ok');
  assert.equal(limitLevel(NEAR), 'near');
  assert.equal(limitLevel(1), 'near', 'at the limit is not over it');
  assert.equal(limitLevel(1.001), 'over');
  const over = statusOf(counts(4480), { article: { word_count: { limit: 4000 } } });
  assert.equal(over.percent, 112);
  assert.equal(over.level, 'over');
  assert.equal(meterText(over), 'Over the limit: 4,480 of 4,000 words (112%), set for this page.');
  const near = statusOf(counts(3700), { collection: { word_count: { limit: 4000 } } });
  assert.equal(meterText(near), 'Near the limit: 3,700 of 4,000 words (92%), set for this kind of page.');
});

test('several limits: the closest to full leads, the others follow with “and”, in unit order', () => {
  const st = statusOf(counts(3240, 18200, 15000, 30), { site: { word_count: { limit: 4000, limits: { characters: 25000, paragraphs: 32 } } } });
  assert.deepEqual(st.limits.map(l => l.unit), ['words', 'characters', 'paragraphs']);
  assert.equal(st.closest.unit, 'paragraphs', '30 of 32 is fuller than 81%');
  assert.equal(st.percent, 93);
  assert.equal(st.level, 'near');
  assert.equal(meterText(st), 'Near the limit: 30 of 32 paragraphs (93%), set by the site; and 3,240 of 4,000 words (81%), set by the site; and 18,200 of 25,000 characters (72%), set by the site.');
  assert.deepEqual(meterLines(st), ['Near the limit: 30 of 32 paragraphs (93%), set by the site;', 'and 3,240 of 4,000 words (81%), set by the site;',
    'and 18,200 of 25,000 characters (72%), set by the site.']);
  assert.equal(limitsNote(st), 'Limits: 4,000 words, set by the site; 25,000 characters, set by the site; 32 paragraphs, set by the site.');
  assert.deepEqual(limitRows(st).map(r => [r.unit, r.level, r.fill]), [['paragraphs', 'near', 93], ['words', 'ok', 81], ['characters', 'ok', 72]]);
  // Equals: the first in unit order.
  const tie = limitStatus(counts(50, 100), { word_count: { limit: 100, limits: { characters: 200 } } });
  assert.equal(tie.closest.unit, 'words');
  // Characters without spaces count as such; one of a unit reads singular.
  const one = limitStatus(counts(1, 9, 7, 1), resolveDocument({ article: { word_count: { limits: { characters_no_spaces: 10, paragraphs: 1 } } } }));
  assert.equal(limitPhrase(one.limits[0]), '7 of 10 characters without spaces (70%)');
  assert.equal(limitPhrase(one.limits[1]), '1 of 1 paragraph (100%)');
});

test('pages: an estimate from counted words at words_per_page (500 by default), said to be one', () => {
  assert.equal(WORDS_PER_PAGE, 500);
  assert.equal(pagesEstimate(3240), 6.5);
  assert.equal(pagesEstimate(3240, 250), 13);
  assert.equal(pagesEstimate(3240, 0), 6.5, '0: the default');
  assert.equal(pagesEstimate(-5), 0);
  const st = statusOf(counts(3240), { site: { word_count: { limits: { pages: 10 } } } });
  assert.equal(st.closest.unit, 'pages');
  assert.equal(st.closest.estimate, true);
  assert.equal(st.closest.wordsPerPage, 500);
  assert.equal(st.percent, 64, '3,240 ÷ 500 = 6.48 pages: 64%, from the unrounded estimate');
  assert.equal(limitPhrase(st.closest), 'about 6.5 of 10 pages (64%), set by the site');
  assert.equal(meterText(st), 'about 6.5 of 10 pages (64%), set by the site. Pages are an estimate, at 500 counted words a page.');
  assert.equal(limitsNote(st), 'Limit: 10 pages (estimated), set by the site.');
  assert.match(limitRows(st)[0].text, /\(an estimate, at 500 words a page\)$/);
  const tight = statusOf(counts(3240), { site: { word_count: { limits: { pages: 10 }, words_per_page: 300 } } });
  assert.equal(limitPhrase(tight.closest), 'about 10.8 of 10 pages (108%), set by the site');
  assert.equal(tight.level, 'over');
  assert.equal(resolveDocument({ site: { word_count: { words_per_page: 0 } } }).word_count.words_per_page, 500, '0 isn’t a page size: ignored');
});

test('layering: each limit from the strongest layer that sets it; 0 takes one away; invalid values fall through', () => {
  const layers = {
    site: { word_count: { limit: 4000, limits: { characters: 25000, pages: 10 } } },
    collection: { word_count: { limits: { pages: 12 } } },
    host: { word_count: { limits: { paragraphs: 40 } } },
    article: { word_count: { limit: 3000, limits: { characters: 0, paragraphs: -2 } } }
  };
  const d = describeDocument(layers);
  assert.deepEqual(documentLimits(d.settings, d.from), [
    { unit: 'words', limit: 3000, from: 'article' }, { unit: 'paragraphs', limit: 40, from: 'host' }, { unit: 'pages', limit: 12, from: 'collection' }]);
  assert.ok(d.notes.some(n => n.layer === 'article' && n.path === 'word_count.limits.paragraphs' && n.problem === 'invalid'));
  assert.deepEqual(documentLimits(d.settings), documentLimits(d.settings, {}).map(l => ({ ...l, from: 'builtIn' })), 'without `from`, built-in');
  const st = limitStatus(counts(2000), d.settings, d.from);
  assert.equal(limitPhrase(st.limits[0]), '2,000 of 3,000 words (66%), set for this page');
  assert.equal(limitPhrase(st.limits[2]), 'about 4 of 12 pages (33%), set for this kind of page');
  assert.deepEqual(Object.keys(LIMIT_FROM), ['site', 'collection', 'host', 'article']);
  assert.deepEqual(LIMIT_UNITS.map(u => u.id), ['words', 'characters', 'characters_no_spaces', 'paragraphs', 'pages']);
});

test('limits.words is another way to write limit: read, layered, never reported unknown, never written', () => {
  let d = describeDocument({ site: { word_count: { limits: { words: 4000, characters: 25000 } } } });
  assert.equal(d.settings.word_count.limit, 4000);
  assert.equal(d.from['word_count.limit'], 'site');
  assert.deepEqual(d.notes, []);
  assert.equal('words' in d.settings.word_count.limits, false, 'resolved as limit');
  d = describeDocument({ site: { word_count: { limits: { words: 4000 } } }, article: { word_count: { limit: 5000 } } });
  assert.equal(d.settings.word_count.limit, 5000, 'a stronger layer wins, whichever way it is written');
  d = describeDocument({ site: { word_count: { limit: 4000 } }, article: { word_count: { limits: { words: 4500 } } } });
  assert.equal(d.settings.word_count.limit, 4500);
  d = describeDocument({ article: { word_count: { limit: 300, limits: { words: 5 } } } });
  assert.equal(d.settings.word_count.limit, 300, 'in one layer, limit itself wins');
  d = describeDocument({ article: { word_count: { limits: { words: 'many' } } } });
  assert.deepEqual(d.notes, [{ layer: 'article', path: 'word_count.limits.words', problem: 'invalid', value: 'many' }]);
  // The status line and wordCount follow it.
  const r = wordCount('one two three four', resolveDocument({ site: { word_count: { limits: { words: 3 } } } }));
  assert.equal(r.limit, 3);
  assert.equal(wordCountLine(r).text, '4 / 3 words');
  // documentChanges never names it: the writer leaves it as it is.
  assert.deepEqual(documentChanges({ word_count: { limits: { words: 4 } } }, { word_count: { limits: { words: 9 } } }).paths, []);
});

test('front matter: limits written changing only what changed; unknown keys and comments kept; a second pass changes nothing', () => {
  const fm = '---\ntitle: A\ndocument:\n  word_count:\n    limit: 100   # kept\n    limits:\n      words: 90\n      pages: 3\n      mine: x\n---\n';
  const r = readDocumentSettings(fm);
  assert.equal(r.readable, true);
  const next = withSetting(withSetting(r.value, 'word_count.limits.characters', 900), 'word_count.limits.pages', 4);
  const out = writeDocumentSettings(fm, r.value, next);
  assert.equal(out, '---\ntitle: A\ndocument:\n  word_count:\n    limit: 100   # kept\n    limits:\n      words: 90\n      pages: 4\n      mine: x\n      characters: 900\n---\n');
  const again = readDocumentSettings(out);
  assert.equal(writeDocumentSettings(out, again.value, again.value), out, 'a second pass changes nothing');
  assert.deepEqual(describeDocument({ article: again.value }).notes, [{ layer: 'article', path: 'word_count.limits.mine', problem: 'unknown' }]);
  // Removing the last limit removes the emptied maps, and nothing else.
  const fm0 = '---\ntitle: A\n---\n';
  const one = writeDocumentSettings(fm0, undefined, withSetting(undefined, 'word_count.limits.pages', 2));
  assert.equal(one, '---\ntitle: A\ndocument:\n  word_count:\n    limits:\n      pages: 2\n---\n');
  const v = readDocumentSettings(one).value;
  assert.equal(writeDocumentSettings(one, v, withSetting(v, 'word_count.limits.pages', undefined)), fm0);
});

test('crossing 90% and 100%: said once each, nothing on the first drawing, nothing at the edge', () => {
  const at = ratio => ({ closest: { ratio } });
  let c = limitCrossing(null, at(0.95));
  assert.equal(c.say, null, 'the first drawing says nothing, even near');
  c = limitCrossing(null, at(0.5));
  const steps = [0.6, 0.89, 0.9, 0.91, 0.895, 0.9, 0.95, 1, 1.01, 1.02, 0.995, 1.01, 0.9, 1.2, 0.5, 0.91, 1.05];
  const said = [];
  for (const r of steps) { c = limitCrossing(c.state, at(r)); said.push(c.say); }
  assert.deepEqual(said, [null, null, 'near', null, null, null, null, null, 'over', null, null, null, null, 'over', null, 'near', 'over']);
  assert.equal(limitCrossing(null, { closest: null }).say, null);
  // Straight from under 90% to over: only over.
  assert.equal(limitCrossing({ near: false, over: false }, at(1.3)).say, 'over');
});

test('Count’s report lists every limit when there are several, or other units; the word limit alone as before', () => {
  const text = Array.from({ length: 30 }, () => 'word').join(' ');
  const settings = resolveDocument({ site: { word_count: { limit: 40, limits: { characters: 100 } } } });
  const r = wordCount(text, settings);
  const st = limitStatus(r, settings, describeDocument({ site: { word_count: { limit: 40, limits: { characters: 100 } } } }).from);
  const notes = countReport(r, { date: '24 Dec 2026', limits: st }).notes;
  assert.deepEqual(notes.slice(1), ['Limit: Over: 149 of 100 characters (149%), set by the site.', 'Limit: 30 of 40 words (75%), set by the site.']);
  const alone = resolveDocument({ article: { word_count: { limit: 40 } } });
  const r2 = wordCount(text, alone);
  assert.deepEqual(countReport(r2, { date: '24 Dec 2026', limits: limitStatus(r2, alone) }).notes.slice(1), ['Limit: 40 words; 10 to go.']);
});

test('limits run in plain Node, with no window or document', () => {
  const script = `
    if (typeof window !== 'undefined' || typeof document !== 'undefined') throw new Error('a page is here');
    const l = await import(${JSON.stringify(new URL('../src/editor/limits.js', import.meta.url).href)});
    const st = l.limitStatus({ words: 10 }, { word_count: { limit: 8 } });
    process.stdout.write(l.meterText(st));`;
  assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' }), 'Over the limit: 10 of 8 words (125%).');
});
