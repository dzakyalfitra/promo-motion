/**
 * Jembatan ke app AI Konten di Gemini Canvas. Fungsinya sama dengan lib/flow.js di v2, jadi app.js tetap memakai
 * alur antrean yang sama. Tab Canvas = 1 worker, dan app Canvas yang membuat gambar di dalam iframe-nya.
 */
// Own Gemini Canvas deployment of canvas/canvas.html. This is the only engine the extension will ever open.
// Nothing can repoint this at runtime: setCanvasUrl() accepts this id and nothing else, and the vendor
// hosts are gone from manifest.json host_permissions, so the browser refuses that transport outright.
export const OWN_SHARE_ID = "9a0Ej5LqA68A";
export const OWN_CANVAS_URL = `https://share.gemini.google/${OWN_SHARE_ID}`;

export const CANVAS_URL = OWN_CANVAS_URL;

let canvasUrl = CANVAS_URL;
// Both published shapes, pinned to the own id: gemini.google.com/share/<id> and share.gemini.google/<id>.
const OWN_LINK = new RegExp(`^https://(?:gemini\\.google\\.com/share|share\\.gemini\\.google)/${OWN_SHARE_ID}$`);
export function setCanvasUrl(url) {
  if (typeof url === "string" && OWN_LINK.test(url)) canvasUrl = url;
}
export const currentCanvasUrl = () => canvasUrl;

const TAB_PATTERNS =
  typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getManifest
    ? chrome.runtime.getManifest().host_permissions.filter((p) => /gemini\.google|localhost/.test(p))
    : [];
const REPLY_TIMEOUT_MS = { submit: 20000, poll: 45000, text: 290000, audio: 180000 };
const OPEN_RETRY_MS = 120000;
const OPEN_WAIT_MS = 30000;
const MISSING_LIMIT = 3;
// Bahasa error API Gemini saat kuota atau batas kecepatan habis
const LIMIT_RE = /\b429\b|resource.?exhausted|quota|rate.?limit|too many requests|try again later|kuota|terlalu banyak/i;

const frameOf = new Map();    // tabId -> frameId iframe app Canvas
const doorsOf = new Map();    // tabId -> kemampuan app di tab itu (teks, audio, foto tokoh)
const missing = new Map();    // baselineId -> jumlah cek berturut-turut tanpa kartu
let lastOpenedAt = 0;
let opening = null;              // tab Canvas yang sedang dibuka, dipakai bersama oleh semua permintaan

function inspectFrame() {
  return {
    url: location.href,
    hasPrompt: !!document.querySelector('[data-tk="prompt"]'),
    doors: {
      text: !!document.documentElement.dataset.tkText,
      audio: !!document.documentElement.dataset.tkAudio,
      audioTs: !!document.documentElement.dataset.tkAudioTs,
      refs: !!document.documentElement.dataset.tkRefs,
    },
    marks: [...document.querySelectorAll("[data-tk]")].reduce((all, node) => {
      all[node.dataset.tk] = (all[node.dataset.tk] || 0) + 1;
      return all;
    }, {})
  };
}

async function findAppFrame(tabId) {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["canvas-bridge.js"] });
  const frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: inspectFrame });
  const hit = frames.find((f) => f.result && f.result.hasPrompt);
  if (hit) {
    frameOf.set(tabId, hit.frameId);
    doorsOf.set(tabId, hit.result.doors || {});
  } else {
    frameOf.delete(tabId);
    doorsOf.delete(tabId);
  }
  return hit ? hit.frameId : null;
}

function sendOnce(tabId, frameId, message) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), REPLY_TIMEOUT_MS[message.tkCanvas] || 10000);
    chrome.tabs.sendMessage(tabId, message, { frameId }, (reply) => {
      clearTimeout(timer);
      resolve(chrome.runtime.lastError ? { undelivered: true } : reply || { undelivered: true });
    });
  });
}

// Pesan yang tidak sampai berarti iframe berganti (Canvas dimuat ulang): cari lagi, kirim ulang sekali
async function ask(tabId, message) {
  let frameId = frameOf.get(tabId);
  if (frameId == null) frameId = await findAppFrame(tabId).catch(() => null);
  if (frameId == null) return { ok: false, error: "App Canvas belum tampil di tab" };
  let reply = await sendOnce(tabId, frameId, message);
  if (reply.undelivered) {
    frameId = await findAppFrame(tabId).catch(() => null);
    if (frameId == null) return { ok: false, error: "App Canvas belum tampil di tab" };
    reply = await sendOnce(tabId, frameId, message);
  }
  if (reply.timedOut) return { ok: false, error: "App Canvas tidak menjawab" };
  if (reply.undelivered) return { ok: false, error: "Sambungan ke app Canvas putus" };
  return reply;
}

export async function listWorkers() {
  const tabs = await chrome.tabs.query({ url: TAB_PATTERNS });
  const out = [];
  for (const t of tabs) {
    const frameId = await findAppFrame(t.id).catch(() => null);
    const doors = doorsOf.get(t.id) || {};
    out.push({ tabId: t.id, title: t.title, ready: frameId != null, doors });
  }
  // Tab yang siap dan paling baru kemampuannya dipakai lebih dulu
  const rank = (w) => (w.ready ? 4 : 0) + (w.doors.audio ? 2 : 0) + (w.doors.refs ? 1 : 0);
  return out.sort((a, b) => rank(b) - rank(a));
}

