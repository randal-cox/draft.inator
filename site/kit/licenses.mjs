// What the licenses add up to: a first draft of License's summary, worked out by plain rules from the license files the
// settings name. A standard license is recognized from its words. Anything else is a question for a person, and the page
// isn't written until someone has answered it. The guide says how. Node alone, no packages, and nothing is looked up.
//   node site/kit/build.mjs --licenses   says what was found, what there is to decide, and the draft
import { createHash } from 'node:crypto';
import { esc } from './pages.mjs';

const sha = s => createHash('sha256').update(s).digest('hex');

// ---- Recognizing a license by its words: letters and digits only, in lower case, and "http" or "https" left out.
// A short license is kept whole. {n} is a place for up to n words, such as a maker's name; [a|b], either.
const AS_IS = 'the software is provided as is and the author disclaims all warranties with regard to this software including all implied warranties of merchantability and fitness in no event shall the author be liable for any special direct indirect or consequential damages or any damages whatsoever resulting from loss of use data or profits whether in an action of contract negligence or other tortious action arising out of or in connection with the use or performance of this software';
const BSD = 'redistribution and use in source and binary forms with or without modification are permitted provided that the following conditions are met [1 |]redistributions of source code must retain the above copyright notice this list of conditions and the following disclaimer [2 |]redistributions in binary form must reproduce the above copyright notice this list of conditions and the following disclaimer in the documentation and or other materials provided with the distribution ';
const BSD_END = 'this software is provided by {8}as is and any express or implied warranties including but not limited to the implied warranties of merchantability and fitness for a particular purpose are disclaimed in no event shall {8}be liable for any direct indirect incidental special exemplary or consequential damages including but not limited to procurement of substitute goods or services loss of use data or profits or business interruption however caused and on any theory of liability whether in contract strict liability or tort including negligence or otherwise arising in any way out of the use of this software even if advised of the possibility of such damage';
const NO_WARRANTY = 'the software is provided as is without warranty of any kind express or implied including but not limited to the warranties of merchantability fitness for a particular purpose and noninfringement in no event shall the authors [or copyright holders |]be liable for any claim damages or other liability whether in an action of contract tort or otherwise arising from out of or in connection with the software or the use or other dealings in the software';
const GRANT = 'permission to use copy modify and [or |]distribute this software for any purpose with or without fee is hereby granted ';
const SHORT = [
  ['MIT', 'permission is hereby granted free of charge to any person obtaining a copy of this software and associated documentation files the software to deal in the software without restriction including without limitation the rights to use copy modify merge publish distribute sublicense and or sell copies of the software and to permit persons to whom the software is furnished to do so subject to the following conditions the above copyright notice and this permission notice shall be included in all copies or substantial portions of the software ' + NO_WARRANTY],
  ['ISC', GRANT + 'provided that the above copyright notice and this permission notice appear in all copies ' + AS_IS],
  ['0BSD', GRANT + AS_IS],
  ['BSD-3-Clause', BSD + '[3 |]neither the [name|names] [of |]{10}nor the names of {8}contributors may be used to endorse or promote products derived from this software without specific prior written permission ' + BSD_END],
  ['BSD-2-Clause', BSD + BSD_END],
  ['Zlib', 'this software is provided as is without any express or implied warranty in no event will the authors be held liable for any damages arising from the use of this software permission is granted to anyone to use this software for any purpose including commercial applications and to alter it and redistribute it freely subject to the following restrictions [1 |]the origin of this software must not be misrepresented you must not claim that you wrote the original software if you use this software in a product an acknowledgment in the product documentation would be appreciated but is not required [2 |]altered source versions must be plainly marked as such and must not be misrepresented as being the original software [3 |]this notice may not be removed or altered from any source distribution'],
  ['Unlicense', 'this is free and unencumbered software released into the public domain anyone is free to copy modify publish use compile sell or distribute this software either in source code form or as a compiled binary for any purpose commercial or non commercial and by any means in jurisdictions that recognize copyright laws the author or authors of this software dedicate any and all copyright interest in the software to the public domain we make this dedication for the benefit of the public at large and to the detriment of our heirs and successors we intend this dedication to be an overt act of relinquishment in perpetuity of all present and future rights to this software under copyright law ' + NO_WARRANTY + '[ for more information please refer to unlicense org|]']
].map(([id, t]) => [id, new RegExp('(?<![a-z0-9])' + t.replace(/\[([^\]]*)\]/g, '(?:$1)').replace(/\{(\d+)\}/g, '(?:[a-z0-9]+ ){0,$1}?') + '(?![a-z0-9])', 'g')]);
// Apache's advice on how to use it, which comes after its terms and asks nothing of anyone.
const ASIDES = [[null, /how to apply these terms to your new programs (?:[a-z0-9]+ ){100,500}?why not lgpl html/g], [null, /end of terms and conditions/g], [null, /(?:appendix how to apply the apache license to your work )?to apply the apache license to your work attach the following boilerplate notice (?:[a-z0-9]+ ){50,75}?licensed under the apache license version 2 0 the license you may not use this file except in compliance with the license you may obtain a copy of the license at www apache org licenses license 2 0 unless required by applicable law or agreed to in writing software distributed under the license is distributed on an as is basis without warranties or conditions of any kind either express or implied see the license for the specific language governing permissions and limitations under the license/g]];
// A long one is kept as where it starts, how many words it has, and what they come to. Each was taken from the license
// file of a published package, and agreed with a second package's copy, except AGPL-3.0, which had one.
const LONG = [
  ['Apache-2.0', 'apache license version 2 0 january 2004', 1425, ['5a00c8b0ec8306ce51388cb27bdab5b6c747db979fb29ea42ba671b1f313a223']],
  ['MPL-2.0', 'mozilla public license version 2 0 1 definitions', 2425, ['b59ad31436b35a95a00cff48e84c1f014339f59fac784c1935fc6f7dc34abf70']],
  ['OFL-1.1', 'sil open font license version 1 1 26 february 2007', 647, ['a4915a2dcd67c648b73ad8364858cba28bbfb700e62ca5847e2c30544066e01a']],
  ['GPL-3.0', 'gnu general public license version 3 29 june 2007', 5250, ['244cf06bc9537d1fa79c0138f2909a749e7a7ea48d71c053a479405880f26059']],
  ['GPL-2.0', 'gnu general public license version 2 june 1991', 2512, ['8607b1cff63e9a9dc468bf76327bdd0bb2d2abe09d6e8076427fd49236f46f29']],
  ['LGPL-2.1', 'gnu lesser general public license version 2 1 february 1999', 4073, ['f13ce8aa4b0cc0de7c3b73a95e705f217972ef8710e7c0a463342682e2e523de', '33c88fb18d4c12156fc9b457b5e2efc457cfbcca50a9289a348dcd387fac916f']],
  ['LGPL-2.1', 'gnu lesser general public license version 2 1 february 1999', 4065, ['7d229ed7ddc2f22406b9e11d52a205dbb5f48c0eb161af0eb5ce95085f5d503b']],
  ['LGPL-3.0', 'gnu lesser general public license version 3 29 june 2007', 1240, ['7138ca30750b73a39a24c52e0bb081928acbe45174400dca3b99d3b140e37ab8']],
  ['AGPL-3.0', 'gnu affero general public license version 3 19 november 2007', 5213, ['559bd990d913383259ae465cbb11abf5c9ef31dfa328a8d66793a37665b780e6']],
  ['CC0-1.0', 'statement of purpose the laws of most jurisdictions', 1008, ['4f8ab63ace774f37529081c81e2730a88143bf70e67392bd3c3701bd0a175152']]
];
// Words that say a text is, or began as, one of these, even when the rest doesn't match.
const LIKE = [['MIT', 'to deal in the software without restriction'], ['0BSD or ISC', 'for any purpose with or without fee is hereby granted'], ['BSD', 'redistribution and use in source and binary forms'], ['Zlib', 'altered source versions must be plainly marked'], ['the Unlicense', 'free and unencumbered software'], ...LONG.map(([id, start]) => [id, start])];

