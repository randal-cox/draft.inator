---
title: The fen road
subtitle: Notes from a dry summer
author: [Ada Example, Ben Sample]
date: 2026-11-21
document:
  page:
    size: letter
    margin:
      top: 1in
      right: 0.9in
      bottom: 1in
      left: 0.9in
    header:
      left: "{author}"
      right: "{title}"
    footer:
      center: "Page {page} of {pages}"
---

# The fen road

{header right}
Draft of **{date}**
{header end}

The road is *old*, **wide**, ***both***, ++low++, ~~dry~~, and `plain`. H~2~O rises 3^rd^.[^why] A [map](https://example.org/map?a=1&b=2 "The map") shows it, and [the methods](#what-we-did) say how. {cite bell-1992-ritual | p:94 | comment:"PRIVATE-CITE"} agrees.

{comment id:c1}Most carts{comment end | id:c1} go by night.

## What we did

1. Walk the road.
2. Count the carts:
   - by day
   - by night
     1. before twelve
     2. after twelve
3. Write it down.

- Salt
- Rope

> A road remembers & forgets more than a river.
>
> So they say.

Carts are counted as $c = \frac{a}{b}$, and

$$ \sum_{i=1}^{n} c_i \le \sqrt{x^2 + y^2} $$ {#eq:carts}

so {ref eq:carts} holds, as {ref fig:red} and {ref tab:carts} show.

{figure /img/red.png | alt:"A red cart on a \"low\" road" | caption:"The red cart, $n=2$" | label:fig:red | width:half}

{table label:tab:carts | title:"Carts by night" | caption:"Made up, for the test."}
| Night | Carts | Loads |
| :--- | ---: | :---: |
| First | 12 | **3** |
| Second | 4 | a\|b |
{/table}

{align center}
The gate

stands open
{align end}

```
if (road) {
    walk();
}
```

{box | title:"Aside" | fill:#f6edd6}
A box of its own.
{box end}

---

{break page}

After the page.

{break section | columns:2 | start:continuous}

### Two columns

Left words.

{break column}

Right words.[^two]

{break section | orientation:landscape}

{footer center}
Sheet {page}
{footer end}

A wide page, and the same note again.[^why]

{figure /img/gone.png | alt:"A cart that left"}

{figure js:wave | alt:"A wave of carts"}

[^why]: Because of the *fen*, as a [page](https://example.org/fen) says.
[^two]: A second note.

    With two paragraphs.

{comment threads}
{
  "c1": { "messages": [{ "by": "Cara Critic", "at": "2026-11-01T10:00:00Z", "text": "SECRET-MESSAGE about these carts" }] }
}
{comment end}
