import { h } from '../ui.js';
import { DOCS } from '../docsContent.js';

const block = (s) => h('section', { class: 'doc-sec' },
  h('h3', {}, s.h),
  s.p && h('p', {}, s.p),
  s.ul && h('ul', {}, s.ul.map((t) => h('li', {}, t))),
  s.ol && h('ol', {}, s.ol.map((t) => h('li', {}, t))));

export function renderDocs(main, topic) {
  const cur = DOCS.find((d) => d[0] === topic) || DOCS[0];
  main.append(
    h('div', { class: 'page-head' }, h('div', {}, h('a', { href: '#/', class: 'muted small' }, '← Semua event'), h('h1', {}, 'Docs'))),
    h('div', { class: 'docs' },
      h('nav', { class: 'docs-nav', 'aria-label': 'Topik docs' }, DOCS.map(([id, ico, title]) =>
        h('a', { href: `#/docs/${id}`, class: id === cur[0] ? 'on' : '', 'aria-current': id === cur[0] ? 'page' : null }, h('span', { 'aria-hidden': 'true' }, ico), title))),
      h('article', { class: 'docs-body card' }, h('h2', {}, cur[2]), ...cur[3].map(block))));
}
