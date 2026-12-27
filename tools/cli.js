#!/usr/bin/env node
// draft-inator: build-side tools for a site using draft.inator's blocks.
//   draft-inator cues [--write] [--config draft-inator.json] [--cache citations.json] [--style S] [content…]
//   draft-inator tags  [--out tags.json] [--curation curation.json] [--topics topics.json] [...]
//   draft-inator works [--out works.js | --check] [--topics topics.json] [...]
//   draft-inator migrate [--from citation] [--to cite] [--write] [content…]
//   draft-inator check [content…]
//   draft-inator comments [--strict] [content or built HTML…]
// With no --write, cues only checks: it exits 1 if any cue is stale or missing, or still written note: ("notes" is
// the same command's name before cite.inator 0.6). migrate also moves note: to cue:. works --check exits 1 if the
// works file on disk differs from what the cache gives.
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadSettings, contentFiles, formatOf } from './site.js';
import { checkCues, report } from './notes.js';
import { totalTags, recordTags } from './tags.js';
import { buildWorks, worksJs, topicsFrom } from './works.js';
import { migrateText } from './migrate.js';
import { lineCol, migrateCitationCues, citationOptions } from './core.js';
import { checkText } from './check.js';
import { findComments, commentLeaks, countText } from '../src/editor/comments.js';
import katex from '../vendor/katex/katex.mjs';

const USAGE = `Usage: draft-inator <cues|tags|works|migrate|check|comments> [options] [content folders or files]

  cues             Check every marker's cue: against the citation cache, and find markers still written with the
                   old note: (exit 1 if any is stale or old). "notes" still works.
    --write        Refresh stale cues, and move note: to cue:, in place instead
    --strict       Also fail on unresolved or malformed citations
  tags             Total the tags writers gave each work, with the curator's additions and blocks
    --out FILE     Write { work id: [tags] } as JSON (default: print the full report)
  works            Write works.js (window.DRAFT_WORKS, window.DRAFT_TOPICS) from the citation cache
    --out FILE     Where to write it (default: settings.works, else print)
    --check        Fail if FILE is out of date instead of writing it

  migrate          Move citation markers to the site's one keyword (cite.inator 0.5.1), and their old note: to cue:
                   (cite.inator 0.6). Exits 1 while any are left
    --from WORD    The old keyword (default: citation)
    --to WORD      The site's keyword (default: settings.keyword, else cite)
    --write        Rewrite the files instead (only the keyword and the field's name change)

  check            Equations and cross-references: maths that doesn't parse, {ref …} to a missing label, and labels
                   used twice (exit 1 if any)

  comments         Comments ({comment …}) in Markdown: each file's open and resolved threads, and their problems.
                   In built HTML: exit 1 if anything of a comment is there (a tag, the threads, the editor's marks)
    --strict       Also exit 1 on comment problems in Markdown (an anchor with no end, a store that isn't JSON, …)

  --config FILE    Site settings (JSON); flags override it. See docs/tools.md.
  --cache FILE     cite.inator cache (citations.json)
  --style NAME     cite.inator citation style (use the same one as the site's build)
  --curation FILE  Per-work tag additions and blocks
  --topics FILE    Topics as [{ id, label }]
`;

