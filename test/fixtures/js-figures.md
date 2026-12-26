# Live figures

Contamination's figure line, exactly as its docs/editor.md writes it:

{figure js:contamination | label:fig:contrast | alt:"Group difference across infiltration levels." | caption:"With and without screening." | align:centre | width:full | wrap:no | chart:difference | b0:.60 | b1:.17 | e0:.50 | e1:.50 | de:.80 | db:.95 | N:202 | share:.50 | f:.50 | alpha:.05 | reps:500 | seed:1992}

See {ref fig:contrast}, {ref fig:wave}, and {ref fig:img}.

{figure js:wave | label:fig:wave | alt:"A wave | with a quoted pipe" | caption:"Braces \{a, b\}, a lone \}, maths $x^{2}$, and {cite bell-1992-ritual | cue:"Bell 1992"}" | amplitude:-0 | frequency:5e-1 | colour:blue | style:line | bars:24}

{figure /uploads/mask.jpg | alt:"An image between them" | label:fig:img}

{figure js:wave|label:fig:tight|alt:"Odd spacing kept"|amplitude:1e-3   |  frequency:+2|colour:green|data-id:7 | style:bars|bars:12}

```
{figure js:wave | label:fig:in-code | amplitude:2}
```
