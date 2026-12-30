/**
 * Mesin Mode Video (AI Editor ala Auto Motion):
 * - Video pengguna (atau sample Google Flow) + rencana JSON (Gemini AI / pre-analyzed / manual)
 * - Auto punch-zoom, keyword-highlighted captions, headroom callout badges,
 *   floating promo price card (coret harga), pulsing CTA button + animated click cursor.
 * - Dipakai bersama oleh Live Preview (sinkron audio asli) & Export MP4 WebCodecs lokal.
 */
import {
  Output,
  Mp4OutputFormat,
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  getFirstEncodableVideoCodec,
  getFirstEncodableAudioCodec,
} from "./vendor/mediabunny.min.mjs";
import { oneShot, normalize } from "./lib/sfx-bank.js";
import { decodeFile, resample, encodeWav, detectSpeech } from "./lib/audio.js";
import { alignToPauses } from "./lib/scenes.js";
import { drawSubtitles, normSub } from "./lib/subtitle.js";
import { getStyleById, loadStyleFonts } from "./promo-styles.js";

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const easeOut = (x) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
};
const backOut = (x) => {
  const t = clamp01(x) - 1;
  return 1 + 2.5 * t ** 3 + 1.5 * t ** 2;
};

function formatRupiah(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return "Rp" + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export const SAMPLE_VIDEO_URL = "samples/demo-earbuds-ugc.mp4";

// Timestamp force-aligned asli hasil gemini-transcribe-1 untuk demo-earbuds-ugc.mp4
// (end dipotong maks +0.9s dari start agar highlight tidak menggantung saat jeda/cut)
const SAMPLE_WORDS = [
  ["Masih", 0.47, 0.71],
  ["pakai", 0.71, 0.99],
  ["earbuds", 0.99, 1.51],
  ["yang", 1.51, 1.67],
  ["suaranya", 1.67, 2.23],
  ["cempreng", 2.23, 2.91],
  ["dan", 2.91, 3.27],
  ["cepat", 3.27, 3.55],
  ["lowbat?", 3.55, 4.35],
  ["Stop", 4.83, 5.15],
  ["dulu,", 5.15, 5.65],
  ["cobain", 5.79, 6.35],
  ["yang", 6.35, 6.51],
  ["satu", 6.51, 6.83],
  ["ini.", 6.83, 7.55],
  ["Baterainya", 9.11, 9.59],
  ["awet", 9.59, 9.95],
  ["12", 9.95, 10.47],
  ["jam,", 10.47, 10.95],
  ["bassnya", 11.11, 11.47],
  ["nendang,", 11.47, 12.1],
  ["dan", 12.23, 12.43],
  ["lagi", 12.43, 12.67],
  ["promo", 12.67, 13.03],
  ["100", 13.03, 13.31],
  ["ribuan", 13.31, 13.75],
  ["aja.", 13.75, 14.18],
  ["Buruan", 14.23, 14.59],
  ["cek", 14.59, 14.79],
  ["sekarang.", 14.79, 15.25],
];

export function captionsFromWords(words) {
  const captions = [];
  let cur = [];
  for (let i = 0; i < (words || []).length; i++) {
    cur.push(words[i]);
    const isPunct = /[.!?,;:]$/.test(words[i][0]);
    if (cur.length >= 5 || isPunct || i === words.length - 1) {
      const text = cur.map((w) => w[0]).join(" ");
      const longest = [...cur].sort(
        (a, b) => b[0].replace(/[^a-zA-Z0-9]/g, "").length - a[0].replace(/[^a-zA-Z0-9]/g, "").length
      )[0];
      captions.push({
        start: cur[0][1],
        end: cur[cur.length - 1][2],
        text,
        highlight: longest ? longest[0].replace(/[.,!?;:]+$/, "") : "",
      });
      cur = [];
    }
  }
  return captions;
}

export const SAMPLE_VIDEO_PLAN = {
  duration: 16.0,
  transcript:
    "Masih pakai earbuds yang suaranya cempreng dan cepat lowbat? Stop dulu, cobain yang satu ini. Baterainya awet 12 jam, bassnya nendang, dan lagi promo 100 ribuan aja. Buruan cek sekarang.",
  summary: "UGC promo earbuds nirkabel Bahasa Indonesia dari Google Flow (Veo) dengan hook masalah, keunggulan 12 jam & bass, harga promo 100rb-an, dan CTA.",
  timingSource: "word_timestamps",
  words: SAMPLE_WORDS,
  captions: captionsFromWords(SAMPLE_WORDS),
  zooms: [
    { start: 0.45, end: 2.9, scale: 1.07, reason: "Hook pembuka" },
    { start: 2.9, end: 4.5, scale: 1.13, reason: "Penekanan masalah lowbat" },
    { start: 4.8, end: 7.6, scale: 1.05, reason: "Tunjuk produk" },
    { start: 9.05, end: 11.1, scale: 1.11, reason: "Jump cut & fitur baterai" },
    { start: 12.6, end: 14.2, scale: 1.09, reason: "Penekanan harga promo" },
    { start: 14.2, end: 16.0, scale: 1.04, reason: "Framing CTA" },
  ],
  callouts: [
    { start: 0.45, end: 4.45, badge: "MASALAH UMUM", title: "SUARA CEMPRENG?" },
    { start: 4.8, end: 7.65, badge: "SOLUSI HEMAT", title: "EARBUDS ANC PRO" },
    { start: 9.05, end: 11.08, badge: "KEUNGGULAN 01", title: "BATERAI 12 JAM" },
    { start: 11.1, end: 12.65, badge: "KEUNGGULAN 02", title: "BASS NENDANG" },
  ],
  price: {
    start: 12.67,
    end: 14.22,
    label: "PROMO HARI INI",
    normal: 249000,
    promo: 109000,
    promoText: "Rp100rb-an",
  },
  cta: {
    start: 14.23,
    end: 16.0,
    text: "Cek Promo Sekarang",
    subtext: "Klik keranjang sebelum stok habis",
  },
  sfx: [
    { t: 0.45, id: "punch", vol: 0.34 },
    { t: 2.23, id: "pop", vol: 0.32 },
    { t: 4.83, id: "whoosh", vol: 0.36 },
    { t: 9.08, id: "swoosh_up", vol: 0.38 },
    { t: 11.11, id: "pop", vol: 0.3 },
    { t: 12.67, id: "sub_drop", vol: 0.42 },
    { t: 13.03, id: "cash", vol: 0.38 },
    { t: 14.23, id: "chime", vol: 0.4 },
    { t: 15.1, id: "tap_soft", vol: 0.35 },
  ],
};

export function clonePlan(plan) {
  return JSON.parse(JSON.stringify(plan));
}

export function buildFallbackPlan(duration = 15, hint = "") {
  const dur = Math.max(2, Number(duration) || 15);
  const seg = dur / 3;
  return {
    duration: Number(dur.toFixed(2)),
    summary: hint ? `Draft cepat untuk: ${hint}` : "Draft timeline otomatis (tanpa Gemini API key).",
    captions: [
      { start: 0.0, end: Number(seg.toFixed(2)), text: hint ? `Kenalin, ${hint}!` : "Stop scroll dulu sebentar!", highlight: hint ? hint.split(" ")[0] : "Stop scroll" },
      { start: Number(seg.toFixed(2)), end: Number((seg * 2).toFixed(2)), text: "Kualitas mantap, harga bersahabat.", highlight: "mantap" },
      { start: Number((seg * 2).toFixed(2)), end: Number(dur.toFixed(2)), text: "Buruan cek promo sekarang!", highlight: "cek promo" },
    ],
    zooms: [
      { start: 0.0, end: Number(seg.toFixed(2)), scale: 1.07, reason: "Hook" },
      { start: Number(seg.toFixed(2)), end: Number((seg * 2).toFixed(2)), scale: 1.11, reason: "Poin utama" },
      { start: Number((seg * 2).toFixed(2)), end: Number(dur.toFixed(2)), scale: 1.05, reason: "CTA" },
    ],
    callouts: [
      { start: 0.15, end: Number(seg.toFixed(2)), badge: "FLASH SALE", title: (hint || "PRODUK FAVORIT").toUpperCase().slice(0, 22) },
    ],
    price: null,
    cta: {
      start: Number(Math.max(0, dur - 2.6).toFixed(2)),
      end: Number(dur.toFixed(2)),
      text: "Cek Sekarang",
      subtext: "Promo terbatas hari ini",
    },
    sfx: [
      { t: 0.08, id: "whoosh", vol: 0.34 },
      { t: Number(seg.toFixed(2)), id: "pop", vol: 0.3 },
      { t: Number(Math.max(0, dur - 2.6).toFixed(2)), id: "chime", vol: 0.38 },
    ],
  };
}

function getActiveZoom(zooms, t, enabled) {
  if (!enabled || !Array.isArray(zooms)) return 1;
  const z = zooms.find((item) => t >= item.start && t < item.end);
  if (!z) return 1;
  const local = t - z.start;
  const dur = Math.max(0.2, z.end - z.start);
  const rampIn = easeOut(local / 0.22);
  const creep = 0.025 * (local / dur);
  return 1 + (z.scale - 1) * rampIn + creep;
}

function drawCoverVideo(ctx, videoEl, W, H, zoom = 1) {
  const vw = videoEl.videoWidth || 720;
  const vh = videoEl.videoHeight || 1280;
  const baseScale = Math.max(W / vw, H / vh);
  const s = baseScale * zoom;
  const dw = vw * s;
  const dh = vh * s;
  // Jangkar zoom sedikit di atas tengah (38%) agar mata & wajah pembicara selalu di posisi bagus
  const dx = (W - dw) / 2;
  const dy = (H - dh) * 0.38;
  ctx.drawImage(videoEl, dx, dy, dw, dh);
}

function drawVignettes(ctx, style, W, H) {
  // Gradien halus atas & bawah agar teks/callout selalu tajam terbaca tanpa merusak wajah
  const topG = ctx.createLinearGradient(0, 0, 0, H * 0.27);
  topG.addColorStop(0, "rgba(4, 7, 15, 0.72)");
  topG.addColorStop(1, "rgba(4, 7, 15, 0)");
  ctx.fillStyle = topG;
  ctx.fillRect(0, 0, W, H * 0.27);

  const botG = ctx.createLinearGradient(0, H * 0.56, 0, H);
  botG.addColorStop(0, "rgba(4, 7, 15, 0)");
  botG.addColorStop(0.55, "rgba(4, 7, 15, 0.45)");
  botG.addColorStop(1, "rgba(4, 7, 15, 0.85)");
  ctx.fillStyle = botG;
  ctx.fillRect(0, H * 0.56, W, H * 0.44);

  // Subtle accent edge glow
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.08, 10, W * 0.5, H * 0.08, W * 0.6);
  glow.addColorStop(0, hexAlpha(style.accent, 0.16));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H * 0.32);
}

