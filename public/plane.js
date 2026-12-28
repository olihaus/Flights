'use strict';
// Eigene Zeichnung eines A319/A320 in Rot, Blau und Weiss, ohne Logo. Nase rechts, am Boden mit Fahrwerk.
window.airbus = ({ type = 'A320', ground = false, id = 'x' } = {}) => {
  const d = type === 'A319' ? 26 : 0, w = d / 2, x = v => v - d, m = v => v - w, k = 'ab-' + id;
  const body = `M10 47C10 44 14 42 22 41L60 40H${x(256)}C${x(271)} 40 ${x(280)} 46 ${x(286)} 53C${x(290)} 57 ${x(291)} 60 ${x(288)} 63C${x(283)} 68 ${x(272)} 71 ${x(256)} 71H104C74 71 44 60 14 50.500C11 49.500 10 48.500 10 47Z`;
  const fin = 'M70 40.500C61 39.500 57 35 52 29.500L32 5.500C30.500 3.700 29 3 27 3H14C11.500 3 10.800 4.200 11.300 6.200L20 42Z';
  const wheel = (cx, r) => `<circle cx="${cx}" cy="${88 - r}" r="${r}" fill="#5b6770"/>`;
  return `<svg class="airbus" viewBox="0 0 300 92" aria-hidden="true"><defs><clipPath id="${k}"><path d="${body}"/><path d="${fin}"/></clipPath></defs>
${ground ? `<g stroke="#7d8a93" stroke-width="2.500"><path d="M${m(127)} 68V84M${x(249)} 68V85"/></g>${wheel(m(123.500), 4.500)}${wheel(m(131.500), 4.500)}${wheel(x(249), 3.500)}<path d="M4 89.500H${x(296)}" stroke="var(--line)" stroke-width="2"/>` : ''}
<path d="${body}${fin}" fill="#fff" stroke="#93a1ab" stroke-width="1.600" stroke-linejoin="round"/>
<g clip-path="url(#${k})"><path d="M0 0H76C78 22 72 50 40 74H0Z" fill="#009fdf"/><path d="M0 0H68C70 22 62 48 30 70H0Z" fill="#ff0000"/><path d="M60 64H${x(292)}V72H60Z" fill="#dbe2e7"/></g>
<path d="M80 51H${x(252)}" stroke="#5b6f7d" stroke-width="3" stroke-dasharray="2.200 3.600"/>
<path d="M${x(264)} 46.500H${x(275)}L${x(281)} 52.500H${x(266)}Z" fill="#2b3a44"/>
<path d="M72 46V60M${x(257)} 46V60" stroke="#a9b5bd" stroke-width="1.200"/>
<path d="M47 48L17 43.500H9L25 50.500Z" fill="#b7c2ca" stroke="#8795a0"/>
<path d="M${m(136)} 70H${m(172)}C${m(178)} 70 ${m(180)} 73 ${m(180)} 76.500S${m(178)} 83 ${m(172)} 83H${m(150)}L${m(134)} 77Z" fill="#fff" stroke="#93a1ab" stroke-width="1.400"/><path d="M${m(171)} 70C${m(178)} 70 ${m(180)} 73 ${m(180)} 76.500S${m(178)} 83 ${m(171)} 83Z" fill="#ff0000"/>
<path d="M${m(178)} 67C${m(160)} 63 ${m(132)} 59 ${m(105)} 55L${m(97)} 43L${m(93)} 43L${m(97)} 57L${m(118)} 69.500H${m(168)}C${m(173)} 69.500 ${m(177)} 69 ${m(178)} 67Z" fill="#c9d2d8" stroke="#8795a0" stroke-linejoin="round"/>
</svg>`;
};
