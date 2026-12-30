import { PROMO_STYLES, RATIOS, SAMPLE_PRESETS, getStyleById, getRatioSpec, loadStyleFonts } from "./promo-styles.js";
import { buildPromoTimeline, calcDiscountPct, renderPromoFrame, exportPromoMp4 } from "./promo-engine.js";
import {
  SAMPLE_VIDEO_URL,
  SAMPLE_VIDEO_PLAN,
  clonePlan,
  buildFallbackPlan,
  renderVideoFrame,
  extractAudioForAi,
  detectFineSpeechRegions,
  alignTranscriptToSpeech,
  captionsFromWords,
  wordsFromCaptions,
  exportVideoMp4,
} from "./video-mode.js";
import { decodeFile } from "./lib/audio.js";

const IS_EXTENSION =
  typeof chrome !== "undefined" &&
  Boolean(chrome.runtime && chrome.runtime.id && chrome.tabs && chrome.scripting);
let canvasApi = null;

const VALID_SFX_IDS = [
  "whoosh", "whoosh_long", "whoosh_rev", "swish", "swoosh_up",
  "riser", "sub_drop", "boom", "thud", "hit_soft", "punch",
  "pop", "blip", "tick", "ding", "notif", "shimmer", "sparkle",
  "chime", "cash", "coin", "paper", "air_soft", "tap_soft",
  "bubble_pop", "data", "correct", "tada",
];

const state = {
  mode: "video", // "video" | "photo"
  aiSource: IS_EXTENSION ? "canvas" : "env", // "canvas" (ekstensi tanpa API key) | "env" (web lokal)
  geminiReady: false,
  geminiModel: "gemini-3.1-flash-lite",

  // Shared
  styleId: "tech-launch",
  ratio: "9:16",
  rendering: false,
  lastBlobUrl: null,

  // Mode Foto Produk
  presetId: SAMPLE_PRESETS[0].id,
  duration: 15,
  audioMode: "sfx",
  customAudioBuffer: null,
  customAudioName: "",
  photos: [],
  badge: "",
  watermark: "",
  name: "",
  subtitle: "",
  features: ["", "", ""],
  priceNormal: 0,
  pricePromo: 0,
  cta: "",
  ctaNote: "",
  playing: true,
  playTime: 0,

  // Mode Video (AI Editor)
  videoUrl: "",
  videoBlob: null,
  videoName: "",
  videoDuration: 16,
  videoMuted: true,
  videoPlan: clonePlan(SAMPLE_VIDEO_PLAN),
  vidWatermark: "@novatech.id",
  vidZoom: true,
  vidCaptions: true,
  vidCallouts: true,
  vidCta: true,
  vidSfx: true,
  origVolume: 1.0,
  subtitleOffset: 0,
  analyzing: false,
};

const els = {
  geminiStatusChip: document.getElementById("geminiStatusChip"),
  modeVideoBtn: document.getElementById("modeVideoBtn"),
  modePhotoBtn: document.getElementById("modePhotoBtn"),
  videoEditorGroup: document.getElementById("videoEditorGroup"),
  photoEditorGroup: document.getElementById("photoEditorGroup"),
  durationField: document.getElementById("durationField"),

  // Video controls
  videoMetaBadge: document.getElementById("videoMetaBadge"),
  loadSampleVideoBtn: document.getElementById("loadSampleVideoBtn"),
  videoFileInput: document.getElementById("videoFileInput"),
  inpVideoHint: document.getElementById("inpVideoHint"),
  analyzeAiBtn: document.getElementById("analyzeAiBtn"),
  openCanvasBtn: document.getElementById("openCanvasBtn"),
  aiModeHint: document.getElementById("aiModeHint"),
  aiStatusText: document.getElementById("aiStatusText"),
  chkVidZoom: document.getElementById("chkVidZoom"),
  chkVidCaptions: document.getElementById("chkVidCaptions"),
  chkVidCallouts: document.getElementById("chkVidCallouts"),
  chkVidCta: document.getElementById("chkVidCta"),
  chkVidSfx: document.getElementById("chkVidSfx"),
  inpVidWatermark: document.getElementById("inpVidWatermark"),
  inpOrigVol: document.getElementById("inpOrigVol"),
  origVolLabel: document.getElementById("origVolLabel"),
  inpSubOffset: document.getElementById("inpSubOffset"),
  subOffsetLabel: document.getElementById("subOffsetLabel"),
  inpVidCtaText: document.getElementById("inpVidCtaText"),
  inpVidCtaSub: document.getElementById("inpVidCtaSub"),
  addCapBtn: document.getElementById("addCapBtn"),
  resyncSpeechBtn: document.getElementById("resyncSpeechBtn"),
  captionList: document.getElementById("captionList"),

  // Photo controls
  presetList: document.getElementById("presetList"),
  photoInput: document.getElementById("photoInput"),
  clearPhotosBtn: document.getElementById("clearPhotosBtn"),
  photoStrip: document.getElementById("photoStrip"),
  inpBadge: document.getElementById("inpBadge"),
  inpWatermark: document.getElementById("inpWatermark"),
  inpName: document.getElementById("inpName"),
  inpSubtitle: document.getElementById("inpSubtitle"),
  inpFeat1: document.getElementById("inpFeat1"),
  inpFeat2: document.getElementById("inpFeat2"),
  inpFeat3: document.getElementById("inpFeat3"),
  inpPriceNormal: document.getElementById("inpPriceNormal"),
  inpPricePromo: document.getElementById("inpPricePromo"),
  discountHint: document.getElementById("discountHint"),
  inpCta: document.getElementById("inpCta"),
  inpCtaNote: document.getElementById("inpCtaNote"),
  styleGrid: document.getElementById("styleGrid"),
  ratioGroup: document.getElementById("ratioGroup"),
  durationGroup: document.getElementById("durationGroup"),
  audioGroup: document.getElementById("audioGroup"),
  customAudioBox: document.getElementById("customAudioBox"),
  audioFileInput: document.getElementById("audioFileInput"),
  audioFileName: document.getElementById("audioFileName"),

  // Preview & export
  previewCanvas: document.getElementById("previewCanvas"),
  sceneBadge: document.getElementById("sceneBadge"),
  playBtn: document.getElementById("playBtn"),
  muteBtn: document.getElementById("muteBtn"),
  scrubber: document.getElementById("scrubber"),
  timeLabel: document.getElementById("timeLabel"),
  sceneTimeline: document.getElementById("sceneTimeline"),
  resSelect: document.getElementById("resSelect"),
  renderBtn: document.getElementById("renderBtn"),
  progressBox: document.getElementById("progressBox"),
  progressFill: document.getElementById("progressFill"),
  progressText: document.getElementById("progressText"),
  downloadBox: document.getElementById("downloadBox"),
  resultVideo: document.getElementById("resultVideo"),
  downloadLink: document.getElementById("downloadLink"),
};

