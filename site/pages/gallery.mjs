// The Gallery's words: a card for each example in site/examples/examples.mjs. site/kit/build.mjs writes demo/index.html from it.
import { GROUPS, MORE } from '../examples/examples.mjs';

const show = e => `@demo/example.html?show=${e.id}`;
const card = e => `        <li><a href="${show(e)}"><img loading="lazy" src="@site/shots/${e.id}.jpg" width="1280" height="800" alt=""><strong>${e.title}</strong><span>${e.say}</span></a></li>`;
const gallery = () => `    <section class="wrap top">
      <h1>Gallery</h1>
      <p class="lede">Every picture opens the real editor on that example. Change anything you like: nothing is sent
        anywhere.</p>
${GROUPS.map(g => `      <h2>${g.title}</h2>
      <ul class="cards">
${g.examples.map(card).join('\n')}
      </ul>`).join('\n')}
    </section>
    <section class="wrap more" aria-labelledby="more">
      <h2 id="more">Smaller things</h2>
      <ul>
${MORE.map(e => `        <li><a href="${show(e)}">${e.title}</a>. ${e.say}</li>`).join('\n')}
      </ul>
    </section>`;

export default gallery;
