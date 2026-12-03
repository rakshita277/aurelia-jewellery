'use strict';
/**
 * Generates all demo artwork (product photos, category tiles, hero banners) as SVG files.
 * Run with: npm run images
 * Every product gets three views: studio shot, close-up detail and a velvet-lined display shot.
 */
const fs = require('fs');
const path = require('path');
const { categories, products } = require('../server/seed-data');

const OUT = path.join(__dirname, '..', 'public', 'images');

/* ---------- palette & shared defs ---------- */

const METALS = {
  gold: ['#fff4c9', '#ecc96e', '#c19234', '#8a6417'],
  rose: ['#ffe6da', '#f2b9a1', '#c98269', '#8e5444'],
  silver: ['#ffffff', '#dfe3e9', '#a3aab6', '#6f7683'],
  plat: ['#ffffff', '#e9edf3', '#b9c1cd', '#8791a0'],
};

const DEFS = `<defs>
${Object.entries(METALS).map(([k, [a, b, c, d]]) =>
  `<linearGradient id="m-${k}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="600" y2="600"><stop offset="0" stop-color="${a}"/><stop offset=".3" stop-color="${b}"/><stop offset=".62" stop-color="${c}"/><stop offset="1" stop-color="${d}"/></linearGradient>`).join('\n')}
<radialGradient id="gemball" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#e3f1ff"/><stop offset="1" stop-color="#8dbbe6"/></radialGradient>
<filter id="drop" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="10" stdDeviation="9" flood-color="#000" flood-opacity=".28"/></filter>
</defs>`;

/* ---------- helpers ---------- */

const f = (n) => Math.round(n * 10) / 10;
const onEllipse = (cx, cy, rx, ry, deg) => {
  const r = (deg * Math.PI) / 180;
  return [cx + rx * Math.cos(r), cy + ry * Math.sin(r)];
};
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
};

const sparkle = (x, y, r, fill = '#fff', op = 1) =>
  `<path d="M${f(x)} ${f(y - r)}Q${f(x)} ${f(y)} ${f(x + r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y + r)}Q${f(x)} ${f(y)} ${f(x - r)} ${f(y)}Q${f(x)} ${f(y)} ${f(x)} ${f(y - r)}Z" fill="${fill}" opacity="${op}"/>`;

function gem(cx, cy, s) {
  const P = ([x, y]) => `${f(cx + x * s)},${f(cy + y * s)}`;
  const A = [-1, -0.25], B = [1, -0.25], C = [-0.62, -0.75], D = [0.62, -0.75];
  const E = [-0.3, -0.25], F = [0.3, -0.25], M = [0, -0.25], T = [0, 1];
  const poly = (pts, fill) =>
    `<polygon points="${pts.map(P).join(' ')}" fill="${fill}" stroke="#fff" stroke-opacity=".9" stroke-width="${Math.max(0.8, s * 0.025)}" stroke-linejoin="round"/>`;
  return (
    `<polygon points="${[A, C, D, B, T].map(P).join(' ')}" fill="#5f84ab" fill-opacity=".45" stroke="#5f84ab" stroke-opacity=".6" stroke-width="${Math.max(1.5, s * 0.05)}" stroke-linejoin="round"/>` +
    poly([C, D, F, E], '#ffffff') + poly([A, C, E], '#cfe5fb') + poly([B, D, F], '#eaf5ff') +
    poly([A, E, T], '#8fbfe8') + poly([E, M, T], '#d6ebfc') + poly([M, F, T], '#b4d8f4') + poly([F, B, T], '#7fb1de') +
    sparkle(cx - 0.4 * s, cy - 0.52 * s, s * 0.3)
  );
}

function smallGem(x, y, r, bezel = 'plat') {
  return (
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r + 1.8)}" fill="url(#m-${bezel})" stroke="#5f6b7a" stroke-opacity=".35" stroke-width="1"/>` +
    `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="url(#gemball)" stroke="#fff" stroke-opacity=".9" stroke-width="1"/>` +
    `<circle cx="${f(x - r * 0.3)}" cy="${f(y - r * 0.3)}" r="${f(r * 0.28)}" fill="#fff" opacity=".95"/>`
  );
}

