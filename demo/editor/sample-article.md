---
# The Details panel edits these; everything else in this block is kept as written.
title: Masks in ritual
subtitle: "Thresholds, faces, and who may speak"
date: 2026-11-21
authors:
  - mara-ellison
topics: [ritual-theory]
summary: A short essay on what a mask changes, written to show draft.inator's editor.
keywords: [masks, threshold]
order: 2
draft: true
seo:
  title: Masks in ritual · Hollowmere
legacy_id: 1047
layout: essay
---
# Masks in ritual

{figure /uploads/red-mask.png | alt:"A red oval mask with dark eye holes and a dark mouth, on a dark background" | caption:"A red mask (sample image)" | credit:"draft.inator" | licence:"CC0" | label:fig:red | align:right | width:half | wrap:yes}

A mask changes who may speak {cite bell-1992-ritual | cue:"Bell 1992" | locator:94}. In the threshold between one state and the next, the wearer is neither who they were nor who they will be {cite turner-1969-ritual | cue:"Turner 1969" | prefix:"see" | tags:ritual-theory}.[^1] {ref fig:red} shows one; {ref fig:blue} shows another.

## What a mask does

- It hides a face, and shows another.
- It marks a time as **set apart**.
- It lets a person ~~hide~~ speak *as* someone else.

> The secure base comes first; exploration follows from it {cite ainsworth-1978-patterns | cue:"Ainsworth et al. 1978" | form:narrative | locator:7}.

{table label:tab:masks | title:"Masks seen in three rites" | caption:"Counts are made up, for the demo."}
| Rite        | Masks | Speakers |
| ----------- | ----: | -------: |
| Harvest     |    12 |        3 |
| Mourning    |     4 |        1 |
| Initiation  |     9 |        6 |
{/table}

## How many masks?

Suppose a share $p$ of a village's rites use a mask. After $n$ rites, the chance of seeing at least one mask is

$$ P = 1 - (1-p)^{n} $$ {#eq:seen}

and to be confident at level $C$ of seeing one, solve {ref eq:seen} for $n$:

$$ n \ge \frac{\ln(1-C)}{\ln(1-p)} $$ {#eq:enough}

With $C = 0.95$ and $p = 0.2$, {ref eq:enough} asks for 14 rites (a worked step needs no number: $\ln 0.05 / \ln 0.8 \approx 13.4$). {ref tab:masks} has three; {ref tab:speakers} counts who spoke.

{table label:tab:speakers | title:"Who spoke from behind a mask" | style:striped}
| Speaker  | Rites |
| -------- | ----: |
| Elders   |     5 |
| Children |     2 |
{/table}

{figure /uploads/blue-mask.png | alt:"A blue oval mask with pale eye holes and a pale mouth, on a dark background" | caption:"A blue mask (sample image), full width: masks mark a threshold {cite turner-1969-ritual | cue:"Turner 1969" | locator:95}, with $n = 2$ faces" | credit:"draft.inator" | licence:"CC0" | label:fig:blue | align:full}

Try it: click a chip or a card to edit it (with Tidy off, put the cursor in one and press Ctrl+E). Move {ref fig:red} below {ref fig:blue}, or one table past the other, and every number and reference follows. Paste cells from a spreadsheet to make a table.

A citation of a work not yet found keeps its wording {cite smith-2003-rites | cue:"Smith 2003"}. One written over several lines keeps its lines {
  cite
  ainsworth-1978-patterns
  cue:"Ainsworth et al. 1978"
  locator:12
}. A placeholder left by an import keeps its words {cite missing-cox | cue:"Cox, 1995"}.

[^1]: A footnote: Insert → Footnote numbers it for you and adds this line at the end.

{break page}

{cite endnote}
