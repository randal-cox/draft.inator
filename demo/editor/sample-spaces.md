# Spaces you can see

Markdown folds runs of spaces into one, drops spaces at the ends of lines, and hides some characters altogether. Each
of these shows here as a small chip in Tidy view. Click one, or press Enter just before it, to change it in place: a
space's width, and whether it keeps the words together; or the space after a line break. Insert, then Space… or Line
break…, puts in a new one.

## Keeping words together

The quotation is on p. 94, the hut was 10 km from the road, and Dr. Ellison measured it in 1998. A thin space
sets off large numbers, as in 12 000 visitors. A non‑breaking hyphen keeps T‑shirt on one line, and a soft
hyphen marks where a long word like extra­ordinarily may break.

## Space Markdown won't collapse

Name:{space 4}Date:{space 2em}Signature:{space 6 | comment:"room to sign"}

A space holds its width: {space} one space, {space 3} three, or {space 1.5em} one and a half em. Kept together, the
words either side stay on one line: Chapter{space 2 nobreak}IV, or 5 % with a thin one.

## Line breaks inside a paragraph

The keeper's verse, with a backslash at each line's end:

Black water to the knees of the saints,\
a bell that will not stop,\
salt on the bank on the night of the flood.

The same break spelled out{break line}reads as a tag, and two spaces at the end of a line  
break it too, though you can't see them without the chip.

## Line spacing and space after a line

A line break can carry space after it: double spacing{break line 2}
puts a blank line here, one and a half{break line 1.5}
half a line, and twelve points{break line 12pt}
twelve points.

Between paragraphs, the same tag on a line of its own adds the space there.

{break line 3}

Two lines of space came before this paragraph.

The end.