const chainStroke = (d, a, w, dash) => {
  const dk = METALS[a.metal][3];
  return (
    `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linecap="round" transform="translate(0 5)"/>` +
    `<path d="${d}" fill="none" stroke="url(#m-${a.metal})" stroke-width="${w}" stroke-dasharray="${dash}" stroke-linecap="round"/>` +
    `<path d="${d}" fill="none" stroke="${dk}" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="${dash}" stroke-linecap="round" transform="translate(0 ${w / 2 - 1})"/>` +
    `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2.5" stroke-dasharray="${dash}" stroke-linecap="round" transform="translate(0 ${-w / 2 + 2})"/>`
  );
};

/* ---------- pendants ---------- */

function pendantShape(type, cx, cy, R, a) {
  const m = `url(#m-${a.metal})`;
  const dk = METALS[a.metal][3];
  const lt = METALS[a.metal][0];
  let s = '';
  switch (type) {
    case 'coin': {
      s += `<circle cx="${cx}" cy="${cy + 4}" r="${R}" fill="#000" opacity=".15"/>`;
      s += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${m}" stroke="${dk}" stroke-opacity=".55" stroke-width="2"/>`;
      s += `<circle cx="${cx}" cy="${cy}" r="${f(R * 0.84)}" fill="none" stroke="${dk}" stroke-opacity=".5" stroke-width="2" stroke-dasharray="1.5 5" stroke-linecap="round"/>`;
      for (let i = 0; i < 8; i++) {
        s += `<ellipse cx="${cx}" cy="${f(cy - R * 0.38)}" rx="${f(R * 0.14)}" ry="${f(R * 0.3)}" transform="rotate(${i * 45} ${cx} ${cy})" fill="${lt}" fill-opacity=".85" stroke="${dk}" stroke-opacity=".45" stroke-width="1"/>`;
      }
      s += `<circle cx="${cx}" cy="${cy}" r="${f(R * 0.16)}" fill="${m}" stroke="${dk}" stroke-opacity=".6" stroke-width="1.5"/>`;
      break;
    }
    case 'drop': {
      const d = `M${cx} ${f(cy - R * 1.15)} C${f(cx + R * 0.95)} ${f(cy - R * 0.1)} ${f(cx + R * 0.85)} ${f(cy + R * 1.15)} ${cx} ${f(cy + R * 1.2)} C${f(cx - R * 0.85)} ${f(cy + R * 1.15)} ${f(cx - R * 0.95)} ${f(cy - R * 0.1)} ${cx} ${f(cy - R * 1.15)}Z`;
      s += `<path d="${d}" fill="#000" opacity=".15" transform="translate(0 5)"/>`;
      s += `<path d="${d}" fill="${m}" stroke="${dk}" stroke-opacity=".55" stroke-width="2"/>`;
      s += `<path d="${d}" fill="none" stroke="${dk}" stroke-opacity=".4" stroke-width="2" stroke-dasharray="1.5 5" stroke-linecap="round" transform="translate(${cx} ${cy}) scale(.82) translate(${-cx} ${-cy})"/>`;
      for (let i = -2; i <= 2; i++) {
        s += `<ellipse cx="${f(cx + i * R * 0.22)}" cy="${f(cy + R * 0.12 - Math.abs(i) * R * 0.05)}" rx="${f(R * 0.09)}" ry="${f(R * 0.3)}" transform="rotate(${i * 16} ${f(cx + i * R * 0.22)} ${f(cy + R * 0.5)})" fill="${lt}" fill-opacity=".9" stroke="${dk}" stroke-opacity=".5" stroke-width="1"/>`;
      }
      s += `<circle cx="${cx}" cy="${f(cy + R * 0.5)}" r="${f(R * 0.16)}" fill="#2a8c85" stroke="${dk}" stroke-opacity=".6" stroke-width="1.5"/>`;
      break;
    }
    case 'heart': {
      const d = `M${cx} ${f(cy + R * 0.95)} C${f(cx - R * 1.6)} ${f(cy - R * 0.2)} ${f(cx - R * 0.7)} ${f(cy - R * 1.15)} ${cx} ${f(cy - R * 0.35)} C${f(cx + R * 0.7)} ${f(cy - R * 1.15)} ${f(cx + R * 1.6)} ${f(cy - R * 0.2)} ${cx} ${f(cy + R * 0.95)}Z`;
      s += `<path d="${d}" fill="${m}" stroke="${dk}" stroke-opacity=".55" stroke-width="2"/>`;
      break;
    }
    case 'gem': {
      s += `<circle cx="${cx}" cy="${cy + 4}" r="${f(R * 1.08)}" fill="#000" opacity=".15"/>`;
      s += `<circle cx="${cx}" cy="${cy}" r="${f(R * 1.08)}" fill="${m}" stroke="${dk}" stroke-opacity=".5" stroke-width="2"/>`;
      s += gem(cx, f(cy - R * 0.08), R * 0.86);
      break;
    }
    case 'cluster': {
      s += `<circle cx="${cx}" cy="${cy + 4}" r="${f(R * 1.05)}" fill="#000" opacity=".12"/>`;
      for (let i = 0; i < 6; i++) {
        const [x, y] = onEllipse(cx, cy, R * 0.62, R * 0.62, i * 60 - 90);
        s += smallGem(x, y, R * 0.36, a.metal);
      }
      s += smallGem(cx, cy, R * 0.4, a.metal);
      break;
    }
    default:
  }
  return s;
}

