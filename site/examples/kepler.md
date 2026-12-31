# The harmony of the planets

For years Johannes Kepler had the best observations of the planets ever made, and no pattern that joined them. He found that each one travels in an ellipse, and that it hurries when it is near the Sun {cite kepler-1609-astronomia | cue:"Kepler 1609"}. What he wanted was one rule for all of them. He found it in the spring of 1618 {cite kepler-1619-harmonices | cue:"Kepler 1619"}.

{figure /pictures/orbit.jpg | alt:"An ellipse on a starry sky, with a bright sun near one end. Three wedges from the sun to the curve are colored: a short, wide one nearby, and two long, thin ones far away." | caption:"Equal areas in equal times. A planet sweeps each colored wedge in the same number of days. No real planet's orbit is this long." | credit:"draft.inator" | licence:"CC0" | label:fig:orbit | align:full}

## One rule for every planet

Measure a planet's year $T$ in Earth years, and its average distance $a$ from the Sun in Earth's distances. Then

$$ T^{2} = a^{3} $$ {#eq:third}

{table label:tab:planets | title:"The six planets Kepler knew" | caption:"Modern values. The last two columns nearly match, all the way down."}
| Planet | $a$ | $T$ | $a^3$ | $T^2$ |
| :--- | ---: | ---: | ---: | ---: |
| Mercury | 0.387 | 0.241 | 0.058 | 0.058 |
| Venus | 0.723 | 0.615 | 0.378 | 0.378 |
| Earth | 1.000 | 1.000 | 1.000 | 1.000 |
| Mars | 1.524 | 1.881 | 3.540 | 3.538 |
| Jupiter | 5.203 | 11.862 | 140.9 | 140.7 |
| Saturn | 9.537 | 29.447 | 867.4 | 867.1 |
{/table}

{ref eq:third} describes the pattern in {ref tab:planets} and explains nothing. Kepler knew it, and it troubled him.

## Why it is true

Seventy years later Isaac Newton gave the reason {cite newton-1687-principia | cue:"Newton 1687"}. For a circular orbit, the pull of gravity must be exactly the force that keeps the planet turning:

$$ \frac{G M m}{a^{2}} = m \left( \frac{2 \pi}{T} \right)^{2} a $$ {#eq:balance}

The planet's own mass $m$ cancels, which is why one rule fits them all. Rearranged, {ref eq:balance} becomes Kepler's law with its constant filled in:

$$ T^{2} = \frac{4 \pi^{2}}{G M}\, a^{3} $$ {#eq:newton}

## Weighing the Sun

{ref eq:newton} can also be read backward. The Earth's distance and the length of a year are enough to weigh the Sun:

$$ M = \frac{4 \pi^{2} a^{3}}{G T^{2}} \approx \frac{4 \pi^{2} \, (1.496 \times 10^{11})^{3}}{(6.674 \times 10^{-11}) \, (3.156 \times 10^{7})^{2}} \approx 1.99 \times 10^{30} \text{ kg} $$ {#eq:sun}

The same step weighs Jupiter from the motion of its moon Io, and a distant star from the motion of a planet nobody has seen. Move {ref eq:sun} above {ref eq:newton} and every number on this page follows.

{cite endnote}