// model diabaikan: Canvas memakai model bawaan
export async function submitPrompt(tabId, { prompt, ratio, references }) {
  const res = await ask(tabId, { tkCanvas: "submit", prompt, ratio, references: references || [] });
  if (!res.ok) return { ok: false, message: res.error || "Prompt tidak terkirim ke Canvas.", baselineId: null };
  return { ok: true, message: "", baselineId: res.jobKey };
}

// Tab lama tanpa kemampuan ini atau belum ada tab: link terbaru dibuka di belakang, supaya tidak diam-diam memakai server berbayar
async function canvasTabFor(door) {
  const pick = (list) => list.find((w) => w.ready && w.doors[door]);
  const workers = await listWorkers();
  const ready = pick(workers);
  if (ready) return ready.tabId;
  if (!opening && Date.now() - lastOpenedAt >= OPEN_RETRY_MS) {
    lastOpenedAt = Date.now();
    opening = chrome.tabs.create({ url: canvasUrl, active: false }).catch(() => null);
  }
  if (opening) {
    const wait = opening.then(async () => {
      for (const end = Date.now() + OPEN_WAIT_MS; Date.now() < end;) {
        await new Promise((r) => setTimeout(r, 1000));
        if (pick(await listWorkers())) return;
      }
    });
    await wait;
    opening = null;
  }
  const after = await listWorkers();
  return (pick(after) || after.find((w) => w.ready))?.tabId ?? null;
}

export async function generateText(prompt, json) {
  const tabId = await canvasTabFor("text");
  if (tabId == null) throw new Error("Tab Canvas belum siap");
  const res = await ask(tabId, { tkCanvas: "text", prompt, json: !!json });
  if (!res.ok) throw new Error(res.error || "Canvas gagal membuat teks");
  return { text: res.text, model: res.model };
}

export async function transcribeAudio(audio, language, options = {}) {
  const tabId = await canvasTabFor("audio");
  if (tabId == null) throw new Error("Tab Canvas belum siap");
  const { timestamps = false, duration = 0 } = options || {};
  const res = await ask(tabId, { tkCanvas: "audio", audio, language, timestamps: !!timestamps, duration });
  if (!res.ok) throw new Error(res.error || "Canvas gagal mentranskrip");
  return { text: res.text, model: res.model, audioTs: !!res.audioTs };
}

export async function pollResult(tabId, { baselineId }) {
  const res = await ask(tabId, { tkCanvas: "poll", jobKey: baselineId });
  if (!res.ok) return null;   // putus sesaat: app.js mencoba lagi sampai batas waktu
  if (res.status === "missing") {
    const count = (missing.get(baselineId) || 0) + 1;
    missing.set(baselineId, count);
    if (count < MISSING_LIMIT) return { status: "pending" };
    missing.delete(baselineId);
    return { status: "failed", message: "Kartu hilang, halaman Canvas mungkin dimuat ulang." };
  }
  missing.delete(baselineId);
  if (res.status === "done" && res.dataUrl) return { status: "done", items: [{ dataUrl: res.dataUrl }] };
  if (res.status === "failed") {
    const message = res.error || "Canvas gagal membuat gambar.";
    return { status: LIMIT_RE.test(message) ? "throttled" : "failed", message };
  }
  return { status: "pending" };
}

// Pembatasan di Canvas muncul sebagai error per kartu dan dibaca di pollResult
export const checkThrottle = async () => "";
export const releaseBaseline = (_tabId, baselineId) => { missing.delete(baselineId); };

export async function diagnose(tabId) {
  const frames = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: inspectFrame }).catch((e) => e.message);
  const jobs = await ask(tabId, { tkCanvas: "jobs" });
  return { frames: Array.isArray(frames) ? frames.map((f) => ({ frameId: f.frameId, ...f.result })) : frames, jobs };
}

// Dipanggil app.js untuk jalur Flow, tidak dibutuhkan di Canvas karena hasil dibaca langsung dari kartu
export const netWatchStart = async () => null;
export const netWatchStop = async () => null;
export const netGet = async () => null;
export const netDiag = async () => null;
export const netClear = async () => null;

export async function decodableImage(blob) {
  if (!blob || !blob.size) return null;
  try {
    (await createImageBitmap(blob)).close();
    return blob;
  } catch (e) {
    return null;
  }
}

export async function fetchResultBlob(_tabId, item) {
  if (!item || !item.dataUrl) return null;
  try {
    return await decodableImage(await (await fetch(item.dataUrl)).blob());
  } catch (e) {
    return null;
  }
}

export async function openCanvas() {
  const [tab] = (await listWorkers()).filter((w) => w.ready && w.doors.audio && w.doors.refs);
  if (tab) {
    const info = await chrome.tabs.update(tab.tabId, { active: true });
    if (info.windowId != null) chrome.windows?.update(info.windowId, { focused: true });
    return;
  }
  chrome.tabs.create({ url: canvasUrl, active: true });
}