/* ---------- pieces (all drawn in a 600 x 600 box) ---------- */

function ring(a) {
  const m = `url(#m-${a.metal})`;
  const dk = METALS[a.metal][3];
  const cx = 300, cy = 392, rx = 132, ry = 142;
  const bw = a.style === 'eternity' ? 36 : a.style === 'signet' ? 38 : 26;
  let s = '';
  s += `<ellipse cx="${cx}" cy="${cy + 8}" rx="${rx}" ry="${ry}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="${bw + 4}"/>`;
  s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${m}" stroke-width="${bw}"/>`;
  const [h1x, h1y] = onEllipse(cx, cy, rx - 4, ry - 4, 196);
  const [h2x, h2y] = onEllipse(cx, cy, rx - 4, ry - 4, 252);
  s += `<path d="M${f(h1x)} ${f(h1y)} A${rx - 4} ${ry - 4} 0 0 1 ${f(h2x)} ${f(h2y)}" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="4" stroke-linecap="round"/>`;
  s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx - bw / 2 + 3}" ry="${ry - bw / 2 + 3}" fill="none" stroke="${dk}" stroke-opacity=".3" stroke-width="2"/>`;

  if (a.style === 'band') {
    s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${dk}" stroke-opacity=".4" stroke-width="2.5" stroke-dasharray="1 9" stroke-linecap="round"/>`;
  } else if (a.style === 'signet') {
    const y0 = cy - ry - 36;
    s += `<rect x="${cx - 70}" y="${y0 + 6}" width="140" height="104" rx="26" fill="#000" opacity=".15"/>`;
    s += `<rect x="${cx - 70}" y="${y0}" width="140" height="104" rx="26" fill="${m}" stroke="${dk}" stroke-opacity=".5" stroke-width="2"/>`;
    s += `<rect x="${cx - 56}" y="${y0 + 14}" width="112" height="76" rx="18" fill="none" stroke="${dk}" stroke-opacity=".45" stroke-width="2"/>`;
    s += `<text x="${cx}" y="${y0 + 66}" text-anchor="middle" font-family="Georgia, serif" font-size="52" font-style="italic" fill="${dk}" fill-opacity=".6">A</text>`;
  } else if (a.style === 'solitaire') {
    s += `<path d="M${cx - 44} 214 L${cx + 44} 214 L${cx + 26} 262 L${cx - 26} 262Z" fill="${m}" stroke="${dk}" stroke-opacity=".5" stroke-width="2"/>`;
    s += gem(cx, 206, 54);
  } else if (a.style === 'halo') {
    s += `<circle cx="${cx}" cy="204" r="84" fill="#000" opacity=".12" transform="translate(0 6)"/>`;
    s += `<circle cx="${cx}" cy="204" r="84" fill="${m}" stroke="${dk}" stroke-opacity=".5" stroke-width="2"/>`;
    for (let i = 0; i < 12; i++) {
      const [x, y] = onEllipse(cx, 204, 68, 68, i * 30);
      s += smallGem(x, y, 9);
    }
    s += gem(cx, 198, 46);
  } else if (a.style === 'eternity') {
    for (let i = 0; i < 24; i++) {
      const [x, y] = onEllipse(cx, cy, rx, ry, i * 15 + 7);
      s += smallGem(x, y, 11);
    }
  }
  return s;
}

