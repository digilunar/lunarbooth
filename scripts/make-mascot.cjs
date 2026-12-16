// Generates the Lunarbooth mascot "Luna" (moon rabbit) in several poses → renderer/img/mascot/*.svg
// Run: node scripts/make-mascot.cjs
const fs = require('fs');
const path = require('path');

const C = {
  ink: '#1f1a24', fur: '#fffaf6', shade: '#f1e6e0', pink: '#fda4af', rose: '#e11d48',
  rose2: '#fb7185', moon: '#fde68a', moonDeep: '#f5c542', white: '#ffffff',
};
const S = (w = 4.5) => `stroke="${C.ink}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;

// shared pieces (viewBox 0 0 220 260)
const ears = (tilt = 0) => `
  <g transform="rotate(${-14 + tilt} 82 92)">
    <path d="M82 92 C58 40 62 8 82 6 C102 8 104 44 92 92 Z" fill="${C.fur}" ${S()}/>
    <path d="M83 78 C70 44 72 22 82 20 C92 22 93 46 89 78 Z" fill="${C.pink}"/>
  </g>
  <g transform="rotate(${12 + tilt} 138 92)">
    <path d="M128 92 C116 44 118 8 138 6 C158 8 162 40 138 92 Z" fill="${C.fur}" ${S()}/>
    <path d="M131 78 C127 46 128 22 138 20 C148 22 150 44 137 78 Z" fill="${C.pink}"/>
  </g>`;

// crescent-moon hair clip (the "lunar" mark)
const clip = `
  <g transform="translate(150 70) rotate(18)">
    <path d="M0 -13 A13 13 0 1 0 9 9 A10 10 0 1 1 0 -13 Z" fill="${C.moon}" stroke="${C.ink}" stroke-width="3" stroke-linejoin="round"/>
  </g>`;

const body = `
  <ellipse cx="110" cy="208" rx="50" ry="42" fill="${C.fur}" ${S()}/>
  <ellipse cx="110" cy="216" rx="28" ry="24" fill="${C.shade}"/>
  <ellipse cx="84" cy="248" rx="18" ry="9" fill="${C.fur}" ${S()}/>
  <ellipse cx="136" cy="248" rx="18" ry="9" fill="${C.fur}" ${S()}/>`;

const head = `
  <ellipse cx="110" cy="128" rx="66" ry="56" fill="${C.fur}" ${S()}/>`;

const face = (mood = 'happy') => {
  const eyes = mood === 'wink'
    ? `<ellipse cx="86" cy="128" rx="7.5" ry="9.5" fill="${C.ink}"/><circle cx="89" cy="124" r="2.8" fill="${C.white}"/>
       <path d="M126 130 Q134 122 142 130" fill="none" ${S()}/>`
    : `<ellipse cx="86" cy="128" rx="7.5" ry="9.5" fill="${C.ink}"/><circle cx="89" cy="124" r="2.8" fill="${C.white}"/>
       <ellipse cx="134" cy="128" rx="7.5" ry="9.5" fill="${C.ink}"/><circle cx="137" cy="124" r="2.8" fill="${C.white}"/>`;
  return `
  ${eyes}
  <ellipse cx="70" cy="148" rx="11" ry="7" fill="${C.rose2}" opacity=".45"/>
  <ellipse cx="150" cy="148" rx="11" ry="7" fill="${C.rose2}" opacity=".45"/>
  <path d="M104 141 Q110 137 116 141 Q113 147 110 148 Q107 147 104 141 Z" fill="${C.rose}"/>
  <path d="M110 148 V152 M110 152 Q104 160 98 154 M110 152 Q116 160 122 154" fill="none" ${S(3.5)}/>`;
};

const sparkle = (x, y, s = 1, fill = C.moon) =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -12 C1.5 -3 3 -1.5 12 0 C3 1.5 1.5 3 0 12 C-1.5 3 -3 1.5 -12 0 C-3 -1.5 -1.5 -3 0 -12 Z" fill="${fill}" stroke="${C.ink}" stroke-width="2.5" stroke-linejoin="round"/>`;

const raised = `<rect x="-11" y="-30" width="22" height="60" rx="11" transform="translate(173 172) rotate(42)" fill="${C.fur}" ${S()}/>`;
const arm = (d) => `<path d="${d}" fill="${C.fur}" ${S()}/>`;

const poses = {
  // greeting: right paw raised waving
  wave: `
    ${ears()}
    ${body}
    ${arm('M68 200 C52 206 50 226 64 230 C76 232 82 218 80 206 Z')}
    ${raised}
    ${head}${face()}${clip}
    <circle cx="194" cy="146" r="14" fill="${C.fur}" ${S()}/>
    <path d="M200 116 q8 -6 7 -16 M212 132 q8 -2 6 -12" fill="none" ${S(3.5)}/>`,

  // holding a camera in front of the body
  camera: `
    ${ears(-4)}
    ${body}
    <g transform="translate(110 206)">
      <rect x="-40" y="-26" width="80" height="54" rx="12" fill="#3b3346" ${S(4)}/>
      <rect x="-28" y="-35" width="22" height="12" rx="4" fill="#3b3346" ${S(3.5)}/>
      <circle cx="0" cy="1" r="19" fill="${C.rose}" stroke="${C.white}" stroke-width="5"/>
      <circle cx="0" cy="1" r="7" fill="${C.ink}"/>
      <circle cx="4" cy="-3" r="2.5" fill="${C.white}"/>
      <circle cx="28" cy="-15" r="4" fill="${C.moon}"/>
    </g>
    ${arm('M64 214 C56 198 64 186 76 190 C82 194 80 206 78 216 Z')}
    ${arm('M156 214 C164 198 156 186 144 190 C138 194 140 206 142 216 Z')}
    ${head}${face('wink')}${clip}
    ${sparkle(178, 168, .9)}`,

  // "peace" sign next to the face
  peace: `
    ${ears(3)}
    ${body}
    ${arm('M68 200 C52 206 50 226 64 230 C76 232 82 218 80 206 Z')}
    ${raised}
    ${head}${face()}${clip}
    <g transform="translate(194 146) rotate(18)">
      <rect x="-12" y="-34" width="10" height="30" rx="5" fill="${C.fur}" ${S(3.5)}/>
      <rect x="2" y="-36" width="10" height="32" rx="5" fill="${C.fur}" ${S(3.5)}/>
      <ellipse cx="0" cy="0" rx="14" ry="11" fill="${C.fur}" ${S(3.5)}/>
    </g>
    ${sparkle(38, 70, .8)}${sparkle(30, 190, .6, C.rose2)}`,
};

const out = path.join(__dirname, '..', 'renderer', 'img', 'mascot');
fs.mkdirSync(out, { recursive: true });
for (const [name, inner] of Object.entries(poses)) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 260" role="img" aria-label="Luna, maskot Lunarbooth">${inner.replace(/\n\s*/g, '')}</svg>\n`;
  fs.writeFileSync(path.join(out, `luna-${name}.svg`), svg);
}
console.log('mascot written:', Object.keys(poses).map((n) => `luna-${n}.svg`).join(', '));