const ctx = els.previewCanvas.getContext("2d", { alpha: false });
const sourceVideo = document.createElement("video");
sourceVideo.playsInline = true;
sourceVideo.loop = true;
sourceVideo.muted = true;
sourceVideo.crossOrigin = "anonymous";
sourceVideo.preload = "auto";

let timeline = null;
let lastFrameTs = 0;

function loadImageBitmapFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = async () => {
      try {
        resolve(typeof createImageBitmap === "function" ? await createImageBitmap(img) : img);
      } catch {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error("Gambar gagal dimuat"));
    img.src = url;
  });
}

async function checkGeminiConfig() {
  if (IS_EXTENSION) {
    state.aiSource = "canvas";
    state.geminiReady = true;
    canvasApi = await import("./lib/canvas.js");
    els.openCanvasBtn.hidden = false;
    els.analyzeAiBtn.textContent = "✨ Analisis via Gemini Canvas (Rp0 API)";
    els.geminiStatusChip.className = "chip-free";
    els.geminiStatusChip.textContent = "Gemini Canvas: Tanpa API Key";
    const shareId = canvasApi.OWN_SHARE_ID || "";
    els.aiModeHint.innerHTML =
      `Mode <strong>Ekstensi Chrome (Hybrid)</strong> aktif: transkrip &amp; rencana edit berjalan lewat tab <strong>Gemini Canvas</strong> (<code>${shareId}</code>) memakai akun Google kamu sendiri — <strong>tanpa API key &amp; tanpa server Node</strong>.`;
    return;
  }

  state.aiSource = "env";
  els.openCanvasBtn.hidden = true;
  try {
    const res = await fetch("/api/config");
    const data = await res.json();
    state.geminiReady = Boolean(data.geminiReady);
    state.geminiModel = data.model || "gemini-3.1-flash-lite";
    if (state.geminiReady) {
      els.geminiStatusChip.className = "chip-free";
      els.geminiStatusChip.textContent = `Gemini .env: Siap (${state.geminiModel})`;
    } else {
      els.geminiStatusChip.className = "chip-warn";
      els.geminiStatusChip.textContent = "Gemini .env: Belum diisi (mode demo)";
    }
  } catch {
    els.geminiStatusChip.className = "chip-warn";
    els.geminiStatusChip.textContent = "Gemini .env: Offline";
  }
}

function buildCanvasDirectorPrompt(transcript, duration, productHint) {
  return [
    "Kamu adalah Sutradara Motion Graphics untuk video pendek vertikal Indonesia (TikTok/Reels/Shopee).",
    `Durasi video: ${duration.toFixed(2)} detik.`,
    productHint ? `Konteks produk dari user: ${productHint}` : "",
    transcript ? `Transkrip ucapan:\n"${transcript}"` : "",
    "Kembalikan SATU objek JSON valid saja (tanpa markdown/penjelasan) dengan format:",
    JSON.stringify({
      summary: "Ringkasan 1 kalimat",
      zooms: [{ start: 0.4, end: 2.8, scale: 1.08, reason: "Hook" }],
      callouts: [{ start: 0.4, end: 3.0, badge: "STOP SCROLL", title: "JUDUL SINGKAT" }],
      price: { start: 12.0, end: 14.0, label: "PROMO HARI INI", normal: 249000, promo: 109000, promoText: "Rp100rb-an" },
      cta: { start: 14.0, end: Number(duration.toFixed(2)), text: "Cek Promo Sekarang", subtext: "Klik keranjang sebelum habis" },
      sfx: [{ t: 0.4, id: "whoosh", vol: 0.35 }],
    }),
    "Aturan:",
    `- Semua waktu start/end berada di antara 0 sampai ${duration.toFixed(2)} detik.`,
    "- Jika tidak ada harga/promo disebut, set price menjadi null.",
    `- sfx.id hanya boleh dari: ${VALID_SFX_IDS.join(", ")}.`,
    "- Berikan 2-5 callouts (badge + title pendek) dan 2-5 zooms (scale 1.04-1.14).",
  ]
    .filter(Boolean)
    .join("\n");
}

function normalizeCanvasPlan(raw, duration, transcript) {
  const dur = Math.max(1, Number(duration) || 16);
  const clamp = (n, min, max, fb) => {
    const x = Number(n);
    return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : fb;
  };
  const validSfx = new Set(VALID_SFX_IDS);
  return {
    duration: Number(dur.toFixed(2)),
    transcript: String(transcript || "").trim(),
    summary: String(raw?.summary || "").trim().slice(0, 120),
    words: [],
    captions: [],
    zooms: Array.isArray(raw?.zooms)
      ? raw.zooms.map((z) => ({
          start: Number(clamp(z.start, 0, dur - 0.1, 0).toFixed(2)),
          end: Number(clamp(z.end, 0.2, dur, Math.min(dur, 2.5)).toFixed(2)),
          scale: Number(clamp(z.scale, 1.0, 1.24, 1.08).toFixed(3)),
          reason: String(z.reason || "").trim().slice(0, 48),
        }))
      : [],
    callouts: Array.isArray(raw?.callouts)
      ? raw.callouts
          .map((c) => ({
            start: Number(clamp(c.start, 0, dur - 0.1, 0).toFixed(2)),
            end: Number(clamp(c.end, 0.3, dur, Math.min(dur, 2.4)).toFixed(2)),
            badge: String(c.badge || "").trim().slice(0, 28),
            title: String(c.title || "").trim().slice(0, 40),
          }))
          .filter((c) => c.badge || c.title)
      : [],
    price:
      raw?.price && (raw.price.promoText || Number(raw.price.promo) > 0)
        ? {
            start: Number(clamp(raw.price.start, 0, dur - 0.5, dur * 0.65).toFixed(2)),
            end: Number(clamp(raw.price.end, 0.6, dur, Math.min(dur, dur * 0.85)).toFixed(2)),
            label: String(raw.price.label || "PROMO HARI INI").trim().slice(0, 26),
            normal: Number(raw.price.normal) > 0 ? Math.round(Number(raw.price.normal)) : 0,
            promo: Number(raw.price.promo) > 0 ? Math.round(Number(raw.price.promo)) : 0,
            promoText: String(raw.price.promoText || "").trim().slice(0, 24),
          }
        : null,
    cta:
      raw?.cta && (raw.cta.text || raw.cta.subtext)
        ? {
            start: Number(clamp(raw.cta.start, 0, dur - 0.4, Math.max(0, dur - 2.6)).toFixed(2)),
            end: Number(clamp(raw.cta.end, 0.5, dur, dur).toFixed(2)),
            text: String(raw.cta.text || "Cek Sekarang").trim().slice(0, 28),
            subtext: String(raw.cta.subtext || "").trim().slice(0, 44),
          }
        : null,
    sfx: Array.isArray(raw?.sfx)
      ? raw.sfx
          .map((s) => ({
            t: Number(clamp(s.t, 0, dur - 0.05, 0).toFixed(2)),
            id: validSfx.has(s.id) ? s.id : "pop",
            vol: Number(clamp(s.vol, 0.1, 0.85, 0.36).toFixed(2)),
          }))
          .slice(0, 20)
      : [],
  };
}