function necklace(a) {
  const layers = a.layers || 1;
  let s = '';
  const strands = [
    { p: [[110, 118], [140, 480], [460, 480], [490, 118]], w: 14, dash: '17 5' },
  ];
  if (layers > 1) strands.unshift({ p: [[140, 112], [170, 385], [430, 385], [460, 112]], w: 9, dash: '10 4' });
  const main = strands[strands.length - 1];
  for (const st of strands) {
    const [p0, p1, p2, p3] = st.p;
    s += chainStroke(`M${p0} C${p1} ${p2} ${p3}`, a, st.w, st.dash);
  }
  const bottom = bez(...main.p, 0.5);
  const R = a.pendant === 'coin' ? 62 : 58;
  const by = bottom[1] + 3;
  s += `<circle cx="300" cy="${f(by + 8)}" r="9" fill="none" stroke="url(#m-${a.metal})" stroke-width="5"/>`;
  s += pendantShape(a.pendant, 300, f(by + 17 + R), R, a);
  return s;
}

function pendant(a) {
  let s = '';
  s += chainStroke('M150 40 L300 200', a, 9, '12 4');
  s += chainStroke('M450 40 L300 200', a, 9, '12 4');
  s += `<circle cx="300" cy="212" r="12" fill="none" stroke="url(#m-${a.metal})" stroke-width="6"/>`;
  s += pendantShape(a.pendant, 300, 340, 100, a);
  return s;
}

