# Waves, drawn live

A live figure is drawn by the site's own code from settings written in the text. Change one in the Figure dialog (click the figure in Tidy view, or put the cursor on its line and choose Edit) and the drawing follows. {ref fig:wave} is a line; {ref fig:bars} shows the same wave as bars, beside an ordinary image, {ref fig:red}.

{figure js:wave | label:fig:wave | alt:"A sine wave crossing the axis four times, rising to 0.6 of the chart's half height." | caption:"Two waves, drawn by the demo's js:wave renderer." | align:centre | width:full | wrap:no | amplitude:.60 | frequency:2 | colour:blue | style:line | bars:24}

Images and live figures share one numbering, and {ref …} reads the same for both.

{figure /uploads/red-mask.png | alt:"A red oval mask with dark eye holes and a dark mouth, on a dark background" | caption:"An image figure, numbered with the others." | label:fig:red | align:right | width:third | wrap:yes}

{figure js:wave | label:fig:bars | alt:"Thirty-two bars tracing three waves in orange." | caption:"Three waves as bars." | align:centre | width:two-thirds | amplitude:0.9 | frequency:3 | colour:orange | style:bars | bars:32}

A figure whose renderer isn't on the page shows its alt text and says what it needs, and its settings stay exactly as written:

{figure js:contamination | label:fig:elsewhere | alt:"A chart another site draws." | caption:"Drawn only where js:contamination is registered." | chart:difference | b0:.60 | seed:1992}