function safeParseJsonObject(rawText) {
  let s = String(rawText || "").replace(/^\uFEFF/, "").trim();
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const first = s.indexOf("{");
  const last = s.lastIndexOf("}");
  if (first >= 0 && last > first) s = s.slice(first, last + 1);
  try {
    return JSON.parse(s);
  } catch {
    // Perbaiki format JSON umum dari LLM: koma menggantung & key tanpa tanda kutip ganda
    const repaired = s
      .replace(/,\s*([}\]])/g, "$1")
      .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":');
    return JSON.parse(repaired);
  }
}

function parseCanvasWordsResponse(rawText, duration) {
  const dur = Math.max(1, Number(duration) || 16);
  const parsed = safeParseJsonObject(rawText);
  const list = Array.isArray(parsed.words) ? parsed.words : [];
  const words = [];
  for (const item of list) {
    const w = String(item.w ?? item.text ?? "").trim();
    const s = Number(item.s ?? item.start);
    const eRaw = Number(item.e ?? item.end);
    if (!w || !Number.isFinite(s)) continue;
    const start = Math.max(0, Math.min(dur - 0.05, s));
    const end = Math.max(start + 0.08, Math.min(dur, Number.isFinite(eRaw) ? Math.min(eRaw, start + 0.95) : start + 0.35));
    words.push([w, Number(start.toFixed(2)), Number(end.toFixed(2))]);
  }
  const transcript = String(parsed.transcript || words.map((x) => x[0]).join(" ")).trim();
  return { transcript, words };
}

async function analyzeViaGeminiCanvas(extracted) {
  if (!canvasApi) canvasApi = await import("./lib/canvas.js");
  const t0 = Date.now();
  els.aiStatusText.textContent = "Mentranskrip audio + timestamp lewat tab Gemini Canvas (tanpa API key)...";
  const tr = await canvasApi.transcribeAudio(extracted.audioBase64, "id", {
    timestamps: true,
    duration: extracted.duration,
  });

  let transcript = "";
  let tsWords = [];
  let timingNote = "";

  if (tr.audioTs) {
    try {
      const parsed = parseCanvasWordsResponse(tr.text, extracted.duration);
      transcript = parsed.transcript;
      tsWords = parsed.words;
    } catch (err) {
      console.info("Canvas timestamp JSON fallback:", err.message);
      transcript = String(tr.text || "").trim();
    }
  } else {
    transcript = String(tr.text || "").trim();
    timingNote = " (Canvas belum di-update ke versi data-tk-audio-ts, pakai fallback alignToPauses)";
  }

  if (!transcript) throw new Error("Canvas tidak menemukan ucapan di audio.");

  els.aiStatusText.textContent = "Transkrip selesai! Menyusun callout, zoom, harga & CTA lewat Gemini Canvas...";
  let rawPlan = null;
  let directorModel = tr.model || "canvas";
  try {
    const prompt = buildCanvasDirectorPrompt(transcript, extracted.duration, els.inpVideoHint.value.trim());
    const gen = await canvasApi.generateText(prompt, true);
    rawPlan = safeParseJsonObject(gen.text);
    directorModel = gen.model || directorModel;
  } catch (err) {
    console.info("Canvas director JSON fallback:", err.message);
  }

  const dur = extracted.duration;
  const fallbackDirector = {
    summary: transcript.slice(0, 90),
    zooms: [
      { start: 0.2, end: dur * 0.45, scale: 1.07, reason: "Hook" },
      { start: dur * 0.45, end: Math.max(dur * 0.46, dur - 2.6), scale: 1.11, reason: "Poin utama" },
    ],
    cta: { start: Math.max(0, dur - 2.6), end: dur, text: "Cek Sekarang", subtext: "Promo terbatas hari ini" },
    sfx: [
      { t: 0.1, id: "whoosh", vol: 0.34 },
      { t: Math.max(0, dur - 2.6), id: "chime", vol: 0.38 },
    ],
  };

  const plan = normalizeCanvasPlan(rawPlan || fallbackDirector, dur, transcript);
  if (tsWords.length) {
    plan.words = tsWords;
    plan.captions = captionsFromWords(tsWords);
    plan.timingSource = "canvas_timestamps";
  } else {
    const aligned = alignTranscriptToSpeech(transcript, extracted.speechRegions, extracted.duration);
    plan.words = aligned.words;
    plan.captions = aligned.captions;
    plan.timingSource = "align_fallback";
  }

  // Kunci harga & CTA ke posisi kata
  const findWord = (re) => plan.words.find((w) => re.test(w[0]));
  const wPromo = findWord(/promo|seratus|100/i);
  const wCta = findWord(/buruan|cek/i);
  if (plan.price && wPromo) {
    plan.price.start = wPromo[1];
    plan.price.end = wCta ? Math.max(wPromo[1] + 0.8, wCta[1]) : Math.min(extracted.duration, wPromo[1] + 2.0);
  }
  if (plan.cta && wCta) {
    plan.cta.start = wCta[1];
    plan.cta.end = extracted.duration;
  }

  state.videoPlan = plan;
  syncVideoInputs();
  sourceVideo.currentTime = 0;
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  els.aiStatusText.textContent = tsWords.length
    ? `Selesai via Gemini Canvas (${directorModel}, ${elapsed}d, Rp0 API)! ${tsWords.length} kata dengan timestamp Canvas.`
    : `Selesai via Gemini Canvas (${directorModel}, ${elapsed}d, Rp0 API)! ${plan.words.length} kata fallback alignToPauses${timingNote}.`;
}