function earrings(a) {
  const m = `url(#m-${a.metal})`;
  const dk = METALS[a.metal][3];
  const lt = METALS[a.metal][0];
  let s = '';
  for (const x of [200, 400]) {
    switch (a.style) {
      case 'stud': {
        s += `<circle cx="${x}" cy="306" r="64" fill="#000" opacity=".14"/>`;
        s += `<circle cx="${x}" cy="300" r="64" fill="${m}" stroke="${dk}" stroke-opacity=".5" stroke-width="2"/>`;
        s += `<circle cx="${x}" cy="300" r="48" fill="none" stroke="${dk}" stroke-opacity=".45" stroke-width="2" stroke-dasharray="1.5 6" stroke-linecap="round"/>`;
        if (a.gem) {
          s += gem(x, 296, 34);
        } else {
          for (let i = 0; i < 8; i++) {
            s += `<ellipse cx="${x}" cy="${300 - 24}" rx="9" ry="19" transform="rotate(${i * 45} ${x} 300)" fill="${lt}" fill-opacity=".85" stroke="${dk}" stroke-opacity=".45" stroke-width="1"/>`;
          }
          s += `<circle cx="${x}" cy="300" r="10" fill="${m}" stroke="${dk}" stroke-opacity=".6" stroke-width="1.5"/>`;
        }
        break;
      }
      case 'drop': {
        s += `<path d="M${x - 14} 150 C${x - 14} 100 ${x + 24} 100 ${x + 24} 150 L${x + 24} 200" fill="none" stroke="${m}" stroke-width="6" stroke-linecap="round"/>`;
        s += `<circle cx="${x + 5}" cy="226" r="20" fill="${m}" stroke="${dk}" stroke-opacity=".5" stroke-width="2"/>`;
        s += `<circle cx="${x + 5}" cy="226" r="7" fill="url(#gemball)" stroke="#fff"/>`;
        s += `<rect x="${x + 1}" y="244" width="8" height="26" fill="${m}"/>`;
        s += gem(x + 5, 338, 62);
        break;
      }
      case 'jhumka': {
        s += `<circle cx="${x}" cy="150" r="30" fill="${m}" stroke="${dk}" stroke-opacity=".5" stroke-width="2"/>`;
        s += `<circle cx="${x}" cy="150" r="11" fill="${lt}" fill-opacity=".85" stroke="${dk}" stroke-opacity=".5"/>`;
        s += `<rect x="${x - 5}" y="178" width="10" height="44" fill="${m}"/>`;
        s += `<path d="M${x - 68} 336 A68 112 0 0 1 ${x + 68} 336Z" fill="#000" opacity=".14" transform="translate(0 6)"/>`;
        s += `<path d="M${x - 68} 336 A68 112 0 0 1 ${x + 68} 336Z" fill="${m}" stroke="${dk}" stroke-opacity=".55" stroke-width="2"/>`;
        for (const k of [0.72, 0.44]) {
          s += `<path d="M${f(x - 68 * k)} 336 A${f(68 * k)} ${f(112 * k)} 0 0 1 ${f(x + 68 * k)} 336" fill="none" stroke="${dk}" stroke-opacity=".4" stroke-width="2"/>`;
        }
        for (let i = -2; i <= 2; i++) {
          s += `<line x1="${x}" y1="236" x2="${x + i * 26}" y2="332" stroke="${dk}" stroke-opacity=".3" stroke-width="1.5"/>`;
        }
        s += `<circle cx="${x}" cy="262" r="8" fill="${lt}" fill-opacity=".9" stroke="${dk}" stroke-opacity=".5"/>`;
        for (let i = 0; i < 7; i++) {
          const bx = x - 57 + i * 19;
          s += `<circle cx="${bx}" cy="352" r="9.5" fill="${m}" stroke="${dk}" stroke-opacity=".55" stroke-width="1.5"/>`;
          s += `<circle cx="${bx - 3}" cy="349" r="3" fill="#fff" opacity=".7"/>`;
          if (i % 2 === 0) s += `<circle cx="${bx}" cy="376" r="5.5" fill="${m}" stroke="${dk}" stroke-opacity=".55" stroke-width="1.2"/>`;
        }
        break;
      }
      case 'hoop': {
        const r = 84, cy = 296;
        s += `<circle cx="${x}" cy="${cy + 6}" r="${r}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="16"/>`;
        s += `<circle cx="${x}" cy="${cy}" r="${r}" fill="none" stroke="${m}" stroke-width="16"/>`;
        const [a1x, a1y] = onEllipse(x, cy, r - 3, r - 3, 200);
        const [a2x, a2y] = onEllipse(x, cy, r - 3, r - 3, 250);
        s += `<path d="M${f(a1x)} ${f(a1y)} A${r - 3} ${r - 3} 0 0 1 ${f(a2x)} ${f(a2y)}" fill="none" stroke="#fff" stroke-opacity=".65" stroke-width="3" stroke-linecap="round"/>`;
        if (a.gem) {
          for (let i = 0; i < 9; i++) {
            const [gx, gy] = onEllipse(x, cy, r, r, 20 + i * 17.5);
            s += smallGem(gx, gy, 6.5, a.metal);
          }
        }
        break;
      }
      default:
    }
  }
  return s;
}