// ---- What each license says, one row of the table at a time: [answer, what to know, where it says so].
// An answer that isn't there means the license doesn't speak of it. The strictest answer is the one that counts.
const ANSWERS = ['Yes', 'Yes, with a condition', 'Not without asking', 'No'];
export const ROWS = [
  ['sell', 'Use it at work, or in a product you sell', 'There is no fee, and no one to ask.'],
  ['change', 'Change it', 'You don’t have to share your changes.'],
  ['private', 'Keep your own code private', 'None of these licenses reaches the code you write around it.'],
  ['own', 'Put your own license on your product', 'The parts that came from here keep theirs.'],
  ['notices', 'Leave out the notices', 'None of these licenses asks for them.'],
  ['mark', 'Change it without saying so', 'None of these licenses asks you to say.'],
  ['endorse', 'Say the makers endorse your product', ''],
  ['alone', 'Sell a part of it by itself', ''],
  ['warranty', 'Hold anyone to a guarantee', '']
];
const free = { sell: [0], change: [0], private: [0], own: [0] };
const AS_IT_IS = [3, 'It comes as it is. If it breaks, no one here owes you a repair or damages.'];
const KEEP = [3, 'Each copy you give out, or serve to a browser, keeps them.'];
const copyleft = (share, whole, own) => ({ sell: [0], change: [1, 'If you give out a changed copy, you give its source, under the same license.', share], private: [3, 'Code that makes one work with it has to come under the same license when you give it out.', whole], own: [3, 'The whole work is given out under the same license.', own], notices: KEEP, warranty: AS_IT_IS });
export const LICENSES = {
  'MIT': { url: 'https://opensource.org/license/mit', ...free, notices: [...KEEP, 'its second paragraph'], warranty: [...AS_IT_IS, 'its last paragraph'] },
  'ISC': { url: 'https://opensource.org/license/isc-license-txt', ...free, notices: [...KEEP, 'its first paragraph'], warranty: [...AS_IT_IS, 'its last paragraph'] },
  '0BSD': { url: 'https://opensource.org/license/0bsd', ...free, notices: [0], warranty: [...AS_IT_IS, 'its last paragraph'] },
  'BSD-2-Clause': { url: 'https://opensource.org/license/bsd-2-clause', ...free, notices: [...KEEP, 'conditions 1 and 2'], warranty: [...AS_IT_IS, 'its last paragraph'] },
  'BSD-3-Clause': { url: 'https://opensource.org/license/bsd-3-clause', ...free, notices: [...KEEP, 'conditions 1 and 2'], endorse: [2, 'Don’t use their names to promote it.', 'condition 3'], warranty: [...AS_IT_IS, 'its last paragraph'] },
  'Zlib': { url: 'https://opensource.org/license/zlib', ...free, notices: [1, 'A copy of the source keeps its notice. A built copy doesn’t need one.', 'condition 3'], mark: [3, 'Mark a changed copy of the source as changed.', 'condition 2'], warranty: [...AS_IT_IS, 'its first paragraph'] },
  'Unlicense': { url: 'https://unlicense.org/', ...free, notices: [0], warranty: [...AS_IT_IS, 'its fourth paragraph'] },
  'CC0-1.0': { url: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', ...free, notices: [0], warranty: [...AS_IT_IS, 'section 4(b)'], patents: ['gives no patent license', 'section 4(a)'] },
  'Apache-2.0': { url: 'https://www.apache.org/licenses/LICENSE-2.0', ...free, notices: [3, 'Each copy you give out, or serve to a browser, keeps them, with the NOTICE file where there is one.', 'section 4'], mark: [3, 'Say so in each file you changed.', 'section 4(b)'], endorse: [2, 'You can say where the work came from, but not use their names or marks beyond that.', 'section 6'], warranty: [...AS_IT_IS, 'sections 7 and 8'], patents: ['gives a patent license, which ends if you sue over patents in the work', 'section 3'] },
  'MPL-2.0': { url: 'https://www.mozilla.org/en-US/MPL/2.0/', ...free, change: [1, 'If you give out a file of theirs, changed or not, you say how to get its source, under the same license.', 'sections 3.1 and 3.2'], own: [1, 'Their files stay under their license.', 'section 3.3'], notices: [3, 'The notices in their files stay as they are.', 'section 3.4'], endorse: [2, 'It gives no right to their names or marks.', 'section 2.3'], warranty: [...AS_IT_IS, 'sections 6 and 7'], patents: ['gives a patent license, which ends if you sue over patents in the work', 'sections 2.1 and 5.2'] },
  'OFL-1.1': { url: 'https://openfontlicense.org/', ...free, change: [1, 'A changed font stays under the same license, and can’t use a name its makers reserved.', 'conditions 3 and 5'], notices: [...KEEP, 'condition 2'], endorse: [2, 'Don’t use their names to promote a changed font.', 'condition 4'], alone: [3, 'Selling the font inside a larger product is fine.', 'condition 1'], own: [1, 'The font stays under its own license. What you make with it doesn’t.', 'condition 5'], warranty: [...AS_IT_IS, 'its disclaimer'] },
  'GPL-2.0': { url: 'https://www.gnu.org/licenses/old-licenses/gpl-2.0.html', copyleft: true, ...copyleft('sections 2 and 3', 'section 2(b)', 'section 2(b)'), mark: [3, 'Say in each changed file that you changed it, and when.', 'section 2(a)'] },
  'GPL-3.0': { url: 'https://www.gnu.org/licenses/gpl-3.0.html', copyleft: true, ...copyleft('sections 5 and 6', 'section 5(c)', 'section 5(c)'), mark: [3, 'Say that you changed it, and when.', 'section 5(a)'], patents: ['gives a patent license', 'section 11'] },
  'AGPL-3.0': { url: 'https://www.gnu.org/licenses/agpl-3.0.html', copyleft: true, ...copyleft('sections 5 and 6, and section 13 for people who only use it over a network', 'section 5(c)', 'section 5(c)'), mark: [3, 'Say that you changed it, and when.', 'section 5(a)'], patents: ['gives a patent license', 'section 11'] },
  'LGPL-2.1': { url: 'https://www.gnu.org/licenses/old-licenses/lgpl-2.1.html', ...copyleft('sections 2 and 4'), private: [1, 'People have to be able to change this library and use it in your product.', 'section 6'], own: [1, 'Your terms have to allow that, and the library keeps its own license.', 'section 6'] , lesser: true },
  'LGPL-3.0': { url: 'https://www.gnu.org/licenses/lgpl-3.0.html', ...copyleft('section 2'), private: [1, 'People have to be able to change this library and use it in your product.', 'section 4'], own: [1, 'Your terms have to allow that, and the library keeps its own license.', 'section 4'], lesser: true }
};
// Two that don't go together in one work, and who says so.
export const CLASHES = [
  [['GPL-2.0', 'Apache-2.0'], 'https://www.gnu.org/licenses/license-list.html#apache2'],
  [['GPL-2.0', 'GPL-3.0'], 'https://www.gnu.org/licenses/license-list.html#GPLv2'],
  [['GPL-2.0', 'AGPL-3.0'], 'https://www.gnu.org/licenses/license-list.html#AGPLv3.0'],
  [['GPL-2.0', 'LGPL-3.0'], 'https://www.gnu.org/licenses/license-list.html#LGPLv3']
];

const LEGAL = /licen[cs]|permi(?:t|ssion)|redistribut|warrant|liab|\bgrant|patent|trademark|\bmust\b|\bmay not\b|\bterms\b|\brights\b|public domain|provided that|prohibit|commercial/i;
// The words a heading such as "The MIT License (MIT)" is made of, beside the license's name. A line with any other word in
// it, and a word that sounds like terms, is asked about.
const HEADING = /^(?:the|an?|licen[cs]es?|licen[cs]ed|under|version|v?\d+|clause|new|revised|simplified|full|text|information|notices?|third|party|and|of|is|file|txt|md)$/i;
const NAMES = [[/\bMIT\b/, 'MIT'], [/\bISC\b/, 'ISC'], [/\bBSD\b/i, 'BSD'], [/\bApache\b/i, 'Apache'], [/\bMPL|Mozilla Public/i, 'MPL'], [/\bOFL\b|Open Font/i, 'OFL'], [/\bAGPL|Affero/i, 'AGPL'], [/\bLGPL|Lesser General/i, 'LGPL'], [/\bGPL|\bGeneral Public/i, 'GPL'], [/\bCC0\b/i, 'CC0'], [/\bCC.BY|Creative Commons Attribution/i, 'CC BY'], [/\bzlib\b/i, 'Zlib'], [/unlicense/i, 'Unlicense']];

/** The standard licenses in a text, and what else it says that a person has to read: { found: [id], rest: [paragraph] }. */
export function readLicense(text) {
  const words = [...text.matchAll(/[a-z0-9]+/gi)].filter(m => !/^https?$/i.test(m[0])), at = new Map();
  let line = '';
  words.forEach((m, i) => { if (i) line += ' '; at.set(line.length, i); line += m[0].toLowerCase(); });
  at.set(line.length + 1, words.length);
  const taken = new Array(words.length).fill(false), found = [], like = [];
  const take = (id, from, to) => { if (taken.slice(from, to).some(Boolean)) return; taken.fill(true, from, to); if (id) found.push(id); };
  for (const [id, start, count, sums] of LONG) for (let i = line.indexOf(start); i >= 0; i = line.indexOf(start, i + 1)) {
    const from = at.get(i);
    if (from !== undefined && from + count <= words.length && sums.includes(sha(words.slice(from, from + count).map(m => m[0].toLowerCase()).join(' ')))) take(id, from, from + count);
  }
  for (const [id, re] of [...SHORT, ...ASIDES]) for (const m of line.matchAll(re)) take(id, at.get(m.index), at.get(m.index + m[0].length + 1));
  const left = words.map((m, i) => (taken[i] ? '\u0000' : m[0].toLowerCase())).join(' ');
  for (const [id, start] of LIKE) if (left.includes(start)) like.push(id);
  // What is left, as the paragraphs it is in. A heading, a name, or a copyright line asks nothing of anyone.
  const kinds = new Set(found.map(f => f.split('-')[0])), out = [];
  let run = '', end = 0;
  const pieces = [], tail = () => /^[^a-z0-9\n]*/i.exec(text.slice(end))[0];
  words.forEach((m, i) => { if (taken[i]) { if (run) pieces.push(run + tail()); run = ''; } else { run += text.slice(run ? end : m.index, m.index + m[0].length); } end = m.index + m[0].length; });
  if (run) pieces.push(run + tail());
  const heading = s => NAMES.reduce((t, [re, k]) => (kinds.has(k) ? t.replace(new RegExp(re.source, 'gi'), ' ') : t), s).split(/[^a-z0-9]+/i).filter(Boolean).every(w => HEADING.test(w));
  for (const piece of pieces) { let near = false; for (const p of piece.split(/\n[^a-z0-9\n]*\n/i)) {
    const lines = p.split('\n').map(s => s.trim()).filter(s => /[a-z0-9]/i.test(s) && !/^\W*(?:portions\s+)?(?:copyright\b|©|\(c\))/i.test(s) && !/^\W*all rights reserved\W*$/i.test(s) && !/^\W*https?:\S+\W*$/i.test(s))
      .filter(s => !heading(s));
    const legal = LEGAL.test(lines.join(' '));
    if (legal && near) out[out.length - 1] += '\n\n' + p.trim(); else if (legal) out.push(p.trim());   // one question for a run of them
    near = legal;
  } }
  return { found: [...new Set(found)], rest: out, like };
}

const list = (a, and = 'and') => (a.length < 3 ? a.join(` ${and} `) : `${a.slice(0, -1).join(', ')}, ${and} ${a.at(-1)}`);
/** The names in an expression such as "MIT OR Apache-2.0", and whether it offers a choice. */
const named = s => ({ names: String(s || '').replace(/[()]/g, ' ').split(/\s+(?:OR|AND)\s+/).map(x => x.trim().replace(/-(?:only|or-later)$/, '')).filter(Boolean), choice: /\sOR\s/.test(s || '') });

/** Everything worked out: { parts, asks, out, decided }. `read` gives the text of a file the settings name. */
export function addUp(site, read) {
  const set = site.license.sums === true ? {} : site.license.sums || {}, decided = set.decided || [], used = new Set(), asks = [], parts = [], out = [], extra = [];
  const answer = id => { const d = decided.find(x => x.about === id); if (d) used.add(d); return d; };
  const ask = (id, says, how, text = '') => asks.push({ id, says, how, text });
  const add = (id, who, inside) => parts.push({ id, who, inside });
  const projects = [{ name: site.name, text: site.license.text, ships: true, self: true }, ...(site.uses?.projects || [])];
  for (const p of projects) {
    if (p.ships === undefined) { ask(`${p.name}: ships`, `Does ${p.name} go out with ${site.name}?`, `Give ${p.name} "ships": true, or "ships": false when people get it some other way.`); continue; }
    if (!p.ships) { out.push(p); continue; }
    if (!p.text) { ask(`${p.name}: text`, `${p.name} ships, and the settings name no file with its license.`, 'Give it text: the license file’s address.'); continue; }
    const { names, choice } = named(p.license);
    if (choice && !names.includes(p.chosen)) { ask(`${p.name}: chosen`, `${p.name} offers a choice: ${list(names, 'or')}. Which one do you take?`, `Give it "chosen": "${names[0]}", or another of them.`); continue; }
    const here = new Set();
    for (const [n, file] of [p.text, ...(p.more || []).map(([, f]) => f)].entries()) {
      const text = read(file), { found, rest, like } = readLicense(text);
      for (const id of found) {
        here.add(id);
        if (choice && id !== p.chosen && names.includes(id)) continue;   // the one not taken
        const d = answer(`${p.name}: ${id}`);
        if (d?.leaveOut) continue;
        if (!n && names.length && !names.includes(id) && !p.self) ask(`${p.name}: ${id}`, `The settings say ${p.name} is ${p.license}, and ${file} has ${id} in it too.`, 'Correct its license in the settings, or say why it doesn’t count.');
        add(id, p.name, !!n);
      }
      const unread = rest.length ? rest : !found.length ? [text.trim().slice(0, 600)] : [];
      for (const words of unread) {
        const id = `${p.name}: ${sha(words.replace(/\s+/g, ' ')).slice(0, 8)}`, d = answer(id);
        if (d) { for (const a of [d.as || []].flat()) { if (!LICENSES[a]) throw new Error(`${id}: as is ${a}, which isn’t one the kit knows: ${Object.keys(LICENSES).join(', ')}.`); here.add(a); add(a, p.name, !!n); } for (const r of d.rows || []) extra.push({ ...r, who: p.name }); continue; }
        const close = like.length && LIKE.some(([k, s]) => like.includes(k) && words.toLowerCase().replace(/[^a-z0-9]+/g, ' ').includes(s));
        ask(id, close ? `${file}: this reads like ${list(like, 'or')}, and its words are not the standard ones.` : found.length ? `${file}: this is beside the license, and the kit can’t tell what it asks.` : `${file}: not a license the kit knows.`, 'Read it, and say what it comes to.', words);
      }
    }
    if (!p.self) for (const id of choice ? [p.chosen] : names) if (!here.has(id) && !asks.some(a => a.id.startsWith(p.name + ': '))) ask(`${p.name}: license`, `The settings say ${p.name} is ${id}, and its license file doesn’t.`, 'Correct its license, or its text.');
  }
  // What a project uses in turn goes out with it, and its license is only what the settings say until a file here has it.
  const within = (p, top) => { for (const u of (p.uses || []).filter(u => typeof u === 'object' && u.ships !== false)) {
    const id = `${u.name}, in ${top}`, { names, choice } = named(u.license), want = choice && names.includes(u.chosen) ? [u.chosen] : names;
    const gone = want.filter(n => !parts.some(x => x.id === n));
    if ((!want.length || gone.length) && !answer(id)) ask(id, want.length ? `${top} uses ${u.name}, which is ${u.license}, and no license file here has ${list(gone)}.` : `${top} uses ${u.name}, and nothing says its license.`, `Add its license file to ${top}’s more, give it ships: false if it doesn’t go out with yours, or say why it doesn’t count.`);
    within(u, top);
  } };
  for (const p of projects) if (p.ships && !p.self) within(p, p.name);
  const has = id => parts.some(p => p.id === id), who = id => list([...new Set(parts.filter(p => p.id === id).map(p => p.who))]);
  for (const [[a, b], source] of CLASHES) if (has(a) && has(b) && !answer(`${a} with ${b}`)) ask(`${a} with ${b}`, `${a} (${who(a)}) and ${b} (${who(b)}) don’t go together in one work: ${source}`, 'Take one of them out, or say why they aren’t one work here.');
  const own = new Set(parts.filter(p => p.who === site.name).map(p => p.id));
  for (const id of new Set(parts.map(p => p.id))) if ((LICENSES[id].copyleft || LICENSES[id].lesser) && !own.has(id) && !answer(`${id} reaches`)) ask(`${id} reaches`, `${who(id)} is under ${id}, and ${site.name} isn’t. How far does it reach here?`, LICENSES[id].copyleft ? 'It can ask for the whole work to be under it. Ask someone who knows, and say what you found.' : 'It asks that people can change the library and use it in your product. Say how they can.');
  for (const d of decided) {
    if (!used.has(d) && !asks.some(a => a.id === d.about)) ask(d.about, `sums.decided answers “${d.about}”, and nothing asks that any more.`, 'Take the answer out. If a license changed, it is asked again above.');
    if (!String(d.why || '').trim()) ask(d.about, `The answer to “${d.about}” has no why.`, 'Say why, in a sentence. The page shows it.');
  }
  return { parts, asks, out, extra, decided: decided.filter(d => used.has(d)) };
}

/** The rows of the table: { can, answer, know: [], says: [{ id, where, who }], all }. */
export function rows({ parts, extra }) {
  const ids = [...new Set(parts.map(p => p.id))];
  const table = ROWS.flatMap(([key, can, yes]) => {
    const say = ids.filter(id => LICENSES[id][key]);
    if (!say.length || (key !== 'notices' && !yes && say.every(id => LICENSES[id][key][0] === 0))) return [];
    const top = Math.max(...say.map(id => LICENSES[id][key][0])), from = say.filter(id => LICENSES[id][key][0] > 0), by = from.length ? from : say;
    return [{ can, answer: ANSWERS[top], know: from.length ? [...new Set(from.map(id => LICENSES[id][key][1]))].filter((k, i, a) => !a.some(x => x !== k && x.startsWith(k.slice(0, -1)))) : [yes], all: by.length === ids.length,
      says: by.map(id => ({ id, where: LICENSES[id][key][2] || '', who: [...new Set(parts.filter(p => p.id === id).map(p => (p.inside ? 'inside ' : '') + p.who))] })) }];
  });
  return [...table, ...extra.map(r => ({ can: r.can, answer: r.answer, know: [r.know], all: false, says: [{ id: '', where: '', who: [r.who] }] }))];
}

/** License's summary, as HTML. Fails, with every question in `wrong`, while there is anything left to decide. */
export function licenseSums(site, read) {
  const sum = addUp(site, read), ids = [...new Set(sum.parts.map(p => p.id))];
  if (sum.asks.length) throw Object.assign(new Error(`The License page waits for a person. To see it all, run node ${site.kit || 'site/kit/'}build.mjs --licenses\n${sum.asks.map(a => a.says).join('\n')}`), { wrong: sum.asks.map(a => `License: ${a.says} ${a.how}`) });
  const link = id => `<a href="${LICENSES[id].url}">${id}</a>`, patents = ids.filter(id => LICENSES[id].patents), quiet = ids.filter(id => !LICENSES[id].patents);
  const says = r => (r.all && ids.length > 1 ? 'All of them' : r.says.map(s => `${s.id ? link(s.id) + (s.where ? `, ${s.where}` : '') + ', for ' : 'The license of '}${esc(list(s.who))}`).join('. '));
  return `      <h2 id="rights">What you can do</h2>
      <p>This adds up ${ids.length > 1 ? 'the licenses' : 'the license'} of ${esc(site.name)}${sum.parts.some(p => p.who !== site.name) ? ' and of everything it ships with' : ''}: ${list(ids.map(link))}. It was worked
        out by rules from the license files. It is a summary to read first, not legal advice. The licenses themselves are what count.</p>
      <div class="scroll" tabindex="0" role="region" aria-labelledby="rights">
      <table class="rights">
        <thead><tr><th scope="col">Can you…</th><th scope="col">Answer</th><th scope="col">What to know</th><th scope="col">Which license says so</th></tr></thead>
        <tbody>
${rows(sum).map(r => `          <tr><th scope="row">${esc(r.can)}</th><td>${esc(r.answer)}</td><td>${r.know.map(esc).join(' ')}</td><td>${says(r)}</td></tr>`).join('\n')}
        </tbody>
      </table>
      </div>
${site.uses?.notices ? `      <h2 id="keep">How to keep the notices</h2>
      <p>Put <a href="@${esc(site.uses.notices)}">this one file</a> in your app, and link to it from an About or Licenses page. It has every notice.</p>\n` : ''}      <h2 id="not-covered">What this doesn’t cover</h2>
      <ul>
        <li>Names and logos. The licenses are about the work itself.</li>
        <li>Patents. ${[...patents.map(id => `${id} ${LICENSES[id].patents[0]} (${LICENSES[id].patents[1]}).`), ...(quiet.length ? [`${list(quiet)} ${quiet.length > 1 ? 'don’t' : 'doesn’t'} mention them.`] : [])].join(' ')}</li>
${sum.out.map(p => `        <li>${esc(p.name)}. It isn’t shipped with ${esc(site.name)}, and has a license of its own${p.license ? `: ${esc(p.license)}` : ''}.</li>\n`).join('')}        <li>Anything you add.</li>
      </ul>
${sum.decided.length ? `      <h2 id="decided">What a person decided</h2>
      <p>The rules left these to a person, who read the words and decided.</p>
      <ul>
${sum.decided.map(d => `        <li>${esc(d.about.replace(/: [0-9a-f]{8}$/, ''))}. ${esc(d.why)}</li>`).join('\n')}
      </ul>\n` : ''}`;
}

/** The same, as plain words for a terminal: what was found, what there is to decide, and the table so far. */
export function report(site, read) {
  const sum = addUp(site, read), ids = [...new Set(sum.parts.map(p => p.id))];
  return [`Found in what ${site.name} ships:`, ...ids.map(id => `  ${id}: ${list([...new Set(sum.parts.filter(p => p.id === id).map(p => p.who))])}`), '',
    ...(sum.asks.length ? [`To decide (${sum.asks.length}):`, ...sum.asks.flatMap(a => ['', `  ${a.says}`, ...(a.text ? a.text.split('\n').map(l => `    | ${l}`) : []), `  ${a.how}`, ...(/: (?:ships|chosen|text|license)$/.test(a.id) ? [] : [`  In license.sums.decided: { "about": ${JSON.stringify(a.id)}, "why": "…" }`])])] : ['Nothing left to decide.']),
    '', sum.asks.length ? 'The table so far:' : 'The table:', ...rows(sum).map(r => `  ${r.can}? ${r.answer}. ${r.know.join(' ')} [${r.all ? 'All of them' : r.says.map(s => s.id || s.who.join(', ')).join(', ')}]`)].join('\n');
}