function getPromoData() {
  return {
    styleId: state.styleId,
    badge: state.badge,
    watermark: state.watermark,
    name: state.name,
    subtitle: state.subtitle,
    features: state.features,
    priceNormal: state.priceNormal,
    pricePromo: state.pricePromo,
    cta: state.cta,
    ctaNote: state.ctaNote,
    bitmaps: state.photos.map((p) => p.bitmap),
  };
}

function getVideoOpts() {
  return {
    styleId: state.styleId,
    watermark: state.vidWatermark,
    enableZoom: state.vidZoom,
    enableCaptions: state.vidCaptions,
    enableCallouts: state.vidCallouts,
    enableCta: state.vidCta,
    enableSfx: state.vidSfx,
    origVolume: state.origVolume,
    subtitleOffset: state.subtitleOffset,
  };
}

function rebuildTimeline() {
  timeline = buildPromoTimeline(getPromoData(), state.duration);
  if (state.mode === "photo") {
    els.scrubber.max = String(state.duration);
    if (state.playTime >= state.duration) state.playTime = 0;
  }
  updateDiscountHint();
  renderScenePills();
}

function updateCanvasSize() {
  const { width, height } = getRatioSpec(state.ratio, false);
  els.previewCanvas.width = width;
  els.previewCanvas.height = height;
}

function updateDiscountHint() {
  const pct = calcDiscountPct(state.priceNormal, state.pricePromo);
  if (pct > 0) {
    els.discountHint.hidden = false;
    els.discountHint.textContent = `Otomatis dihitung: HEMAT ${pct}% (akan ditampilkan di adegan harga)`;
  } else {
    els.discountHint.hidden = true;
  }
}

function setMode(nextMode) {
  state.mode = nextMode;
  const isVideo = nextMode === "video";
  els.modeVideoBtn.classList.toggle("active", isVideo);
  els.modePhotoBtn.classList.toggle("active", !isVideo);
  els.videoEditorGroup.hidden = !isVideo;
  els.photoEditorGroup.hidden = isVideo;
  els.durationField.hidden = isVideo;
  els.muteBtn.hidden = !isVideo;

  if (isVideo) {
    els.scrubber.max = String(state.videoDuration || 16);
    if (state.playing && sourceVideo.src) {
      sourceVideo.play().catch(() => {});
    }
  } else {
    sourceVideo.pause();
    els.scrubber.max = String(state.duration);
  }
  renderScenePills();
}

function renderPresets() {
  els.presetList.innerHTML = "";
  SAMPLE_PRESETS.forEach((p) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `chip-btn ${state.presetId === p.id ? "active" : ""}`;
    btn.textContent = p.label;
    btn.addEventListener("click", () => applyPreset(p));
    els.presetList.appendChild(btn);
  });
}

function renderStyles() {
  els.styleGrid.innerHTML = "";
  PROMO_STYLES.forEach((st) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `style-card ${state.styleId === st.id ? "active" : ""}`;
    const sw = document.createElement("div");
    sw.className = "swatch";
    st.previewSwatch.forEach((hex) => {
      const s = document.createElement("span");
      s.style.background = hex;
      sw.appendChild(s);
    });
    const title = document.createElement("strong");
    title.textContent = st.name;
    const sub = document.createElement("small");
    sub.textContent = st.tagline;
    btn.append(sw, title, sub);
    btn.addEventListener("click", async () => {
      state.styleId = st.id;
      await loadStyleFonts(st);
      renderStyles();
      rebuildTimeline();
    });
    els.styleGrid.appendChild(btn);
  });
}

function renderRatios() {
  els.ratioGroup.innerHTML = "";
  RATIOS.forEach((r) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `seg-btn ${state.ratio === r.id ? "active" : ""}`;
    btn.textContent = r.label;
    btn.title = r.hint;
    btn.addEventListener("click", () => {
      state.ratio = r.id;
      updateCanvasSize();
      renderRatios();
    });
    els.ratioGroup.appendChild(btn);
  });
}

function renderPhotoStrip() {
  els.photoStrip.innerHTML = "";
  state.photos.forEach((ph, idx) => {
    const wrap = document.createElement("div");
    wrap.className = "photo-thumb";
    const img = document.createElement("img");
    img.src = ph.url;
    img.alt = ph.name || `Foto ${idx + 1}`;
    const del = document.createElement("button");
    del.type = "button";
    del.textContent = "×";
    del.title = "Hapus foto";
    del.addEventListener("click", () => {
      state.photos.splice(idx, 1);
      renderPhotoStrip();
      rebuildTimeline();
    });
    wrap.append(img, del);
    els.photoStrip.appendChild(wrap);
  });
}

function sceneLabel(sc) {
  if (sc.kind === "hook") return "Hook";
  if (sc.kind === "feature") return `Poin ${sc.index}`;
  if (sc.kind === "price") return "Harga";
  return "CTA";
}

function renderScenePills() {
  els.sceneTimeline.innerHTML = "";
  if (state.mode === "video") {
    const caps = state.videoPlan.captions || [];
    caps.forEach((c, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "scene-pill";
      btn.textContent = `${c.start.toFixed(1)}s · ${(c.highlight || c.text).slice(0, 14)}`;
      btn.addEventListener("click", () => {
        sourceVideo.currentTime = c.start + 0.15;
        els.scrubber.value = String(c.start + 0.15);
      });
      els.sceneTimeline.appendChild(btn);
    });
    if (state.videoPlan.cta) {
      const cBtn = document.createElement("button");
      cBtn.type = "button";
      cBtn.className = "scene-pill";
      cBtn.textContent = `CTA · ${state.videoPlan.cta.start.toFixed(1)}s`;
      cBtn.addEventListener("click", () => {
        sourceVideo.currentTime = state.videoPlan.cta.start + 0.35;
      });
      els.sceneTimeline.appendChild(cBtn);
    }
    return;
  }

  if (!timeline) return;
  timeline.scenes.forEach((sc, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "scene-pill";
    btn.dataset.idx = String(i);
    btn.textContent = `${sceneLabel(sc)} · ${sc.start.toFixed(1)}s`;
    btn.addEventListener("click", () => {
      state.playTime = sc.start + 0.45;
      els.scrubber.value = String(state.playTime);
    });
    els.sceneTimeline.appendChild(btn);
  });
}