function bangle(a) {
  const m = `url(#m-${a.metal})`;
  const dk = METALS[a.metal][3];
  const cx = 300, cy = 320, rx = 215, ry = 108;
  const w = a.pattern === 'gems' ? 30 : 42;
  let s = '';
  s += `<ellipse cx="${cx}" cy="${cy + 12}" rx="${rx}" ry="${ry}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="${w + 4}"/>`;
  s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="${m}" stroke-width="${w}"/>`;
  s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx - w / 2 + 2}" ry="${ry - w / 2 + 2}" fill="none" stroke="${dk}" stroke-opacity=".35" stroke-width="3"/>`;
  s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx + w / 2 - 3}" ry="${ry + w / 2 - 3}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3"/>`;
  if (a.pattern === 'kada') {
    for (const off of [-9, 9]) {
      s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx + off}" ry="${ry + off * 0.5}" fill="none" stroke="${dk}" stroke-opacity=".4" stroke-width="2"/>`;
    }
    s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="2" stroke-dasharray="1 10" stroke-linecap="round"/>`;
  } else if (a.pattern === 'hammered') {
    const rand = rng(hash('hammered' + a.metal));
    for (let i = 0; i < 90; i++) {
      const [x, y] = onEllipse(cx, cy, rx + (rand() - 0.5) * (w - 12), ry + (rand() - 0.5) * (w - 12), rand() * 360);
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.5 + rand() * 4)}" fill="${rand() > 0.5 ? '#fff' : dk}" opacity="${f(0.25 + rand() * 0.25)}"/>`;
    }
  } else if (a.pattern === 'gems') {
    for (let i = 0; i < 24; i++) {
      const [x, y] = onEllipse(cx, cy, rx, ry, i * 15 + 4);
      s += smallGem(x, y, 10.5, a.metal);
    }
  }
  return s;
}