function hexAlpha(hex, alpha) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
  if (!m) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

function drawTopCallout(ctx, callout, style, t, W, H) {
  const local = t - callout.start;
  const dur = Math.max(0.2, callout.end - callout.start);
  const outFade = local > dur - 0.18 ? clamp01((dur - local) / 0.18) : 1;
  const enter = backOut(local / 0.28);
  const cx = W * 0.5;
  const portrait = H >= W;
  const badgeY = portrait ? H * 0.078 : H * 0.095;
  const titleY = portrait ? H * 0.132 : H * 0.175;

  ctx.save();
  ctx.globalAlpha = outFade;

  if (callout.badge) {
    const bfs = Math.round(Math.min(W, H) * 0.031);
    ctx.save();
    ctx.translate(cx, badgeY);
    ctx.scale(enter, enter);
    ctx.font = `800 ${bfs}px ${style.fontBody}`;
    const label = callout.badge.toUpperCase();
    const tw = ctx.measureText(label).width;
    const bw = tw + bfs * 1.65;
    const bh = bfs * 1.75;
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 14;
    ctx.fillStyle = style.badgeBg;
    roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.fillStyle = style.badgeInk;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  if (callout.title) {
    const slideY = (1 - easeOut(local / 0.26)) * -18;
    let tfs = Math.round(Math.min(W, H) * (portrait ? 0.078 : 0.072));
    const maxW = W * 0.88;
    ctx.font = `900 ${tfs}px ${style.fontDisplay}`;
    while (tfs > 22 && ctx.measureText(callout.title.toUpperCase()).width > maxW) {
      tfs = Math.floor(tfs * 0.92);
      ctx.font = `900 ${tfs}px ${style.fontDisplay}`;
    }
    ctx.save();
    ctx.translate(cx, titleY + slideY);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(5, tfs * 0.16);
    ctx.strokeStyle = "rgba(5, 8, 16, 0.86)";
    const upper = callout.title.toUpperCase();
    ctx.strokeText(upper, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(upper, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

function drawPriceOverlay(ctx, price, style, t, W, H) {
  const local = t - price.start;
  const dur = Math.max(0.4, price.end - price.start);
  const outFade = local > dur - 0.18 ? clamp01((dur - local) / 0.18) : 1;
  const pop = backOut(local / 0.3);
  const strikeP = easeInOut((local - 0.25) / 0.3);
  const portrait = H >= W;

  const cw = portrait ? W * 0.86 : W * 0.5;
  const ch = portrait ? H * 0.132 : H * 0.22;
  const cx = W * 0.5;
  const cy = portrait ? H * 0.125 : H * 0.16;

  ctx.save();
  ctx.globalAlpha = outFade;
  ctx.translate(cx, cy);
  ctx.scale(pop, pop);

  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = "rgba(7, 11, 22, 0.88)";
  roundRectPath(ctx, -cw / 2, -ch / 2, cw, ch, 22);
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.strokeStyle = style.accent;
  ctx.lineWidth = Math.max(2.5, W * 0.0045);
  ctx.stroke();

  // Label kecil atas kartu harga
  const lfs = Math.round(ch * 0.16);
  ctx.font = `800 ${lfs}px ${style.fontBody}`;
  ctx.fillStyle = style.accent;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText((price.label || "PROMO HARI INI").toUpperCase(), 0, -ch * 0.27);

  // Harga normal coret + harga promo (auto-fit agar tidak pernah keluar dari kotak)
  const mainY = ch * 0.14;
  const pText = price.promoText || formatRupiah(price.promo);
  const maxInnerW = cw * 0.88;
  let pfs = Math.round(ch * 0.34);

  if (price.normal > 0) {
    const nText = formatRupiah(price.normal);
    let nfs = Math.round(ch * 0.2);
    let nw = 0;
    let pw = 0;
    let gap = Math.max(14, cw * 0.04);
    while (pfs > 18) {
      ctx.font = `700 ${nfs}px ${style.fontBody}`;
      nw = ctx.measureText(nText).width;
      ctx.font = `900 ${pfs}px ${style.fontDisplay}`;
      pw = ctx.measureText(pText).width;
      if (nw + gap + pw <= maxInnerW) break;
      pfs = Math.floor(pfs * 0.9);
      nfs = Math.floor(nfs * 0.9);
      gap = Math.max(10, gap * 0.92);
    }
    const totalW = nw + gap + pw;
    const nx = -totalW / 2 + nw / 2;
    const px = -totalW / 2 + nw + gap + pw / 2;

    ctx.font = `700 ${nfs}px ${style.fontBody}`;
    ctx.fillStyle = "#cbd5e1";
    ctx.fillText(nText, nx, mainY);

    if (strikeP > 0) {
      ctx.strokeStyle = style.strikeColor;
      ctx.lineWidth = Math.max(3.5, nfs * 0.16);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(nx - nw * 0.54, mainY + nfs * 0.14);
      ctx.lineTo(nx - nw * 0.54 + nw * 1.08 * strikeP, mainY + nfs * 0.14 - nfs * 0.3 * strikeP);
      ctx.stroke();
    }

    ctx.font = `900 ${pfs}px ${style.fontDisplay}`;
    ctx.fillStyle = style.priceColor === "#e11d48" ? "#fb7185" : style.priceColor;
    ctx.fillText(pText, px, mainY);
  } else {
    ctx.font = `900 ${pfs}px ${style.fontDisplay}`;
    while (pfs > 18 && ctx.measureText(pText).width > maxInnerW) {
      pfs = Math.floor(pfs * 0.9);
      ctx.font = `900 ${pfs}px ${style.fontDisplay}`;
    }
    ctx.fillStyle = style.priceColor === "#e11d48" ? "#fb7185" : style.priceColor;
    ctx.fillText(pText, 0, mainY);
  }

  ctx.restore();
}

function tokenizeCaption(text, highlight) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const hl = String(highlight || "").trim().toLowerCase();
  const hlTokens = hl ? hl.split(/\s+/).filter(Boolean) : [];
  return words.map((word) => {
    const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
    const hit = hlTokens.some((h) => {
      const ch = h.replace(/[^a-z0-9]/g, "");
      return ch && (clean === ch || (ch.length >= 4 && clean.includes(ch)));
    });
    return { word, hit };
  });
}

function drawCaption(ctx, cap, style, t, W, H, hasCta) {
  const local = t - cap.start;
  const dur = Math.max(0.2, cap.end - cap.start);
  const enter = backOut(local / 0.22);
  const fadeOut = local > dur - 0.1 ? clamp01((dur - local) / 0.1) : 1;
  const portrait = H >= W;

  const fs = Math.round(Math.min(W, H) * (portrait ? 0.06 : 0.064));
  const maxW = W * 0.84;
  ctx.font = `800 ${fs}px ${style.fontBody}`;

  const tokens = tokenizeCaption(cap.text, cap.highlight);
  const lines = [];
  let cur = [];
  let curW = 0;
  const spaceW = ctx.measureText(" ").width;

  for (const tk of tokens) {
    const tw = ctx.measureText(tk.word).width;
    if (cur.length && curW + spaceW + tw > maxW) {
      lines.push(cur);
      cur = [tk];
      curW = tw;
    } else {
      cur.push(tk);
      curW += (cur.length > 1 ? spaceW : 0) + tw;
    }
  }
  if (cur.length) lines.push(cur);

  const lineH = fs * 1.32;
  const boxH = lines.length * lineH + fs * 0.6;
  const chipPad = fs * 0.18;
  const extraGap = fs * 0.12;
  const measureLine = (ln) =>
    ln.reduce((acc, tk, i) => {
      const prevHit = i > 0 ? ln[i - 1].hit : false;
      const sep = i === 0 ? 0 : spaceW + (tk.hit !== prevHit ? extraGap : 0);
      return acc + sep + ctx.measureText(tk.word).width;
    }, 0) + (ln.some((tk) => tk.hit) ? chipPad * 2 : 0);
  const widest = Math.max(...lines.map(measureLine));
  const boxW = Math.min(W * 0.94, widest + fs * 0.96);
  const cx = W * 0.5;
  const cy = hasCta ? (portrait ? H * 0.7 : H * 0.66) : (portrait ? H * 0.78 : H * 0.8);

  ctx.save();
  ctx.globalAlpha = fadeOut;
  ctx.translate(cx, cy);
  ctx.scale(0.9 + 0.1 * enter, 0.9 + 0.1 * enter);

  // Pill kaca gelap di belakang subtitle agar tetap sangat jelas di HP
  ctx.fillStyle = "rgba(6, 10, 20, 0.76)";
  roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 18);
  ctx.fill();
  ctx.strokeStyle = hexAlpha(style.accent, 0.35);
  ctx.lineWidth = Math.max(1.5, W * 0.0028);
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  lines.forEach((ln, li) => {
    const lw = ln.reduce((acc, tk, i) => {
      const prevHit = i > 0 ? ln[i - 1].hit : false;
      const sep = i === 0 ? 0 : spaceW + (tk.hit !== prevHit ? extraGap : 0);
      return acc + sep + ctx.measureText(tk.word).width;
    }, 0);
    let x = -lw / 2;
    const y = -boxH / 2 + fs * 0.3 + lineH * (li + 0.5);

    // Hitung posisi tiap kata & gambar chip aksen gabungan untuk frasa highlight berurutan
    const placed = [];
    ln.forEach((tk, i) => {
      if (i > 0) {
        const prevHit = ln[i - 1].hit;
        x += spaceW + (tk.hit !== prevHit ? extraGap : 0);
      }
      const w = ctx.measureText(tk.word).width;
      placed.push({ ...tk, x, w });
      x += w;
    });

    for (let i = 0; i < placed.length; i++) {
      if (!placed[i].hit) continue;
      let j = i;
      while (j + 1 < placed.length && placed[j + 1].hit) j++;
      const rx = placed[i].x - chipPad;
      const rw = placed[j].x + placed[j].w - placed[i].x + chipPad * 2;
      ctx.fillStyle = style.badgeBg;
      roundRectPath(ctx, rx, y - fs * 0.55, rw, fs * 1.1, 10);
      ctx.fill();
      i = j;
    }

    placed.forEach((tk) => {
      if (tk.hit) {
        ctx.fillStyle = style.badgeInk;
        ctx.fillText(tk.word, tk.x, y + 1);
      } else {
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(3, fs * 0.1);
        ctx.strokeStyle = "rgba(0,0,0,0.65)";
        ctx.strokeText(tk.word, tk.x, y + 1);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(tk.word, tk.x, y + 1);
      }
    });
  });

  ctx.restore();
}

function drawCursor(ctx, x, y, size, clickProgress) {
  // Click ripple ring saat kursor menekan tombol CTA
  if (clickProgress > 0 && clickProgress < 1) {
    ctx.save();
    ctx.globalAlpha = (1 - clickProgress) * 0.9;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(3, size * 0.12);
    ctx.beginPath();
    ctx.arc(x, y, size * (0.4 + clickProgress * 1.4), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const pressScale = clickProgress > 0 && clickProgress < 0.28 ? 0.85 : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(pressScale, pressScale);
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, size * 1.05);
  ctx.lineTo(size * 0.28, size * 0.78);
  ctx.lineTo(size * 0.48, size * 1.18);
  ctx.lineTo(size * 0.65, size * 1.1);
  ctx.lineTo(size * 0.44, size * 0.71);
  ctx.lineTo(size * 0.82, size * 0.68);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.08);
  ctx.strokeStyle = "#0f172a";
  ctx.stroke();
  ctx.restore();
}

function drawCtaOverlay(ctx, cta, style, t, W, H) {
  const local = t - cta.start;
  const enter = backOut(local / 0.32);
  const pulse = 1 + Math.sin(t * 7.6) * 0.04;
  const portrait = H >= W;
  const cx = W * 0.5;
  const cy = portrait ? H * 0.835 : H * 0.83;

  const btnText = (cta.text || "Cek Sekarang").toUpperCase();
  const bfs = Math.round(Math.min(W, H) * 0.046);
  ctx.font = `900 ${bfs}px ${style.fontBody}`;
  const tw = ctx.measureText(btnText).width;
  const bw = Math.min(W * 0.82, tw + bfs * 2.2);
  const bh = bfs * 2.2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(enter * pulse, enter * pulse);
  ctx.shadowColor = "rgba(0,0,0,0.48)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  const grad = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
  grad.addColorStop(0, style.badgeBg);
  grad.addColorStop(1, style.accent2 === "#ffffff" ? style.badgeBg : style.accent2);
  ctx.fillStyle = grad;
  roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
  ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.fillStyle = style.ctaInk;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(btnText, 0, 2);
  ctx.restore();

  if (cta.subtext) {
    const sfs = Math.round(Math.min(W, H) * 0.028);
    ctx.save();
    ctx.globalAlpha = easeOut((local - 0.15) / 0.3);
    ctx.font = `700 ${sfs}px ${style.fontBody}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "rgba(0,0,0,0.78)";
    ctx.lineWidth = Math.max(3, sfs * 0.18);
    ctx.strokeText(cta.subtext, cx, cy + bh * 0.94);
    ctx.fillStyle = "#f8fafc";
    ctx.fillText(cta.subtext, cx, cy + bh * 0.94);
    ctx.restore();
  }

  // Animasi kursor meluncur masuk lalu menekan sisi kanan tombol CTA (tidak menutupi subteks)
  const slideP = easeOut((local - 0.28) / 0.55);
  const startX = cx + bw * 0.62;
  const startY = cy - bh * 0.45;
  const targetX = cx + bw * 0.41;
  const targetY = cy + bh * 0.02;
  const kx = startX + (targetX - startX) * slideP;
  const ky = startY + (targetY - startY) * slideP;
  const clickCycle = local > 0.85 ? ((local - 0.85) % 1.25) / 0.55 : 0;
  drawCursor(ctx, kx, ky, Math.round(Math.min(W, H) * 0.048), clickCycle <= 1 ? clickCycle : 0);
}

/**
 * Kunci transkrip kata-demi-kata ke gelombang suara asli memakai modul ai-konten:
 * lib/audio.js (detectSpeech) + lib/scenes.js (alignToPauses).
 * Mengembalikan daftar [[kata, mulai, selesai], ...] dan potongan caption yang akurat.
 */
export function alignTranscriptToSpeech(transcript, speechRegions, fallbackDur = 16) {
  const clean = String(transcript || "").trim();
  if (!clean) return { words: [], captions: [], regionCount: speechRegions.length };
  const regions = speechRegions.length ? speechRegions : [{ start: 0, end: fallbackDur }];
  const aligned = alignToPauses(clean, regions);
  const words = aligned
    .filter((w) => w.w && w.w.trim())
    .map((w) => [w.w.trim(), Number(w.s.toFixed(2)), Number(Math.max(w.s + 0.08, w.e).toFixed(2))]);

  // Pecah jadi potongan caption pendek (maks 5 kata atau berhenti di tanda baca)
  const captions = [];
  let cur = [];
  for (let i = 0; i < words.length; i++) {
    cur.push(words[i]);
    const isPunct = /[.!?,;:]$/.test(words[i][0]);
    if (cur.length >= 5 || isPunct || i === words.length - 1) {
      const text = cur.map((w) => w[0]).join(" ");
      const longest = [...cur].sort((a, b) => b[0].replace(/[^a-zA-Z0-9]/g, "").length - a[0].replace(/[^a-zA-Z0-9]/g, "").length)[0];
      captions.push({
        start: cur[0][1],
        end: cur[cur.length - 1][2],
        text,
        highlight: longest ? longest[0].replace(/[.,!?;:]+$/, "") : "",
      });
      cur = [];
    }
  }
  return { words, captions, regionCount: regions.length };
}

/**
 * Bangun ulang word-level timing untuk subtitle karaoke dari baris caption yang diedit manual.
 */
export function wordsFromCaptions(captions) {
  const out = [];
  for (const c of captions || []) {
    const tokens = String(c.text || "").trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const s = Math.max(0, Number(c.start) || 0);
    const e = Math.max(s + 0.25, Number(c.end) || s + 1.5);
    const weights = tokens.map((w) => Math.max(1, w.length));
    const total = weights.reduce((a, b) => a + b, 0);
    let cur = s;
    tokens.forEach((w, idx) => {
      const dur = ((weights[idx] / total) * (e - s));
      out.push([w, Number(cur.toFixed(2)), Number((cur + dur).toFixed(2))]);
      cur += dur;
    });
  }
  return out;
}

export async function detectFineSpeechRegions(fileOrBlob) {
  const buf = await decodeFile(fileOrBlob);
  const a16 = await resample(buf, 16000, 1);
  // Parameter presisi yang sama persis dengan ai-konten/app.js:1427
  const speechRegions = detectSpeech(a16, { maxGap: 0.03, keepGap: 0, minSpeech: 0.03 });
  return { duration: buf.duration, speechRegions, a16 };
}

function drawKaraokeSubtitle(ctx, words, style, t, W, H, hasCta) {
  if (!words || !words.length) return;
  // Sembunyikan subtitle saat jeda hening panjang (> 0.65s antar kalimat) agar tidak menggantung
  const lastWord = words[words.length - 1];
  if (t < words[0][1] - 0.05 || t > lastWord[2] + 0.55) return;
  const activeOrNextIdx = words.findIndex((w) => w[2] + 0.35 >= t);
  if (activeOrNextIdx > 0) {
    const prevEnd = words[activeOrNextIdx - 1][2];
    const nextStart = words[activeOrNextIdx][1];
    if (t > prevEnd + 0.35 && t < nextStart - 0.06 && nextStart - prevEnd > 0.65) return;
  }

  const portrait = H >= W;
  // Pakai langsung renderer subtitle karaoke dari ai-konten (lib/subtitle.js)
  const sub = normSub({
    size: portrait ? 0.88 : 0.92,
    color: "#ffffff",
    activeColor: style.accent,
    outlineColor: "#060a14",
    outline: 0.22,
    bg: true,
    upper: true,
    words: 4,
    font: style.id === "editorial-hangat" ? "playfair" : style.id === "pastel-ceria" ? "fredoka" : "poppins",
    pop: true,
    x: 0.5,
    y: hasCta ? (portrait ? 0.69 : 0.64) : (portrait ? 0.77 : 0.8),
  });
  drawSubtitles(ctx, words, t, W, H, sub, style.accent);
}

/**
 * Fungsi gambar tunggal untuk Live Preview dan Export MP4 Mode Video.
 */
export function renderVideoFrame(ctx, videoEl, plan, opts, t, W, H) {
  const style = getStyleById(opts.styleId);
  const dur = Math.max(0.5, Number(plan.duration) || Number(videoEl.duration) || 15);
  const ct = Math.max(0, Math.min(dur - 0.001, t));

  ctx.fillStyle = "#050811";
  ctx.fillRect(0, 0, W, H);

  if (videoEl && videoEl.readyState >= 2) {
    const zoom = getActiveZoom(plan.zooms, ct, opts.enableZoom !== false);
    drawCoverVideo(ctx, videoEl, W, H, zoom);
  }

  drawVignettes(ctx, style, W, H);

  const activePrice =
    opts.enableCallouts !== false && plan.price && ct >= plan.price.start && ct < plan.price.end ? plan.price : null;
  const activeCallout =
    !activePrice && opts.enableCallouts !== false && Array.isArray(plan.callouts)
      ? plan.callouts.find((c) => ct >= c.start && ct < c.end)
      : null;

  if (activePrice) drawPriceOverlay(ctx, activePrice, style, ct, W, H);
  else if (activeCallout) drawTopCallout(ctx, activeCallout, style, ct, W, H);

  const activeCta =
    opts.enableCta !== false && plan.cta && ct >= plan.cta.start && ct <= plan.cta.end ? plan.cta : null;
  const activeCaption =
    opts.enableCaptions !== false && Array.isArray(plan.captions)
      ? plan.captions.find((c) => ct >= c.start && ct < c.end)
      : null;

  if (opts.enableCaptions !== false) {
    // offset negatif (-0.15s) = subtitle muncul lebih cepat; positif (+0.15s) = lebih lambat
    const subT = Math.max(0, ct - (Number(opts.subtitleOffset) || 0));
    if (Array.isArray(plan.words) && plan.words.length) {
      drawKaraokeSubtitle(ctx, plan.words, style, subT, W, H, Boolean(activeCta));
    } else if (activeCaption) {
      drawCaption(ctx, activeCaption, style, subT, W, H, Boolean(activeCta));
    }
  }
  if (activeCta) drawCtaOverlay(ctx, activeCta, style, ct, W, H);

  if (opts.watermark) {
    const wfs = Math.round(Math.min(W, H) * 0.028);
    ctx.save();
    ctx.font = `700 ${wfs}px ${style.fontBody}`;
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.lineWidth = 3;
    ctx.strokeText(opts.watermark, W * 0.94, H * 0.032);
    ctx.fillStyle = "rgba(255,255,255,0.86)";
    ctx.fillText(opts.watermark, W * 0.94, H * 0.032);
    ctx.restore();
  }

  const barH = Math.max(5, Math.round(H * 0.006));
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.fillRect(0, H - barH, W, barH);
  ctx.fillStyle = style.accent;
  ctx.fillRect(0, H - barH, W * clamp01(ct / dur), barH);
}

/**
 * Ekstrak audio 16 kHz mono WAV + deteksi jeda diam halus (ai-konten) untuk Gemini & alignToPauses.
 */
export async function extractAudioForAi(fileOrBlob) {
  const buf = await decodeFile(fileOrBlob);
  const mono16 = await resample(buf, 16000, 1);
  const speech = detectSpeech(mono16, { maxGap: 0.03, keepGap: 0, minSpeech: 0.03 });
  const wavBlob = encodeWav(mono16, 0, Math.min(mono16.duration, 90));
  const bytes = new Uint8Array(await wavBlob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return {
    duration: buf.duration,
    audioBase64: btoa(binary),
    mimeType: "audio/wav",
    speechRegions: speech,
    originalBuffer: buf,
  };
}

async function buildVideoAudioMix(videoBuf, plan, { sfxEnabled = true, origVolume = 1.0 } = {}) {
  const sr = 44100;
  const dur = Math.max(0.5, Number(plan.duration) || (videoBuf ? videoBuf.duration : 15));
  const len = Math.ceil(dur * sr);
  const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
  const L = out.getChannelData(0);
  const R = out.getChannelData(1);

  if (videoBuf && origVolume > 0) {
    const srcSr = videoBuf.sampleRate;
    const sL = videoBuf.getChannelData(0);
    const sR = videoBuf.numberOfChannels > 1 ? videoBuf.getChannelData(1) : sL;
    for (let i = 0; i < len; i++) {
      const idx = Math.floor((i / sr) * srcSr);
      if (idx >= sL.length) break;
      L[i] += sL[idx] * origVolume;
      R[i] += sR[idx] * origVolume;
    }
  }

  if (sfxEnabled && Array.isArray(plan.sfx)) {
    for (let k = 0; k < plan.sfx.length; k++) {
      const cue = plan.sfx[k];
      const clip = oneShot(cue.id, sr, k % 3);
      const start = Math.max(0, Math.floor(cue.t * sr));
      const gain = (cue.vol || 0.35) * 0.55;
      for (let j = 0; j < clip.length && start + j < len; j++) {
        const v = clip[j] * gain;
        L[start + j] += v;
        R[start + j] += v;
      }
    }
  }

  normalize(L);
  normalize(R);
  for (let i = 0; i < len; i++) {
    L[i] *= 0.9;
    R[i] *= 0.9;
  }
  return out;
}

function seekVideo(videoEl, timeSec) {
  return new Promise((resolve) => {
    const target = Math.max(0, Math.min(Math.max(0, (videoEl.duration || timeSec) - 0.01), timeSec));
    if (Math.abs(videoEl.currentTime - target) < 0.008 && videoEl.readyState >= 2) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      videoEl.removeEventListener("seeked", finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 900);
    videoEl.addEventListener("seeked", finish, { once: true });
    videoEl.currentTime = target;
  });
}

async function createHiddenVideo(url) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.crossOrigin = "anonymous";
  v.preload = "auto";
  v.src = url;
  await new Promise((resolve, reject) => {
    if (v.readyState >= 2) return resolve();
    v.addEventListener("loadeddata", () => resolve(), { once: true });
    v.addEventListener("error", () => reject(new Error("Gagal memuat video untuk render.")), { once: true });
  });
  return v;
}

/**
 * Render MP4 final (video asli + caption + auto-zoom + callout + harga + CTA + SFX sintetis)
 * 100% di browser memakai WebCodecs (Mediabunny).
 */
export async function exportVideoMp4({
  videoUrl,
  videoFileOrBlob,
  plan,
  opts,
  width,
  height,
  fps = 24,
  onProgress,
}) {
  await loadStyleFonts(getStyleById(opts.styleId));
  let videoBuf = null;
  try {
    videoBuf = await decodeFile(videoFileOrBlob);
  } catch (err) {
    console.warn("Audio asli tidak bisa di-decode:", err);
  }

  const audio = await buildVideoAudioMix(videoBuf, plan, {
    sfxEnabled: opts.enableSfx !== false,
    origVolume: opts.origVolume ?? 1.0,
  });

  const hiddenVideo = await createHiddenVideo(videoUrl);
  const dur = Math.max(0.5, Number(plan.duration) || hiddenVideo.duration || 15);
  const shortSide = Math.min(width, height);
  const fallbackScale = shortSide > 720 ? 720 / shortSide : 1;
  const fw = Math.round((width * fallbackScale) / 2) * 2;
  const fh = Math.round((height * fallbackScale) / 2) * 2;
  const attempts = [
    { hw: "no-preference", w: width, h: height },
    { hw: "prefer-software", w: width, h: height },
    ...(fallbackScale < 1 ? [{ hw: "prefer-software", w: fw, h: fh }] : []),
  ];

  let lastErr = null;
  try {
    for (const a of attempts) {
      try {
        const W = a.w;
        const H = a.h;
        const videoCodec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: W, height: H, hardwareAcceleration: a.hw });
        if (!videoCodec) throw new Error("Browser ini tidak mendukung encode video WebCodecs.");
        const audioCodec = await getFirstEncodableAudioCodec(["aac", "opus"], {
          numberOfChannels: audio.numberOfChannels,
          sampleRate: audio.sampleRate,
        });

        const target = new BufferTarget();
        const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
        const canvas = document.createElement("canvas");
        canvas.width = W;
        canvas.height = H;
        const ctx = canvas.getContext("2d", { alpha: false });

        const video = new CanvasSource(canvas, {
          codec: videoCodec,
          bitrate: Math.round(W * H * 3.0),
          keyFrameInterval: 2,
          hardwareAcceleration: a.hw,
        });
        output.addVideoTrack(video, { frameRate: fps });

        let audioSrc = null;
        if (audioCodec) {
          audioSrc = new AudioBufferSource({ codec: audioCodec, bitrate: 160_000 });
          output.addAudioTrack(audioSrc);
        }

        await output.start();
        if (audioSrc) await audioSrc.add(audio);

        const frames = Math.ceil(dur * fps);
        for (let f = 0; f < frames; f++) {
          const t = f / fps;
          await seekVideo(hiddenVideo, t);
          renderVideoFrame(ctx, hiddenVideo, plan, opts, t, W, H);
          await video.add(t, 1 / fps);
          if (onProgress && (f % 2 === 0 || f === frames - 1)) {
            onProgress((f + 1) / frames);
          }
        }

        video.close();
        if (audioSrc) audioSrc.close();
        await output.finalize();
        return new Blob([target.buffer], { type: "video/mp4" });
      } catch (err) {
        lastErr = err;
      }
    }
    throw new Error(`Render MP4 mode video gagal: ${lastErr?.message || "tidak diketahui"}`);
  } finally {
    hiddenVideo.src = "";
    hiddenVideo.remove();
  }
}