export function main(argv, { out = s => process.stdout.write(s + '\n'), err = s => process.stderr.write(s + '\n') } = {}) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: {
      config: { type: 'string' }, cache: { type: 'string' }, style: { type: 'string' }, keyword: { type: 'string' },
      curation: { type: 'string' }, topics: { type: 'string' }, out: { type: 'string' },
      from: { type: 'string' }, to: { type: 'string' }, write: { type: 'boolean' }, check: { type: 'boolean' }, strict: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
    } });
  } catch (error) { err(error.message + '\n\n' + USAGE); return 2; }
  const { values: v, positionals: [command, ...content] } = parsed;
  if (v.help || !command) { out(USAGE); return v.help ? 0 : 2; }
  try {
    const settings = loadSettings(v.config, { cache: v.cache, style: v.style, keyword: v.keyword, curation: v.curation,
      topics: v.topics, content: content.length ? content : undefined });
    if (command === 'cues' || command === 'notes') {
      if ((!settings.content || !settings.content.length)) throw new Error('Name the content folders (or set "content" in the settings).');
      const result = checkCues(settings, { write: v.write });
      out(report(result, { write: v.write }));
      const unresolved = result.files.some(f => f.diagnostics.length);
      return !v.write && (result.stale || result.migrated || (v.strict && unresolved)) ? 1 : 0;
    }
    if (command === 'tags') {
      const result = totalTags(settings);
      if (v.out) fs.writeFileSync(v.out, JSON.stringify(recordTags(result), null, 2) + '\n');
      else out(JSON.stringify(result.works, null, 2));
      for (const n of result.notes) err('note: ' + n);
      return 0;
    }
    if (command === 'works') {
      const { works, unresolved } = buildWorks(settings);
      const text = worksJs({ works, topics: topicsFrom(settings) });
      const file = v.out || settings.works;
      for (const u of unresolved) err(`note: ${u.id} is not resolved yet; its note "${u.note}" comes from its ${u.from}`);
      if (v.check) {
        if (!file) throw new Error('--check needs --out FILE (or "works" in the settings).');
        const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
        if (current === text) { out(`${file} is current.`); return 0; }
        out(`${file} is out of date. Run draft-inator works to rewrite it.`); return 1;
      }
      if (file) { fs.writeFileSync(file, text); out(`Wrote ${works.length} works to ${file}.`); } else out(text);
      return 0;
    }
    if (command === 'migrate') {
      if ((!settings.content || !settings.content.length)) throw new Error('Name the content folders (or set "content" in the settings).');
      const from = v.from || 'citation', to = v.to || settings.keyword || 'cite';
      let pending = 0, files = 0, reviews = 0, cues = 0;
      for (const file of contentFiles(settings.content)) {
        const text = fs.readFileSync(file, 'utf8');
        const { text: keyed, changes } = migrateText(text, { from, to });
        const rewrites = changes.filter(c => !c.review);
        for (const c of changes.filter(c => c.review)) { err(`${file}:${lineCol(text, c.at)}: check: ${c.review}`); reviews++; }
        // Then the old note: becomes cue: (cite.inator 0.6), by cite.inator's own migration: only the field's name
        // changes, and code, comments, and prose are left alone.
        const moved = migrateCitationCues(keyed, { ...citationOptions({ ...settings, keyword: to }), format: formatOf(file) });
        for (const d of moved.diagnostics.filter(d => d.code === 'cue-migration-needs-review')) { err(`${file}:${lineCol(keyed, d.start)}: check: this marker's note: can't become cue: by itself. Check it by hand.`); reviews++; }
        if (!rewrites.length && !moved.edits.length) continue;
        files++; pending += rewrites.length; cues += moved.edits.length;
        if (v.write) fs.writeFileSync(file, moved.source);
        const said = [rewrites.length && `${rewrites.length} marker${rewrites.length === 1 ? '' : 's'} ${v.write ? 'moved' : 'to move'} to {${to} …}`,
          moved.edits.length && `${moved.edits.length} note: ${v.write ? 'now' : 'to become'} cue:`].filter(Boolean).join('; ');
        out(`${file}: ${said}`);
      }
      if (!pending && !cues) out(`Every marker uses {${to} …} and cue:.${reviews ? ` ${reviews} to check by hand (above).` : ''}`);
      else if (!v.write) out(`${pending + cues} change${pending + cues === 1 ? '' : 's'} in ${files} file${files === 1 ? '' : 's'}: markers on another keyword, or note: not yet cue:. Run with --write to make them.`);
      return !v.write && (pending || cues) ? 1 : 0;
    }
    if (command === 'check') {
      if ((!settings.content || !settings.content.length)) throw new Error('Name the content folders (or set "content" in the settings).');
      let problems = 0, files = 0;
      for (const file of contentFiles(settings.content)) {
        const text = fs.readFileSync(file, 'utf8');
        files++;
        for (const d of checkText(text, { katex, macros: settings.mathMacros })) {
          err(`${file}:${lineCol(text, d.at)}: ${d.message}`); problems++;
        }
      }
      out(problems ? `${problems} problem${problems === 1 ? '' : 's'} in equations and cross-references (above).` : `${files} file${files === 1 ? '' : 's'}: equations and cross-references are fine.`);
      return problems ? 1 : 0;
    }
    if (command === 'comments') {
      if ((!settings.content || !settings.content.length)) throw new Error('Name the content folders or built HTML (or set "content" in the settings).');
      let leaks = 0, problems = 0, threads = 0;
      for (const file of contentFiles(settings.content)) {
        const text = fs.readFileSync(file, 'utf8');
        if (formatOf(file) === 'html') {
          for (const l of commentLeaks(text)) { err(`${file}: ${l.message}`); leaks++; }
          continue;
        }
        const f = findComments(text);
        if (f.threads.length) { out(`${file}: ${countText(f.threads)}`); threads += f.threads.length; }
        for (const p of f.problems) { err(`${file}:${p.line}:${p.column}: ${p.message}`); problems++; }
      }
      out(leaks ? `${leaks} comment leak${leaks === 1 ? '' : 's'} in built HTML (above): comments are never published.`
        : `No comments in built HTML. ${threads} thread${threads === 1 ? '' : 's'} in the content${problems ? `, ${problems} problem${problems === 1 ? '' : 's'} (above)` : ''}.`);
      return leaks || (v.strict && problems) ? 1 : 0;
    }
    err(`Unknown command "${command}".\n\n${USAGE}`); return 2;
  } catch (error) { err(error.message); return 2; }
}

// Run when called as a command (directly, or through npm's bin link), not when imported by the tests.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