function renderCaptionEditor() {
  els.captionList.innerHTML = "";
  (state.videoPlan.captions || []).forEach((cap, idx) => {
    const row = document.createElement("div");
    row.className = "caption-row";

    const sInp = document.createElement("input");
    sInp.type = "number";
    sInp.step = "0.01";
    sInp.min = "0";
    sInp.value = String(cap.start);
    sInp.title = "Detik mulai";
    sInp.addEventListener("input", () => {
      cap.start = Math.max(0, Number(sInp.value) || 0);
      state.videoPlan.words = wordsFromCaptions(state.videoPlan.captions);
      renderScenePills();
    });

    const eInp = document.createElement("input");
    eInp.type = "number";
    eInp.step = "0.01";
    eInp.min = "0.2";
    eInp.value = String(cap.end);
    eInp.title = "Detik selesai";
    eInp.addEventListener("input", () => {
      cap.end = Math.max(cap.start + 0.2, Number(eInp.value) || cap.start + 1);
      state.videoPlan.words = wordsFromCaptions(state.videoPlan.captions);
    });

    const tInp = document.createElement("input");
    tInp.type = "text";
    tInp.className = "cap-text";
    tInp.value = cap.text;
    tInp.placeholder = "Teks caption";
    tInp.addEventListener("input", () => {
      cap.text = tInp.value;
      state.videoPlan.words = wordsFromCaptions(state.videoPlan.captions);
    });

    const hInp = document.createElement("input");
    hInp.type = "text";
    hInp.className = "cap-hl";
    hInp.value = cap.highlight || "";
    hInp.placeholder = "Kata aksen";
    hInp.addEventListener("input", () => {
      cap.highlight = hInp.value;
      renderScenePills();
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "cap-del";
    del.textContent = "×";
    del.title = "Hapus caption";
    del.addEventListener("click", () => {
      state.videoPlan.captions.splice(idx, 1);
      state.videoPlan.words = wordsFromCaptions(state.videoPlan.captions);
      renderCaptionEditor();
      renderScenePills();
    });

    row.append(sInp, eInp, tInp, hInp, del);
    els.captionList.appendChild(row);
  });
}

function syncVideoInputs() {
  els.inpVidWatermark.value = state.vidWatermark || "";
  els.inpOrigVol.value = String(state.origVolume);
  els.origVolLabel.textContent = `${Math.round(state.origVolume * 100)}%`;
  els.inpSubOffset.value = String(state.subtitleOffset);
  els.subOffsetLabel.textContent = `${state.subtitleOffset >= 0 ? "+" : ""}${state.subtitleOffset.toFixed(2)}d`;
  els.inpVidCtaText.value = state.videoPlan.cta?.text || "";
  els.inpVidCtaSub.value = state.videoPlan.cta?.subtext || "";
  renderCaptionEditor();
  renderScenePills();
}

async function loadVideoSource(url, blob, name, plan = null) {
  state.videoUrl = url;
  state.videoBlob = blob;
  state.videoName = name;
  sourceVideo.src = url;
  sourceVideo.load();

  await new Promise((resolve, reject) => {
    const onReady = () => {
      sourceVideo.removeEventListener("error", onErr);
      resolve();
    };
    const onErr = () => {
      sourceVideo.removeEventListener("loadedmetadata", onReady);
      reject(new Error("Video gagal dimuat di browser."));
    };
    if (sourceVideo.readyState >= 1) return resolve();
    sourceVideo.addEventListener("loadedmetadata", onReady, { once: true });
    sourceVideo.addEventListener("error", onErr, { once: true });
  });

  state.videoDuration = sourceVideo.duration || 16;
  els.scrubber.max = String(state.videoDuration);
  els.videoMetaBadge.textContent = `${name} · ${state.videoDuration.toFixed(1)}s (${sourceVideo.videoWidth}×${sourceVideo.videoHeight})`;

  if (plan) {
    state.videoPlan = clonePlan(plan);
    state.videoPlan.duration = state.videoDuration;
  } else {
    state.videoPlan = buildFallbackPlan(state.videoDuration, els.inpVideoHint.value);
  }
  syncVideoInputs();

  sourceVideo.currentTime = 0.4;
  if (state.mode === "video" && state.playing) {
    sourceVideo.play().catch(() => {});
  }
}

async function resyncPlanToVideoSpeech(customTranscript = "") {
  if (!state.videoBlob) return null;
  const fine = await detectFineSpeechRegions(state.videoBlob);
  const text =
    customTranscript ||
    state.videoPlan.transcript ||
    (state.videoPlan.captions || []).map((c) => c.text).join(" ");
  const aligned = alignTranscriptToSpeech(text, fine.speechRegions, fine.duration);
  if (aligned.words.length) {
    state.videoPlan.transcript = text;
    state.videoPlan.words = aligned.words;
    state.videoPlan.captions = aligned.captions;
    // Geser kartu harga & CTA agar otomatis mengikuti kata yang terdeteksi
    const findWordTime = (re) => aligned.words.find((w) => re.test(w[0]));
    const wBaterai = findWordTime(/baterai|12|dua/i);
    const wBass = findWordTime(/bass/i);
    const wPromo = findWordTime(/promo|seratus|100/i);
    const wCta = findWordTime(/buruan|cek/i);
    if (state.videoPlan.price && wPromo) {
      state.videoPlan.price.start = wPromo[1];
      state.videoPlan.price.end = wCta ? Math.max(wPromo[1] + 0.8, wCta[1]) : Math.min(fine.duration, wPromo[1] + 2.2);
    }
    if (state.videoPlan.cta && wCta) {
      state.videoPlan.cta.start = wCta[1];
      state.videoPlan.cta.end = fine.duration;
    }
    if (state.videoPlan.callouts && state.videoPlan.callouts.length >= 4 && wBaterai && wBass && wPromo) {
      state.videoPlan.callouts[2].start = wBaterai[1];
      state.videoPlan.callouts[2].end = wBass[1];
      state.videoPlan.callouts[3].start = wBass[1];
      state.videoPlan.callouts[3].end = wPromo[1];
    }
  }
  syncVideoInputs();
  return aligned;
}

async function loadSampleFlowVideo() {
  els.aiStatusText.textContent = "Memuat video Flow dengan word-level timestamps asli...";
  try {
    const res = await fetch(SAMPLE_VIDEO_URL);
    if (!res.ok) throw new Error("File sample tidak ditemukan.");
    const blob = await res.blob();
    await loadVideoSource(SAMPLE_VIDEO_URL, blob, "demo-earbuds-ugc.mp4", SAMPLE_VIDEO_PLAN);
    els.aiStatusText.textContent = `Timing presisi aktif: ${SAMPLE_VIDEO_PLAN.words.length} kata force-aligned (gemini-transcribe-1).`;
  } catch (err) {
    els.aiStatusText.textContent = `Gagal memuat sample: ${err.message}`;
  }
}

async function analyzeCurrentVideoWithGemini() {
  if (state.analyzing || !state.videoBlob) {
    els.aiStatusText.textContent = "Muat atau upload video terlebih dahulu.";
    return;
  }
  state.analyzing = true;
  els.analyzeAiBtn.disabled = true;
  els.aiStatusText.textContent = "Mengekstrak audio 16 kHz untuk word-level timestamps...";

  try {
    const extracted = await extractAudioForAi(state.videoBlob);

    // Mode Hybrid 1: Ekstensi Chrome -> Gemini Canvas (tanpa API key, tanpa server.js)
    if (state.aiSource === "canvas") {
      await analyzeViaGeminiCanvas(extracted);
      return;
    }

    // Mode Hybrid 2: Web app lokal -> .env API (gemini-transcribe-1 word-level timestamps)
    if (!state.geminiReady) {
      els.aiStatusText.textContent = `GEMINI_API_KEY di .env belum diisi.`;
      return;
    }

    els.aiStatusText.textContent = `Memanggil gemini-transcribe-1 (word timestamps) & Sutradara AI secara paralel...`;
    const res = await fetch("/api/analyze-audio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64: extracted.audioBase64,
        mimeType: extracted.mimeType,
        duration: extracted.duration,
        productHint: els.inpVideoHint.value.trim(),
      }),
      signal: AbortSignal.timeout(45000),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "Analisis gagal");

    if (data.model) {
      state.geminiModel = data.model;
      els.geminiStatusChip.className = "chip-free";
      els.geminiStatusChip.textContent = `Gemini .env: Siap (${data.transcribeModel || data.model})`;
    }

    const plan = data.plan;
    plan.timingSource = data.timingSource;

    if (data.timingSource === "word_timestamps" && Array.isArray(plan.words) && plan.words.length) {
      state.videoPlan = plan;
      syncVideoInputs();
      sourceVideo.currentTime = 0;
      els.aiStatusText.textContent = `Presisi word-level! ${plan.words.length} kata dari ${data.transcribeModel} + Sutradara ${data.model} (${(data.ms / 1000).toFixed(1)}d).`;
    } else {
      // Fallback ke alignToPauses lokal jika Interactions API sedang gangguan
      const rawText = plan.transcript || (plan.captions || []).map((c) => c.text).join(" ");
      const aligned = alignTranscriptToSpeech(rawText, extracted.speechRegions, extracted.duration);
      plan.words = aligned.words;
      plan.captions = aligned.captions.length ? aligned.captions : plan.captions;
      state.videoPlan = plan;
      syncVideoInputs();
      sourceVideo.currentTime = 0;
      els.aiStatusText.textContent = `Selesai via ${data.model} (${(data.ms / 1000).toFixed(1)}d, fallback alignToPauses: ${aligned.words.length} kata).`;
    }
  } catch (err) {
    const msg = err.name === "TimeoutError" ? "Request timeout (>45s) — coba klik lagi." : err.message;
    els.aiStatusText.textContent = `Gagal: ${msg}`;
  } finally {
    state.analyzing = false;
    els.analyzeAiBtn.disabled = false;
  }
}