function bracelet(a) {
  const cx = 300, cy = 316, rx = 196, ry = 92;
  let s = '';
  const path = `M${cx - rx} ${cy} A${rx} ${ry} 0 1 1 ${cx + rx} ${cy} A${rx} ${ry} 0 1 1 ${cx - rx} ${cy}Z`;
  if (a.style === 'link') {
    s += chainStroke(path, a, 38, '44 10');
  } else if (a.style === 'charm') {
    s += chainStroke(path, a, 14, '16 5');
    const charms = [['heart', 62], ['coin', 90], ['drop', 118]];
    for (const [type, deg] of charms) {
      const [x, y] = onEllipse(cx, cy, rx, ry, deg);
      s += `<circle cx="${f(x)}" cy="${f(y + 6)}" r="6" fill="none" stroke="url(#m-${a.metal})" stroke-width="3"/>`;
      s += pendantShape(type, f(x), f(y + 38), 24, a);
    }
  } else if (a.style === 'tennis') {
    s += `<ellipse cx="${cx}" cy="${cy + 8}" rx="${rx}" ry="${ry}" fill="none" stroke="#000" stroke-opacity=".14" stroke-width="30"/>`;
    s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="url(#m-${a.metal})" stroke-width="24"/>`;
    for (let i = 0; i < 36; i++) {
      const [x, y] = onEllipse(cx, cy, rx, ry, i * 10 + 3);
      s += smallGem(x, y, 8.5, a.metal);
    }
  }
  return s;
}

function anklet(a) {
  const p = [[70, 170], [150, 480], [450, 480], [530, 170]];
  let s = chainStroke(`M${p[0]} C${p[1]} ${p[2]} ${p[3]}`, a, 9, '13 4');
  const m = `url(#m-${a.metal})`;
  const dk = METALS[a.metal][3];
  for (let i = 0; i < 9; i++) {
    const t = 0.14 + i * 0.09;
    const [x, y] = bez(...p, t);
    s += `<circle cx="${f(x)}" cy="${f(y + 10)}" r="5" fill="none" stroke="${m}" stroke-width="3"/>`;
    s += `<circle cx="${f(x)}" cy="${f(y + 34)}" r="19" fill="#000" opacity=".14" transform="translate(0 4)"/>`;
    s += `<circle cx="${f(x)}" cy="${f(y + 34)}" r="19" fill="${m}" stroke="${dk}" stroke-opacity=".55" stroke-width="2"/>`;
    s += `<line x1="${f(x - 14)}" y1="${f(y + 38)}" x2="${f(x + 14)}" y2="${f(y + 38)}" stroke="${dk}" stroke-opacity=".6" stroke-width="2.5" stroke-linecap="round"/>`;
    s += `<circle cx="${f(x - 6)}" cy="${f(y + 27)}" r="4" fill="#fff" opacity=".7"/>`;
  }
  return s;
}

function chain(a) {
  const p = [[100, 90], [120, 560], [480, 560], [500, 90]];
  const dash = a.style === 'rope' ? '7 2.5' : '30 8';
  const w = a.style === 'rope' ? 17 : 13;
  return chainStroke(`M${p[0]} C${p[1]} ${p[2]} ${p[3]}`, a, w, dash) +
    `<circle cx="100" cy="90" r="9" fill="url(#m-${a.metal})"/><circle cx="500" cy="90" r="9" fill="url(#m-${a.metal})"/>`;
}

const PIECES = { ring, necklace, pendant, earrings, bangle, bracelet, anklet, chain };
const FOCUS = {
  ring: [300, 235, 1.7], necklace: [300, 440, 1.55], pendant: [300, 330, 1.6], earrings: [200, 290, 1.9],
  bangle: [300, 395, 1.5], bracelet: [300, 395, 1.5], anklet: [300, 400, 1.5], chain: [300, 430, 1.6],
};
const drawPiece = (a) => PIECES[a.kind](a);

/* ---------- compositions ---------- */

const BG = {
  gold: ['#efece4', '#d6cfbd'],
  rose: ['#f4e4de', '#dfc5bb'],
  silver: ['#c9d2de', '#8c9bb0'],
  plat: ['#c9d2de', '#8c9bb0'],
};
const SPARKLES = [[110, 120, 22], [490, 150, 16], [90, 470, 14], [520, 450, 24], [300, 70, 12]];

const svgOpen = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`;
const linGrad = (id, a, b, vertical = true) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 1}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

function productImage(art, variant) {
  const [fx, fy, z] = FOCUS[art.kind];
  const piece = drawPiece(art);
  const sparkles = art.gem || art.metal === 'plat';
  let bg, body;

  if (variant === 1) {
    const [c1, c2] = BG[art.metal];
    bg = `${linGrad('bg', c1, c2)}<radialGradient id="spot" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
    body = `<rect width="600" height="600" fill="url(#bg)"/><rect width="600" height="600" fill="url(#spot)"/>` +
      `<g filter="url(#drop)">${piece}</g>` +
      (sparkles ? SPARKLES.map(([x, y, r]) => sparkle(x, y, r, '#fff', 0.95)).join('') : '');
  } else if (variant === 2) {
    bg = `${linGrad('bg', '#dbe8e4', '#a9c4bd')}<radialGradient id="spot" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
    body = `<rect width="600" height="600" fill="url(#bg)"/><rect width="600" height="600" fill="url(#spot)"/>` +
      `<g transform="translate(300 300) scale(${z}) translate(${-fx} ${-fy})" filter="url(#drop)">${piece}</g>`;
  } else {
    bg = `<radialGradient id="bg" cx=".5" cy=".45" r=".75"><stop offset="0" stop-color="#17635d"/><stop offset=".6" stop-color="#0b3a36"/><stop offset="1" stop-color="#051f1d"/></radialGradient>`;
    body = `<rect width="600" height="600" fill="url(#bg)"/>` +
      `<ellipse cx="300" cy="545" rx="230" ry="26" fill="#000" opacity=".35"/>` +
      `<g transform="translate(300 300) rotate(-5) scale(.94) translate(-300 -300)" filter="url(#drop)">${piece}</g>` +
      SPARKLES.map(([x, y, r]) => sparkle(x, y, r * 0.9, '#fff3c4', 0.8)).join('');
  }
  return `${svgOpen(600, 600)}${DEFS}<defs>${bg}</defs>${body}</svg>\n`;
}

function bokeh(seed, w, h, color, n = 26) {
  const rand = rng(seed);
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<circle cx="${f(rand() * w)}" cy="${f(rand() * h)}" r="${f(6 + rand() * 38)}" fill="${color}" opacity="${f(0.03 + rand() * 0.08)}"/>`;
  }
  return s;
}

