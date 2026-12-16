// Custom template library: <root>/_Templates/<id>/template.json + assets/.
// Applying a template copies it (and its images) into the event, so each event folder stays self-contained.
import { platform } from './platform/index.js';
import { getEvent, saveEvent, SUBDIRS, setTombstone } from './store.js';
import { TEMPLATE_SIZES, loadImage } from './imaging.js';

const fs = platform.fs;
export const LIB = '_Templates';
export const libBase = (id) => `${LIB}/${id}/assets`;
export const eventBase = (eventId) => `${eventId}/${SUBDIRS.assets}`;

const newId = () => 'tpl-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export async function listTemplates() {
  const out = [];
  for (const d of (await fs.list(LIB)).filter((x) => x.isDir)) {
    try { out.push({ ...JSON.parse(await fs.readText(`${LIB}/${d.name}/template.json`)), id: d.name }); } catch { /* skip broken */ }
  }
  return out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function getTemplate(id) {
  return { ...JSON.parse(await fs.readText(`${LIB}/${id}/template.json`)), id };
}

export async function saveTemplate(t) {
  let prev = null;
  try { prev = JSON.parse(await fs.readText(`${LIB}/${t.id}/template.json`)); } catch { /* new */ }
  t.updatedAt = prev && JSON.stringify({ ...prev, updatedAt: 0 }) === JSON.stringify({ ...t, updatedAt: 0 }) ? prev.updatedAt || Date.now() : Date.now();
  await fs.write(`${LIB}/${t.id}/template.json`, JSON.stringify(t, null, 2));
  return t;
}

export function blankTemplate(name, size = 'portrait') {
  const { w, h } = TEMPLATE_SIZES[size] || TEMPLATE_SIZES.portrait;
  const m = Math.round(w * 0.05);
  return {
    version: 1, name, size, w, h, bgColor: '#ffffff', bgImage: '', overlay: '',
    elements: [
      { type: 'photo', x: m, y: m, w: w - m * 2, h: Math.round(h * 0.75) - m, photo: 0, radius: 0, border: 0, borderColor: '#ffffff' },
      { type: 'text', bind: 'title', x: m, y: Math.round(h * 0.78), w: w - m * 2, h: Math.round(h * 0.1), size: Math.round(w / 12), font: 'Georgia', color: '#1f2937', bold: true, align: 'center' },
      { type: 'text', bind: 'date', x: m, y: Math.round(h * 0.88), w: w - m * 2, h: Math.round(h * 0.07), size: Math.round(w / 24), font: 'Georgia', color: '#6b7280', align: 'center' },
    ],
  };
}

export async function createTemplate(tpl) {
  const t = { ...structuredClone(tpl), id: newId(), createdAt: Date.now() };
  await fs.mkdir(libBase(t.id));
  return saveTemplate(t);
}

export async function deleteTemplate(id) {
  let prev = null;
  try { prev = JSON.parse(await fs.readText(`${LIB}/${id}/template.json`)); } catch { /* gone */ }
  await fs.remove(`${LIB}/${id}`);
  setTombstone('template:' + id, Math.max(Date.now(), (prev?.updatedAt || 0) + 1));
}

/** Writes a template exactly as received from the cloud. */
export async function writeTemplateRaw(t) {
  await fs.mkdir(libBase(t.id));
  await fs.write(`${LIB}/${t.id}/template.json`, JSON.stringify(t, null, 2));
}

/** Filenames referenced by a template. */
export const templateFiles = (t) => [t.bgImage, t.overlay, ...(t.elements || []).filter((e) => e.type === 'image').map((e) => e.src)].filter(Boolean);

async function copyFiles(names, fromBase, toBase) {
  for (const n of names) {
    try { await fs.write(`${toBase}/${n}`, await fs.readBytes(`${fromBase}/${n}`)); } catch (err) { console.warn('copy asset', n, err); }
  }
}

export async function duplicateTemplate(id) {
  const src = await getTemplate(id);
  const t = await createTemplate({ ...src, name: src.name + ' (salinan)' });
  await copyFiles(templateFiles(src), libBase(id), libBase(t.id));
  return t;
}

/** Copy a library template into an event and switch the event to it. */
export async function applyTemplateToEvent(tplId, eventId) {
  const t = await getTemplate(tplId);
  await copyFiles(templateFiles(t), libBase(tplId), eventBase(eventId));
  const ev = await getEvent(eventId);
  const { id, createdAt, updatedAt, ...rest } = t;
  ev.custom = { ...structuredClone(rest), sourceId: tplId };
  ev.layout = 'custom';
  await saveEvent(ev);
  return ev;
}

/** Save an event's custom template into the library. */
export async function saveEventTemplateToLibrary(eventId, name) {
  const ev = await getEvent(eventId);
  if (!ev.custom) throw new Error('Event belum memakai template kustom');
  const { sourceId, ...rest } = ev.custom;
  const t = await createTemplate({ ...rest, name: name || ev.custom.name });
  await copyFiles(templateFiles(t), eventBase(eventId), libBase(t.id));
  return t;
}

export async function uploadAsset(base, file, prefix = 'img') {
  const ext = (file.name?.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const name = `${prefix}-${Date.now().toString(36)}.${ext}`;
  await fs.write(`${base}/${name}`, file);
  return name;
}

/** Load all images a template references → Map(filename → Image). */
export async function loadTemplateImages(base, t) {
  const map = new Map();
  await Promise.all(templateFiles(t).map(async (n) => {
    try { map.set(n, await loadImage(await platform.url(`${base}/${n}`))); } catch { /* missing file */ }
  }));
  return map;
}
