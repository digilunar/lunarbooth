// Camera access (webcam, Canon EOS Webcam Utility / DSLR via virtual webcam, iPad camera).
import { getSettings } from './store.js';

export async function listCameras() {
  try {
    // Labels are only available after permission was granted once.
    const devs = await navigator.mediaDevices.enumerateDevices();
    return devs.filter((d) => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Kamera ${i + 1}` }));
  } catch { return []; }
}

export async function openCamera(video, { deviceId, resolution } = {}) {
  const s = getSettings();
  const [w, hgt] = (resolution || s.resolution || '1920x1080').split('x').map(Number);
  const id = deviceId ?? s.cameraId;
  const constraints = {
    audio: false,
    video: {
      width: { ideal: w }, height: { ideal: hgt },
      ...(id ? { deviceId: { exact: id } } : { facingMode: s.cameraFacing === 'environment' ? { ideal: 'environment' } : 'user' }),
    },
  };
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia(constraints);
  } catch (err) {
    if (id && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
      delete constraints.video.deviceId;
      stream = await navigator.mediaDevices.getUserMedia(constraints);
    } else throw err;
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await video.play();
  await new Promise((r) => (video.videoWidth ? r() : video.addEventListener('loadedmetadata', r, { once: true })));
  return stream;
}

/**
 * CSS transform that shows the live camera the way the booth shows it to guests:
 * horizontal mirror, upside-down flip, then the live-view rotation. A back camera is never mirrored.
 */
export function liveTransform(ev, settings = getSettings()) {
  const backCam = settings.cameraFacing === 'environment' && !settings.cameraId;
  const parts = [];
  // "live = photo": the live view is flipped exactly like the saved photo, so what guests see is what they get
  if (ev.capture?.liveMatchPhoto) {
    if (ev.mirrorPhoto) parts.push('scaleX(-1)');
    if (ev.capture?.flipVPhoto) parts.push('scaleY(-1)');
  } else {
    if (ev.mirrorPreview && !backCam) parts.push('scaleX(-1)');
    if (ev.capture?.flipVPreview) parts.push('scaleY(-1)');
  }
  const rot = +ev.capture?.liveRotation || 0;
  if (rot) parts.push(`rotate(${rot}deg)`);
  return parts;
}

export function stopStream(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

export function cameraError(err) {
  const map = {
    NotAllowedError: 'Izin kamera ditolak. Di Chrome HP: ketuk ikon di kiri alamat situs → Izin (Setelan situs) → Kamera → Izinkan, lalu Coba lagi.',
    SecurityError: 'Kamera hanya bisa dipakai lewat HTTPS. Buka situs dengan alamat https://.',
    NotFoundError: 'Kamera tidak ditemukan. Sambungkan webcam / kamera DSLR (via EOS Webcam Utility).',
    NotReadableError: 'Kamera sedang dipakai aplikasi lain (tutup Zoom/OBS/EOS Utility lalu coba lagi).',
  };
  return map[err?.name] || `Kamera gagal dibuka: ${err?.message || err}`;
}