function composition(w, h, bgStops, items, { seed, glow, spark }) {
  const place = ({ art, x, y, s = 1, r = 0 }) =>
    `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s}) translate(-300 -300)" filter="url(#drop)">${drawPiece(art)}</g>`;
  const rand = rng(seed + 11);
  let sp = '';
  for (let i = 0; i < 16; i++) sp += sparkle(rand() * w, rand() * h, 8 + rand() * 20, spark, 0.35 + rand() * 0.5);
  return `${svgOpen(w, h)}${DEFS}<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bgStops[0]}"/><stop offset="1" stop-color="${bgStops[1]}"/></linearGradient>` +
    `<radialGradient id="glow" cx=".7" cy=".5" r=".5"><stop offset="0" stop-color="${glow}" stop-opacity=".55"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs>` +
    `<rect width="${w}" height="${h}" fill="url(#bg)"/><rect width="${w}" height="${h}" fill="url(#glow)"/>` +
    bokeh(seed, w, h, spark) + items.map(place).join('') + sp + '</svg>\n';
}

const BANNERS = {
  gold: {
    stops: ['#0f4d47', '#062a27'], glow: '#d9a93e', spark: '#ffe9a8', seed: 3,
    items: [
      { art: { kind: 'necklace', metal: 'gold', pendant: 'coin', layers: 2 }, x: 1090, y: 335, s: 1.0 },
      { art: { kind: 'earrings', metal: 'gold', style: 'jhumka' }, x: 1405, y: 360, s: 0.66, r: 8 },
    ],
  },
  silver: {
    stops: ['#243a5e', '#0d1a2f'], glow: '#9db8e0', spark: '#ffffff', seed: 5,
    items: [
      { art: { kind: 'bangle', metal: 'silver', pattern: 'hammered' }, x: 1080, y: 330, s: 0.98 },
      { art: { kind: 'anklet', metal: 'silver' }, x: 1450, y: 290, s: 0.62, r: -10 },
      { art: { kind: 'earrings', metal: 'silver', style: 'hoop' }, x: 1380, y: 520, s: 0.5, r: 6 },
    ],
  },
  diamond: {
    stops: ['#47194f', '#170a20'], glow: '#d9a7ff', spark: '#ffffff', seed: 9,
    items: [
      { art: { kind: 'ring', metal: 'plat', style: 'halo', gem: true }, x: 1100, y: 335, s: 1.02 },
      { art: { kind: 'earrings', metal: 'plat', style: 'stud', gem: true }, x: 1450, y: 250, s: 0.5, r: 6 },
      { art: { kind: 'bracelet', metal: 'plat', style: 'tennis', gem: true }, x: 1400, y: 500, s: 0.48, r: -12 },
    ],
  },
};

const TILES = {
  gold: { art: { kind: 'necklace', metal: 'gold', pendant: 'coin', layers: 2 }, s: 1.15, y: 520 },
  silver: { art: { kind: 'bangle', metal: 'silver', pattern: 'hammered' }, s: 1.3, y: 500 },
  diamond: { art: { kind: 'ring', metal: 'plat', style: 'halo', gem: true }, s: 1.35, y: 500 },
};

/* ---------- write files ---------- */

function write(rel, content) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

let count = 0;
for (const p of products) {
  for (let v = 1; v <= 3; v++) {
    write(`products/${p.slug}-${v}.svg`, productImage(p.art, v));
    count++;
  }
}
for (const [slug, b] of Object.entries(BANNERS)) {
  write(`banners/${slug}.svg`, composition(1600, 640, b.stops, b.items, b));
  const t = TILES[slug];
  write(`categories/${slug}.svg`, composition(800, 1000, b.stops, [{ art: t.art, x: 400, y: t.y, s: t.s }], b));
  count += 2;
}
console.log(`Generated ${count} SVG images in ${path.relative(process.cwd(), OUT)}/ (${categories.length} categories, ${products.length} products)`);