function syncInputsFromState() {
  els.inpBadge.value = state.badge;
  els.inpWatermark.value = state.watermark;
  els.inpName.value = state.name;
  els.inpSubtitle.value = state.subtitle;
  els.inpFeat1.value = state.features[0] || "";
  els.inpFeat2.value = state.features[1] || "";
  els.inpFeat3.value = state.features[2] || "";
  els.inpPriceNormal.value = state.priceNormal || "";
  els.inpPricePromo.value = state.pricePromo || "";
  els.inpCta.value = state.cta;
  els.inpCtaNote.value = state.ctaNote;
}

async function applyPreset(preset) {
  state.presetId = preset.id;
  state.styleId = preset.styleId;
  state.badge = preset.badge;
  state.watermark = preset.watermark;
  state.name = preset.name;
  state.subtitle = preset.subtitle;
  state.features = [...preset.features];
  state.priceNormal = preset.priceNormal;
  state.pricePromo = preset.pricePromo;
  state.cta = preset.cta;
  state.ctaNote = preset.ctaNote;

  const loaded = [];
  for (const url of preset.images) {
    const bitmap = await loadImageBitmapFromUrl(url);
    loaded.push({ url, bitmap, name: `${preset.label}.svg` });
  }
  state.photos = loaded;
  state.playTime = 0.65;

  await loadStyleFonts(getStyleById(state.styleId));
  syncInputsFromState();
  renderPresets();
  renderStyles();
  renderPhotoStrip();
  rebuildTimeline();
}

