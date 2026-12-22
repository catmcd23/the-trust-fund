// Original illustrations, drawn in code: an object for each player, the castle and the league towers.
// Objects only: no likenesses, photos, logos or show imagery.
import { PLAYERS } from './data.js';

const N = '#10163A', W = '#FFFFFF', F = '#F0663A';
const DRAW = {
  mic: `<g transform="rotate(35 60 35)"><rect x="52" y="30" width="16" height="42" rx="7" fill="${N}"/><circle cx="60" cy="16" r="17" fill="${N}"/><path d="M46 12h28M45 20h30" stroke="${W}" stroke-width="3"/></g>`,
  compass: `<circle cx="60" cy="35" r="32" fill="${N}"/><circle cx="60" cy="35" r="25" fill="none" stroke="${W}" stroke-width="2.5"/><path d="M74 21L65 40 46 49 55 30z" fill="${W}"/><path d="M74 21L65 40 55 30z" fill="${F}"/>`,
  peak: `<path d="M10 68L52 8 76 42 88 26 114 68z" fill="${N}"/><path d="M52 8L38 28l10-3 6 7 9-8z" fill="${W}"/>`,
  mask: `<path d="M20 12q40 14 80 0q4 46-22 48q-12 0-18-14q-6 14-18 14q-26-2-22-48z" fill="${N}"/><path d="M34 31q10-8 18 4q-12 6-18-4zM86 31q-10-8-18 4q12 6 18-4z" fill="${W}"/>`,
  note: `<path d="M48 54V12l40-8v42" fill="none" stroke="${N}" stroke-width="7" stroke-linejoin="round"/><path d="M48 24l40-8" stroke="${N}" stroke-width="7"/><ellipse cx="38" cy="55" rx="14" ry="10" fill="${N}"/><ellipse cx="78" cy="47" rx="14" ry="10" fill="${N}"/>`,
  lipstick: `<path d="M50 32V14q0-6 20-12v30z" fill="#D93A6B"/><rect x="47" y="30" width="26" height="12" fill="${W}"/><rect x="43" y="40" width="34" height="28" rx="4" fill="${N}"/>`,
  rose: `<path d="M60 40v30" stroke="${N}" stroke-width="5"/><path d="M60 60q18-2 22-14q-18 0-22 14z" fill="${N}"/><circle cx="60" cy="24" r="22" fill="#D93A6B"/><path d="M48 24a12 12 0 0 1 24 0a9 9 0 0 1-18 0a6 6 0 0 1 12 0" fill="none" stroke="${W}" stroke-width="3" stroke-linecap="round"/>`,
  football: `<g transform="rotate(-25 60 35)"><path d="M14 35Q60-12 106 35Q60 82 14 35z" fill="${N}"/><path d="M44 35h32M50 28v14M60 28v14M70 28v14" stroke="${W}" stroke-width="4" stroke-linecap="round"/></g>`,
  clapper: `<rect x="24" y="28" width="72" height="40" rx="5" fill="${N}"/><g transform="rotate(-12 24 26)"><rect x="24" y="12" width="72" height="14" rx="3" fill="${N}"/><path d="M34 26l8-14h10l-8 14zM58 26l8-14h10l-8 14z" fill="${W}"/></g>`,
  megaphone: `<path d="M24 26h20L86 6v58L44 44H24z" fill="${N}"/><path d="M34 44h14l5 22H40z" fill="${N}"/><path d="M95 22q10 13 0 26" fill="none" stroke="${W}" stroke-width="5" stroke-linecap="round"/>`,
  gem: `<path d="M36 6h48l18 22L60 68 18 28z" fill="${N}"/><path d="M36 6L46 28 60 6 74 28 84 6M18 28h84M46 28L60 68 74 28" fill="none" stroke="${W}" stroke-width="2.5" stroke-linejoin="round"/>`,
  candle: `<path d="M60 0c9 11 11 16 11 21a11 11 0 0 1-22 0c0-5 2-10 11-21z" fill="${W}"/><path d="M60 13c4 5 5 7 5 9a5 5 0 0 1-10 0c0-2 1-4 5-9z" fill="${F}"/><rect x="50" y="34" width="20" height="28" fill="${N}"/><rect x="40" y="61" width="40" height="7" rx="3.5" fill="${N}"/>`,
  flake: `<g stroke="${N}" stroke-width="6" stroke-linecap="round"><path d="M60 4v62M33 19.5l54 31M33 50.5l54-31"/></g><g stroke="${W}" stroke-width="3" stroke-linecap="round" fill="none"><path d="M52 10l8 7 8-7M52 60l8-7 8 7"/></g>`,
  needle: `<path d="M26 62L88 8" stroke="${N}" stroke-width="6" stroke-linecap="round"/><path d="M82 14C108 6 104 40 80 36S44 34 58 54 96 66 106 56" fill="none" stroke="${W}" stroke-width="3.5" stroke-linecap="round"/>`,
  star: `<path d="M60 2l9 22 24 2-18 16 6 24-21-13-21 13 6-24-18-16 24-2z" fill="${N}"/>`,
  key: `<circle cx="34" cy="35" r="16" fill="none" stroke="${N}" stroke-width="9"/><path d="M50 31h58v24h-9v-15h-9v11h-9v-11h-31z" fill="${N}"/>`,
  torch: `<path d="M60 0c11 10 17 17 17 26a17 17 0 0 1-34 0c0-9 6-16 17-26z" fill="${F}"/><path d="M60 16c5 5 7 8 7 12a7 7 0 0 1-14 0c0-4 2-7 7-12z" fill="${W}"/><path d="M44 36h32l-8 33H52z" fill="${N}"/>`,
  bolt: `<path d="M68 0L34 40h22l-6 30 36-42H64z" fill="${N}"/>`,
  dumbbell: `<path d="M40 35h40" stroke="${N}" stroke-width="9"/><rect x="28" y="10" width="14" height="50" rx="5" fill="${N}"/><rect x="78" y="10" width="14" height="50" rx="5" fill="${N}"/><rect x="16" y="20" width="10" height="30" rx="4" fill="${N}"/><rect x="94" y="20" width="10" height="30" rx="4" fill="${N}"/>`,
  phone: `<rect x="40" y="0" width="40" height="70" rx="8" fill="${N}"/><rect x="45" y="8" width="30" height="50" rx="2" fill="${W}"/><path d="M55 24v18l14-9z" fill="${F}"/>`,
  shades: `<path d="M10 22h100v8q-2 26-24 26-20 0-23-22h-6q-3 22-23 22-22 0-24-26z" fill="${N}"/><path d="M24 32q0 10 6 15M74 32q0 10 6 15" stroke="${W}" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  crown: `<path d="M24 58L16 14l24 20L60 4l20 30 24-20-8 44z" fill="${N}"/><circle cx="60" cy="44" r="6" fill="${F}"/><circle cx="38" cy="46" r="4" fill="${W}"/><circle cx="82" cy="46" r="4" fill="${W}"/>`,
  heart: `<path d="M60 68C14 36 26 4 44 4q12 0 16 14Q64 4 76 4c18 0 30 32-16 64z" fill="#D93A6B"/><path d="M36 20q2-8 9-8" stroke="${W}" stroke-width="4" stroke-linecap="round" fill="none"/>`,
};
const OBJECT = {
  'kristin-chenoweth': 'mic', 'dominic-monaghan': 'compass', 'chloe-kim': 'peak', 'casey-wilson': 'mask', 'cody-simpson': 'note',
  'bianca-del-rio': 'lipstick', 'joey-graziadei': 'rose', 'rashad-jennings': 'football', 'johnny-sibilly': 'clapper', 'iain-stirling': 'megaphone',
  'gizelle-bryant': 'gem', 'cynthia-bailey': 'candle', 'bronwyn-newport': 'flake', 'craig-conover': 'needle', 'whitney-leavitt': 'star',
  'taylor-hale': 'key', 'michele-fitzgerald': 'torch', 'q-burdette': 'bolt', 'rachel-robinson': 'dumbbell',
  'boman-martinez-reid': 'phone', 'emira-dspain': 'shades', 'jag-bains': 'crown', 'jana-craig': 'heart',
};
// Peach is kept for "you" and your captain, so players never use it.
const COLORS = ['#AAB8FF', '#F5C3E0', '#A9E3D3', '#FFE29A', '#9ADDF0'];
export const colorOf = (id) => COLORS[Math.max(0, PLAYERS.findIndex((p) => p.id === id)) % COLORS.length];

export const draw = (kind, cls = 'art') => `<svg class="${cls}" viewBox="0 0 120 70" aria-hidden="true">${DRAW[kind] || DRAW.star}</svg>`;
export const portrait = (id, cls = 'art') => draw(OBJECT[id], cls);
export const tile = (id, cls = '') => `<span class="tile ${cls}" style="background:${colorOf(id)}">${portrait(id)}</span>`;

const arch = (x, y, lit, w = 12, h = 20) => `<path d="M${x} ${y + h}v-${h - w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0v${h - w / 2}z" fill="${lit ? '#FFB08A' : '#2B3A86'}"/>`;

// One window per player. Each player always has the same window.
const WINDOWS = [
  ...[112, 150, 188].flatMap((y) => [62, 96].map((x) => [x, y])),
  ...[62, 92, 122].map((y) => [188, y]),
  ...[165, 203].flatMap((y) => [142, 170, 206, 234].map((x) => [x, y])),
  ...[112, 150, 188].flatMap((y) => [282, 316].map((x) => [x, y])),
];
export function castleArt(isIn, hills = true) {
  const lit = PLAYERS.filter((p) => isIn(p.id)).length;
  // Step through the windows so players from one tier aren't all in one corner.
  const wins = PLAYERS.map((p, i) => arch(...WINDOWS[(i * 7) % WINDOWS.length], isIn(p.id))).join('');
  return `<svg class="castle" viewBox="0 0 390 250" role="img" aria-label="A castle with ${lit} of ${PLAYERS.length} windows lit">
    <circle cx="318" cy="52" r="34" fill="#FFB08A"/>${hills ? '<path d="M0 200l60-50 60 40 130-50 140 60v50H0z" fill="#26337A"/>' : ''}
    <g fill="${N}"><path d="M40 250V88h14v10h16V88h14v10h16V88h14v10h16v52h35V48L194 6l29 42v102h37V98h16V88h14v10h16V88h14v10h16V88h14v162z"/><path d="M0 251v-13q190-22 390 0v13z"/></g>${wins}</svg>`;
}

// A league tower: height is points, lit windows are players still in.
export function towerArt(h, alive, me) {
  const body = me ? '#FFB08A' : '#4A5CB8', dark = me ? N : '#26337A', lit = me ? W : '#FFB08A';
  const wins = [[18, 30], [44, 30], [18, 62], [44, 62], [31, 94]].map(([x, y], i) =>
    `<path d="M${x} ${y + 20}v-13a5.5 5.5 0 0 1 11 0v13z" fill="${i < alive ? lit : dark}"/>`).join('');
  return `<svg viewBox="0 0 74 ${h}" style="height:${h}px" preserveAspectRatio="none" aria-hidden="true"><path d="M0 ${h}V0h14v9h16V0h14v9h16V0h14v${h}z" fill="${body}"/>${h > 40 ? wins : ''}</svg>`;
}

export const heroArt = `<svg class="hero-art" viewBox="0 40 390 566" aria-hidden="true">
  <rect y="40" width="390" height="566" fill="#33439A"/><circle cx="282" cy="350" r="118" fill="#4A5CB8"/><circle cx="282" cy="350" r="82" fill="#FFB08A"/>
  <g fill="#E6EBFF"><circle cx="40" cy="330" r="1.8"/><circle cx="96" cy="372" r="1.5"/><circle cx="140" cy="318" r="2"/><circle cx="64" cy="420" r="1.5"/><circle cx="362" cy="216" r="1.8"/></g>
  <path d="M0 500l70-60 60 42 80-62 80 60 100-50v210H0z" fill="#26337A"/><path d="M0 560l90-50 90 38 120-48 90 45v115H0z" fill="#1C2762"/>
  <g fill="${N}"><path d="M150 610V470h10v-10h8v10h8v-10h8v10h8v-10h8v10h10v40h26v-60l22-42 22 42v60h22v-38h8v-10h8v10h8v-10h8v10h8v-10h8v10h6v128z"/><path d="M0 612v-8q210-18 390 0v8z"/></g>
  <g fill="#FFB08A"><path d="M253 472v-12a6 6 0 0 1 12 0v12zM172 512v-10a5 5 0 0 1 10 0v10zM318 510v-10a5 5 0 0 1 10 0v10z"/></g></svg>`;

export const ridgeArt = `<svg class="ridge" viewBox="0 0 390 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 60V38l60-22 60 20 50-14V10h7V3h6v7h7V3h6v7h7v14l70 14 57-28 60 24v26z" fill="${N}"/><path d="M183 26v-6a4 4 0 0 1 8 0v6z" fill="#FFB08A"/></svg>`;
