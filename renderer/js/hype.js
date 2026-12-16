// "Hype" words: playful random phrases that pop on screen while the guest is being photographed/recorded.
// Every session draws its own shuffled order (no repeats inside a session, different start each session).
import { h } from './ui.js';

export const DEFAULT_HYPE = {
  // shown while recording (boomerang / video), changing quickly
  record: ['Gerak terus!', 'Keren!', 'Lebih seru!', 'Goyang dikit!', 'Lompat!', 'Yeay!', 'Heboh!', 'Lagi, lagi!', 'Mantap!', 'Wuih!',
    'Gaya bebas!', 'Tos dulu!', 'Semangat!', 'Asyik!', 'Pecah!', 'Joget!', 'Lambaikan tangan!', 'Kompak!'],
  // shown right after each photo
  photo: ['Keren!', 'Cakep banget!', 'Kece abis!', 'Mantul!', 'Wow!', 'Gaya lagi!', 'Lebih seru!', 'Fotogenik!', 'Juara!', 'Mantap!',
    'Senyum maut!', 'Bintang!', 'Ciamik!', 'Top banget!', 'Estetik!', 'Pose andalan!', 'Kompak banget!', 'Uhuy!'],
};
const EMOJI = ['✨', '🔥', '🎉', '💥', '⭐', '😎', '🙌', '💖', '🤩', '⚡', '🥳', '📸'];
const COLORS = ['#fde68a', '#fb7185', '#ffffff', '#a7f3d0', '#c4b5fd', '#fdba74'];

const shuffle = (a) => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let lastFirst = '';
/** A per-session deck: next() never repeats until the list is exhausted, and starts differently from the last session. */
export function createHypeDeck(ev) {
  const cap = ev.capture || {};
  const custom = (cap.hypeWords || []).map((s) => String(s).trim()).filter(Boolean);
  const pools = {
    record: custom.length ? custom : DEFAULT_HYPE.record,
    photo: custom.length ? custom : DEFAULT_HYPE.photo,
  };
  const decks = {};
  const next = (kind) => {
    if (!decks[kind]?.length) {
      decks[kind] = shuffle(pools[kind]);
      if (decks[kind].length > 1 && decks[kind][0] === lastFirst) decks[kind].push(decks[kind].shift());
      lastFirst = decks[kind][0];
    }
    return decks[kind].shift();
  };
  return { enabled: cap.hype !== false, next };
}

/** Pops one phrase on the given layer; it animates in and removes itself. */
export function burst(layer, text, { big = false } = {}) {
  if (!layer || !text) return;
  const left = big ? 50 : 18 + Math.random() * 64;
  const top = big ? 26 + Math.random() * 10 : 14 + Math.random() * 56;
  const el = h('div', {
    class: `hype ${big ? 'big' : ''}`,
    style: `left:${left.toFixed(1)}%;top:${top.toFixed(1)}%;--rot:${(Math.random() * 16 - 8).toFixed(1)}deg;--c:${pick(COLORS)}`,
  }, h('span', { class: 'hype-emoji' }, pick(EMOJI)), h('span', { class: 'hype-text' }, text));
  layer.append(el);
  setTimeout(() => el.remove(), big ? 1700 : 1150);
}