function bindTextInputs() {
  const map = [
    [els.inpBadge, (v) => (state.badge = v)],
    [els.inpWatermark, (v) => (state.watermark = v)],
    [els.inpName, (v) => (state.name = v)],
    [els.inpSubtitle, (v) => (state.subtitle = v)],
    [els.inpFeat1, (v) => (state.features[0] = v)],
    [els.inpFeat2, (v) => (state.features[1] = v)],
    [els.inpFeat3, (v) => (state.features[2] = v)],
    [els.inpPriceNormal, (v) => (state.priceNormal = Number(v) || 0)],
    [els.inpPricePromo, (v) => (state.pricePromo = Number(v) || 0)],
    [els.inpCta, (v) => (state.cta = v)],
    [els.inpCtaNote, (v) => (state.ctaNote = v)],
  ];
  map.forEach(([el, setter]) => {
    el.addEventListener("input", () => {
      setter(el.value);
      rebuildTimeline();
    });
  });

  els.inpVidWatermark.addEventListener("input", () => (state.vidWatermark = els.inpVidWatermark.value));
  els.inpOrigVol.addEventListener("input", () => {
    state.origVolume = Number(els.inpOrigVol.value);
    els.origVolLabel.textContent = `${Math.round(state.origVolume * 100)}%`;
    sourceVideo.volume = Math.min(1, state.origVolume);
  });
  els.inpSubOffset.addEventListener("input", () => {
    state.subtitleOffset = Number(els.inpSubOffset.value) || 0;
    els.subOffsetLabel.textContent = `${state.subtitleOffset >= 0 ? "+" : ""}${state.subtitleOffset.toFixed(2)}d`;
  });
  els.inpVidCtaText.addEventListener("input", () => {
    if (!state.videoPlan.cta) {
      state.videoPlan.cta = { start: Math.max(0, state.videoDuration - 2.6), end: state.videoDuration, text: "", subtext: "" };
    }
    state.videoPlan.cta.text = els.inpVidCtaText.value;
  });
  els.inpVidCtaSub.addEventListener("input", () => {
    if (!state.videoPlan.cta) {
      state.videoPlan.cta = { start: Math.max(0, state.videoDuration - 2.6), end: state.videoDuration, text: "Cek Sekarang", subtext: "" };
    }
    state.videoPlan.cta.subtext = els.inpVidCtaSub.value;
  });

  els.chkVidZoom.addEventListener("change", () => (state.vidZoom = els.chkVidZoom.checked));
  els.chkVidCaptions.addEventListener("change", () => (state.vidCaptions = els.chkVidCaptions.checked));
  els.chkVidCallouts.addEventListener("change", () => (state.vidCallouts = els.chkVidCallouts.checked));
  els.chkVidCta.addEventListener("change", () => (state.vidCta = els.chkVidCta.checked));
  els.chkVidSfx.addEventListener("change", () => (state.vidSfx = els.chkVidSfx.checked));
}

function bindControls() {
  els.modeVideoBtn.addEventListener("click", () => setMode("video"));
  els.modePhotoBtn.addEventListener("click", () => setMode("photo"));

  els.loadSampleVideoBtn.addEventListener("click", loadSampleFlowVideo);
  els.analyzeAiBtn.addEventListener("click", analyzeCurrentVideoWithGemini);
  els.openCanvasBtn.addEventListener("click", async () => {
    if (!canvasApi && IS_EXTENSION) canvasApi = await import("./lib/canvas.js");
    if (canvasApi) canvasApi.openCanvas();
  });
  els.resyncSpeechBtn.addEventListener("click", async () => {
    els.aiStatusText.textContent = "Menyinkronkan kata ke jeda suara asli...";
    try {
      const aligned = await resyncPlanToVideoSpeech();
      if (aligned) els.aiStatusText.textContent = `Tersinkron ke ${aligned.regionCount} segmen suara asli (${aligned.words.length} kata).`;
    } catch (err) {
      els.aiStatusText.textContent = `Gagal sinkron: ${err.message}`;
    }
  });

  els.videoFileInput.addEventListener("change", async () => {
    const file = els.videoFileInput.files && els.videoFileInput.files[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      await loadVideoSource(url, file, file.name, null);
      els.aiStatusText.textContent = state.geminiReady
        ? "Video siap! Klik 'Analisis Otomatis dengan Gemini AI' untuk bikin caption & zoom sesuai suara."
        : "Video siap! Draft sementara dibuat (isi GEMINI_API_KEY di .env untuk analisis AI otomatis).";
    } catch (err) {
      els.aiStatusText.textContent = `Gagal memuat video: ${err.message}`;
    }
    els.videoFileInput.value = "";
  });

  els.addCapBtn.addEventListener("click", () => {
    const caps = state.videoPlan.captions || (state.videoPlan.captions = []);
    const lastEnd = caps.length ? caps[caps.length - 1].end : 0;
    const start = Math.min(state.videoDuration - 0.5, Number(lastEnd.toFixed(1)));
    const end = Math.min(state.videoDuration, Number((start + 2).toFixed(1)));
    caps.push({ start, end, text: "Caption baru di sini", highlight: "baru" });
    state.videoPlan.words = wordsFromCaptions(caps);
    renderCaptionEditor();
    renderScenePills();
  });

  els.photoInput.addEventListener("change", async () => {
    const files = [...(els.photoInput.files || [])].slice(0, Math.max(0, 5 - state.photos.length));
    for (const file of files) {
      const url = URL.createObjectURL(file);
      try {
        const bitmap = await loadImageBitmapFromUrl(url);
        state.photos.push({ url, bitmap, name: file.name });
      } catch (err) {
        console.warn("Gagal membaca foto:", err);
      }
    }
    els.photoInput.value = "";
    renderPhotoStrip();
    rebuildTimeline();
  });

  els.clearPhotosBtn.addEventListener("click", () => {
    state.photos = [];
    renderPhotoStrip();
    rebuildTimeline();
  });

  els.durationGroup.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.duration = Number(btn.dataset.dur) || 15;
      els.durationGroup.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      rebuildTimeline();
    });
  });

  els.audioGroup.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.audioMode = btn.dataset.audio;
      els.audioGroup.querySelectorAll(".seg-btn").forEach((b) => b.classList.toggle("active", b === btn));
      els.customAudioBox.hidden = state.audioMode !== "custom";
    });
  });

  els.audioFileInput.addEventListener("change", async () => {
    const file = els.audioFileInput.files && els.audioFileInput.files[0];
    if (!file) return;
    els.audioFileName.textContent = `Memproses ${file.name}...`;
    try {
      state.customAudioBuffer = await decodeFile(file);
      state.customAudioName = file.name;
      els.audioFileName.textContent = `${file.name} (${state.customAudioBuffer.duration.toFixed(1)}s)`;
    } catch (err) {
      els.audioFileName.textContent = `Gagal membaca audio: ${err.message}`;
    }
  });

  els.playBtn.addEventListener("click", () => {
    state.playing = !state.playing;
    els.playBtn.textContent = state.playing ? "⏸" : "▶";
    if (state.mode === "video" && sourceVideo.src) {
      if (state.playing) sourceVideo.play().catch(() => {});
      else sourceVideo.pause();
    }
  });

  els.muteBtn.addEventListener("click", () => {
    state.videoMuted = !state.videoMuted;
    sourceVideo.muted = state.videoMuted;
    els.muteBtn.textContent = state.videoMuted ? "🔇" : "🔊";
    if (!state.videoMuted && state.playing && state.mode === "video") {
      sourceVideo.play().catch(() => {});
    }
  });

  els.scrubber.addEventListener("input", () => {
    const v = Number(els.scrubber.value) || 0;
    if (state.mode === "video") {
      sourceVideo.currentTime = v;
    } else {
      state.playTime = v;
    }
  });

  els.renderBtn.addEventListener("click", onRenderClick);
}

