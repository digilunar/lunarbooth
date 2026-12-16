// Virtual attendant: spoken prompts during a session (text-to-speech, or custom MP3/M4A per moment).
import { platform } from './platform/index.js';
import { getSettings } from './store.js';

export const SLOTS = {
  start: 'Awal sesi (setelah tombol mulai)',
  before: 'Sebelum hitung mundur',
  after: 'Setelah foto diambil',
  processing: 'Saat memproses',
  done: 'Setelah selesai diproses (layar berbagi)',
  end: 'Akhir sesi',
};

export function listVoices() {
  try { return speechSynthesis.getVoices(); } catch { return []; }
}
/** Voices load asynchronously in Chromium. */
export function whenVoices() {
  return new Promise((r) => {
    if (!('speechSynthesis' in window)) return r([]);
    let tries = 0;
    (function poll() {
      const v = speechSynthesis.getVoices();
      if (v.length || ++tries > 25) return r(v);
      setTimeout(poll, 200);
    })();
  });
}

export function pickVoice(name) {
  const vs = listVoices();
  return vs.find((v) => v.name === name) || vs.find((v) => /^id/i.test(v.lang)) || null;
}

export function speak(text, { voice = '', rate = 1 } = {}) {
  return new Promise((resolve) => {
    if (!text || !('speechSynthesis' in window)) return resolve();
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice(voice);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'id-ID';
      u.rate = rate;
      const done = () => resolve();
      u.onend = done; u.onerror = done;
      setTimeout(done, Math.min(6000, 1000 + text.length * 80 / rate)); // never block the session on a stuck engine
      speechSynthesis.speak(u);
    } catch { resolve(); }
  });
}

/** Creates a per-session attendant bound to an event. say(slot, i, n) never throws. */
export async function createAttendant(ev) {
  const cfg = ev.attendant || {};
  const on = cfg.enabled && getSettings().sound;
  const audios = {};
  if (on) await whenVoices();
  if (on) {
    for (const [slot, rel] of Object.entries(cfg.audio || {})) {
      if (!rel) continue;
      try { audios[slot] = await platform.url(`${ev.id}/${rel}`); } catch { /* missing file */ }
    }
  }
  let current = null;
  const play = (src) => new Promise((resolve) => {
    current?.pause();
    const a = new Audio(src);
    current = a;
    a.onended = resolve; a.onerror = resolve;
    setTimeout(resolve, 8000);
    a.play().catch(resolve);
  });
  const lineFor = (slot, i = 0, n = 1) => {
    const v = cfg.lines?.[slot];
    if (!Array.isArray(v)) return v || '';
    const list = v.filter(Boolean);
    if (!list.length) return '';
    if (cfg.randomize) return list[Math.floor(Math.random() * list.length)];
    // "before": last line is reserved for the last photo of a multi-shot session
    if (slot === 'before' && list.length > 1 && n > 1) return i === n - 1 ? list[list.length - 1] : list[Math.min(i, list.length - 2)];
    return list[Math.min(i, list.length - 1)];
  };
  return {
    enabled: on,
    say(slot, i, n, { wait = false } = {}) {
      if (!on) return Promise.resolve();
      const p = audios[slot] ? play(audios[slot]) : speak(lineFor(slot, i, n), cfg);
      return wait ? p : Promise.resolve();
    },
    stop() { try { speechSynthesis.cancel(); } catch { /* */ } current?.pause(); },
  };
}
