# Quoted values in citations

This page has two citation markers that the Cite block now reads the way citation.inator does. Both cite `bell-1992-ritual`, a made-up work in the demo's citations.

The first has braces inside a quoted value: its prefix is the word “see” followed by a cross-reference to the equation below. That is allowed, so it is a citation. In Tidy view it is one chip; click it (or put the cursor just before it and press Enter) to open the Cite form, which shows the whole prefix. Cancel, or change something and choose Update: the marker comes back the same except for its cue {cite bell-1992-ritual | prefix:"see {ref eq:a}"}.

$$ a = b + c $$ {#eq:a}

The last paragraph has a quote that is never closed, so citation.inator calls it malformed. The Cite block leaves it alone: in Tidy view it stays as plain text, not a chip, and nothing rewrites it. The preview shows it as a malformed marker, an ellipsis in braces (and, as citation.inator reads it, the open quote runs on to the end of the page, so it is kept last here) {cite bell-1992-ritual cue:"unfinished}