function slugify(s) {
  return String(s || "produk")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32) || "produk";
}

async function onRenderClick() {
  if (state.rendering) return;
  state.rendering = true;
  els.renderBtn.disabled = true;
  els.progressBox.hidden = false;
  els.downloadBox.hidden = true;
  els.progressFill.style.width = "0%";
  els.progressText.textContent = "Menyiapkan font, audio & encoder MP4 lokal...";

  try {
    const hd = els.resSelect.value === "1080";
    const { width, height } = getRatioSpec(state.ratio, hd);
    let blob;
    let fileName;

    if (state.mode === "video") {
      if (!state.videoBlob) throw new Error("Muat atau upload video terlebih dahulu.");
      sourceVideo.pause();
      blob = await exportVideoMp4({
        videoUrl: state.videoUrl,
        videoFileOrBlob: state.videoBlob,
        plan: state.videoPlan,
        opts: getVideoOpts(),
        width,
        height,
        fps: 24,
        onProgress: (p) => {
          const pct = Math.round(p * 100);
          els.progressFill.style.width = `${pct}%`;
          els.progressText.textContent = `Merender MP4 (Mode Video): ${pct}%`;
        },
      });
      fileName = `${slugify(state.videoName.replace(/\.[^.]+$/, ""))}-motion-${state.ratio.replace(":", "x")}-${els.resSelect.value}p.mp4`;
    } else {
      if (!timeline) throw new Error("Timeline belum siap.");
      blob = await exportPromoMp4({
        timeline,
        data: getPromoData(),
        width,
        height,
        fps: 30,
        audioMode: state.audioMode,
        customAudioBuffer: state.audioMode === "custom" ? state.customAudioBuffer : null,
        onProgress: (p) => {
          const pct = Math.round(p * 100);
          els.progressFill.style.width = `${pct}%`;
          els.progressText.textContent = `Merender MP4 (Mode Foto): ${pct}%`;
        },
      });
      fileName = `${slugify(state.name)}-${state.ratio.replace(":", "x")}-${els.resSelect.value}p.mp4`;
    }

    if (state.lastBlobUrl) URL.revokeObjectURL(state.lastBlobUrl);
    state.lastBlobUrl = URL.createObjectURL(blob);
    els.resultVideo.src = state.lastBlobUrl;
    els.downloadLink.href = state.lastBlobUrl;
    els.downloadLink.download = fileName;
    els.downloadBox.hidden = false;
    els.progressText.textContent = `Selesai! ${(blob.size / (1024 * 1024)).toFixed(2)} MB — siap diunduh.`;
  } catch (err) {
    els.progressText.textContent = `Gagal render: ${err.message}`;
  } finally {
    state.rendering = false;
    els.renderBtn.disabled = false;
    if (state.mode === "video" && state.playing && sourceVideo.src) {
      sourceVideo.play().catch(() => {});
    }
  }
}

function tick(ts) {
  if (!lastFrameTs) lastFrameTs = ts;
  const dt = Math.min(0.08, (ts - lastFrameTs) / 1000);
  lastFrameTs = ts;

  const W = els.previewCanvas.width;
  const H = els.previewCanvas.height;

  if (state.mode === "video") {
    const t = sourceVideo.currentTime || 0;
    const dur = state.videoDuration || 16;
    renderVideoFrame(ctx, sourceVideo, state.videoPlan, getVideoOpts(), t, W, H);
    if (!state.rendering) els.scrubber.value = t.toFixed(2);
    els.timeLabel.textContent = `${t.toFixed(1)} / ${dur.toFixed(1)}s`;
    const activeCap = (state.videoPlan.captions || []).findIndex((c) => t >= c.start && t < c.end);
    const inCta = state.videoPlan.cta && t >= state.videoPlan.cta.start;
    els.sceneBadge.textContent = inCta ? "CTA" : activeCap >= 0 ? `Caption ${activeCap + 1}` : "Video";
    els.sceneTimeline.querySelectorAll(".scene-pill").forEach((pill, i) => {
      pill.classList.toggle("active", inCta ? i === (state.videoPlan.captions || []).length : i === activeCap);
    });
  } else if (timeline) {
    if (state.playing && !state.rendering) {
      state.playTime = (state.playTime + dt) % timeline.total;
      els.scrubber.value = state.playTime.toFixed(2);
    }
    renderPromoFrame(ctx, timeline, getPromoData(), state.playTime, W, H);
    els.timeLabel.textContent = `${state.playTime.toFixed(1)} / ${timeline.total}s`;
    const activeIdx = Math.max(0, timeline.scenes.findIndex((s) => state.playTime >= s.start && state.playTime < s.end));
    els.sceneBadge.textContent = sceneLabel(timeline.scenes[activeIdx]);
    els.sceneTimeline.querySelectorAll(".scene-pill").forEach((pill, i) => {
      pill.classList.toggle("active", i === activeIdx);
    });
  }

  requestAnimationFrame(tick);
}

(async () => {
  updateCanvasSize();
  renderRatios();
  bindTextInputs();
  bindControls();
  await checkGeminiConfig();
  await applyPreset(SAMPLE_PRESETS[0]);
  setMode("video");
  await loadSampleFlowVideo();
  requestAnimationFrame(tick);
})();
