/**
 * Mesin timeline, rendering kanvas (dipakai bersama oleh Live Preview & Export MP4),
 * mixer audio SFX sintetis + musik/VO opsional, dan WebCodecs MP4 encoder (Mediabunny).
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

export function formatRupiah(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return "Rp" + n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function calcDiscountPct(normal, promo) {
  const a = Number(normal) || 0;
  const b = Number(promo) || 0;
  if (a <= 0 || b <= 0 || b >= a) return 0;
  return Math.round(((a - b) / a) * 100);
}

/**
 * Susun urutan scene otomatis dari data produk:
 * hook -> keunggulan (1..N) -> harga coret/promo -> outro CTA
 */
export function buildPromoTimeline(data, totalSeconds = 15) {
  const style = getStyleById(data.styleId);
  const features = (data.features || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 4);
  const images = data.bitmaps || [];
  const hasPrice = Number(data.pricePromo) > 0 || Number(data.priceNormal) > 0;

  const rawScenes = [
    { kind: "hook", weight: 1.35, imgIdx: 0 },
    ...features.map((text, idx) => ({
      kind: "feature",
      index: idx + 1,
      text,
      weight: 1.15,
      imgIdx: images.length ? (idx + 1) % images.length : 0,
    })),
    ...(hasPrice ? [{ kind: "price", weight: 1.35, imgIdx: images.length ? 0 : 0 }] : []),
    { kind: "cta", weight: 1.25, imgIdx: images.length ? images.length - 1 : 0 },
  ];

  const sumWeight = rawScenes.reduce((acc, s) => acc + s.weight, 0);
  let cursor = 0;
  const scenes = rawScenes.map((s, i) => {
    const dur = (s.weight / sumWeight) * totalSeconds;
    const start = cursor;
    const end = i === rawScenes.length - 1 ? totalSeconds : cursor + dur;
    cursor = end;
    return { ...s, start, end, dur: end - start };
  });

  // Jadwal SFX otomatis selaras dengan animasi visual
  const cues = [];
  scenes.forEach((sc, i) => {
    if (i === 0) {
      cues.push({ t: 0.05, id: style.sfx.intro, vol: 0.45 });
    } else {
      cues.push({ t: Math.max(0, sc.start - 0.08), id: style.sfx.cut, vol: 0.36 });
    }
    if (sc.kind === "feature") {
      cues.push({ t: sc.start + 0.16, id: style.sfx.item, vol: 0.34 });
    } else if (sc.kind === "price") {
      if (Number(data.priceNormal) > Number(data.pricePromo) && Number(data.pricePromo) > 0) {
        cues.push({ t: sc.start + sc.dur * 0.28, id: style.sfx.strike, vol: 0.36 });
      }
      cues.push({ t: sc.start + sc.dur * 0.42, id: style.sfx.price, vol: 0.5 });
    } else if (sc.kind === "cta") {
      cues.push({ t: sc.start + 0.25, id: style.sfx.cta, vol: 0.44 });
    }
  });

  return { style, total: totalSeconds, scenes, cues, transDur: Math.min(0.36, totalSeconds / 42) };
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

function wrapText(ctx, text, maxW, maxLines = 3) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    } else {
      cur = next;
    }
  }
  const used = lines.join(" ").split(/\s+/).filter(Boolean).length;
  const rest = words.slice(used).join(" ");
  if (rest) lines.push(rest);
  else if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

function drawFittedLines(ctx, text, cx, cy, maxW, startSize, fontFamily, fontWeight, color, lineHeight = 1.12, maxLines = 3) {
  let size = startSize;
  let lines = [];
  while (size >= 16) {
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    lines = wrapText(ctx, text, maxW, maxLines);
    const widest = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
    if (widest <= maxW) break;
    size = Math.floor(size * 0.92);
  }
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const totalH = lines.length * size * lineHeight;
  lines.forEach((line, i) => {
    const y = cy - totalH / 2 + size * lineHeight * (i + 0.5);
    ctx.fillText(line, cx, y);
  });
  return { size, totalH };
}

function drawBackground(ctx, style, t, W, H) {
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, style.bgA);
  grad.addColorStop(1, style.bgB);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  if (style.bgMode === "grid") {
    // Spotlight atas + lantai grid perspektif bergerak
    const glow = ctx.createRadialGradient(W * 0.5, H * 0.34, 10, W * 0.5, H * 0.34, Math.max(W, H) * 0.55);
    glow.addColorStop(0, "rgba(56, 189, 248, 0.25)");
    glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    const horizon = H * 0.62;
    ctx.save();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.22)";
    ctx.lineWidth = Math.max(1.2, W * 0.0022);
    for (let i = -8; i <= 8; i++) {
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + i * W * 0.04, horizon);
      ctx.lineTo(W * 0.5 + i * W * 0.22, H + 40);
      ctx.stroke();
    }
    const scroll = (t * 1.4) % 1;
    for (let j = 0; j < 10; j++) {
      const k = ((j + scroll) / 10) ** 2;
      const y = horizon + k * (H - horizon + 30);
      ctx.globalAlpha = 0.08 + k * 0.35;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();
  } else if (style.bgMode === "bokeh") {
    const glow = ctx.createRadialGradient(W * 0.5, H * 0.38, 10, W * 0.5, H * 0.38, Math.max(W, H) * 0.55);
    glow.addColorStop(0, "rgba(245, 193, 108, 0.22)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    for (let i = 0; i < 16; i++) {
      const seed = i * 1.91;
      const bx = ((Math.sin(seed * 3.1 + t * 0.18) * 0.5 + 0.5) * W);
      const by = ((Math.cos(seed * 2.3 + t * 0.13) * 0.5 + 0.5) * H);
      const br = (0.03 + (i % 5) * 0.018) * Math.min(W, H);
      ctx.fillStyle = i % 2 ? "rgba(245, 193, 108, 0.09)" : "rgba(255, 255, 255, 0.05)";
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (style.bgMode === "rays") {
    ctx.save();
    ctx.translate(W * 0.5, H * 0.45);
    ctx.rotate(t * 0.22);
    const maxR = Math.hypot(W, H);
    const rays = 16;
    ctx.fillStyle = "rgba(253, 224, 71, 0.11)";
    for (let i = 0; i < rays; i++) {
      const a0 = (i / rays) * Math.PI * 2;
      const a1 = a0 + Math.PI / rays;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, maxR, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  } else if (style.bgMode === "blobs") {
    ctx.save();
    const blobs = [
      { cx: 0.18, cy: 0.22, r: 0.36, color: "rgba(251, 146, 60, 0.24)", spd: 0.4 },
      { cx: 0.85, cy: 0.28, r: 0.34, color: "rgba(45, 212, 191, 0.24)", spd: -0.35 },
      { cx: 0.55, cy: 0.82, r: 0.42, color: "rgba(244, 63, 94, 0.2)", spd: 0.28 },
    ];
    for (const b of blobs) {
      const x = W * (b.cx + Math.sin(t * b.spd) * 0.05);
      const y = H * (b.cy + Math.cos(t * b.spd * 1.1) * 0.05);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(x, y, Math.min(W, H) * b.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (style.bgMode === "paper") {
    // Bingkai tipis ala majalah editorial + garis halus
    ctx.save();
    const pad = Math.min(W, H) * 0.055;
    ctx.strokeStyle = "rgba(31, 23, 18, 0.14)";
    ctx.lineWidth = Math.max(1.5, W * 0.0022);
    roundRectPath(ctx, pad, pad, W - pad * 2, H - pad * 2, 10);
    ctx.stroke();
    ctx.fillStyle = "rgba(180, 83, 9, 0.07)";
    ctx.beginPath();
    ctx.arc(W * 0.82, H * 0.16, Math.min(W, H) * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawBadge(ctx, text, cx, cy, style, W, scale = 1) {
  if (!text) return;
  const fs = Math.round(W * 0.032);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.font = `800 ${fs}px ${style.fontBody}`;
  const tw = ctx.measureText(text.toUpperCase()).width;
  const px = fs * 0.9;
  const py = fs * 0.45;
  const bw = tw + px * 2;
  const bh = fs + py * 2;
  ctx.fillStyle = style.badgeBg;
  roundRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
  ctx.fill();
  ctx.fillStyle = style.badgeInk;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text.toUpperCase(), 0, 1);
  ctx.restore();
}

function drawProductCard(ctx, bmp, cx, cy, boxW, boxH, style, p, floatT, tiltDeg = 0) {
  const enter = backOut(p * 2.1);
  const floatY = Math.sin(floatT * 2.1) * (boxH * 0.018);
  const scale = (0.78 + 0.22 * enter) * (1 + 0.028 * p);

  ctx.save();
  ctx.translate(cx, cy + floatY);
  ctx.rotate((tiltDeg * Math.PI) / 180 + Math.sin(floatT * 1.1) * 0.012);
  ctx.scale(scale, scale);

  // Bayangan lembut
  ctx.shadowColor = "rgba(0, 0, 0, 0.36)";
  ctx.shadowBlur = Math.max(18, boxW * 0.08);
  ctx.shadowOffsetY = Math.max(10, boxH * 0.04);

  const radius = Math.min(boxW, boxH) * 0.09;
  roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, radius);
  ctx.fillStyle = style.cardBg;
  ctx.fill();
  ctx.shadowColor = "transparent";

  // Klip & gambar dengan mode contain/cover seimbang agar produk tidak terpotong buruk
  ctx.save();
  roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, radius);
  ctx.clip();

  if (bmp) {
    const iw = bmp.width || 1;
    const ih = bmp.height || 1;
    const ratio = iw / ih;
    const boxRatio = boxW / boxH;
    // Jika rasio foto dekat dengan rasio kartu pakai cover, kalau beda jauh pakai contain ber-margin
    const useCover = Math.abs(Math.log(ratio / boxRatio)) < 0.38;
    const s = useCover ? Math.max(boxW / iw, boxH / ih) : Math.min((boxW * 0.92) / iw, (boxH * 0.92) / ih);
    const dw = iw * s;
    const dh = ih * s;
    ctx.drawImage(bmp, -dw / 2, -dh / 2, dw, dh);
  } else {
    ctx.fillStyle = "rgba(148, 163, 184, 0.2)";
    ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
  }
  ctx.restore();

  ctx.strokeStyle = style.cardBorder;
  ctx.lineWidth = Math.max(2, boxW * 0.008);
  roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, radius);
  ctx.stroke();

  ctx.restore();
}

function drawSceneContent(ctx, sc, data, style, t, W, H) {
  const localT = Math.max(0, t - sc.start);
  const p = clamp01(localT / Math.max(0.01, sc.dur));
  const portrait = H >= W;
  const bmp = (data.bitmaps && data.bitmaps[sc.imgIdx]) || (data.bitmaps && data.bitmaps[0]) || null;
  const padX = W * 0.08;
  const contentW = W - padX * 2;
  const fontScale = portrait ? 1 : 0.72;

  if (sc.kind === "hook") {
    const badgePop = backOut(localT / 0.32);
    const titlePop = easeOut(localT / 0.45);
    if (portrait) {
      drawBadge(ctx, data.badge || "PROMO SPESIAL", W * 0.5, H * 0.14, style, W, badgePop);
      const cardS = Math.min(contentW * 0.9, H * 0.42);
      drawProductCard(ctx, bmp, W * 0.5, H * 0.44, cardS, cardS, style, p, t, -2);
      ctx.save();
      ctx.globalAlpha = titlePop;
      ctx.translate(0, (1 - titlePop) * H * 0.04);
      drawFittedLines(ctx, data.name || "Produk Unggulan", W * 0.5, H * 0.75, contentW, Math.round(W * 0.095), style.fontDisplay, 800, style.ink, 1.08, 2);
      if (data.subtitle) {
        drawFittedLines(ctx, data.subtitle, W * 0.5, H * 0.855, contentW * 0.92, Math.round(W * 0.042), style.fontBody, 700, style.muted, 1.2, 2);
      }
      ctx.restore();
    } else {
      const cardS = Math.min(H * 0.68, W * 0.38);
      drawProductCard(ctx, bmp, W * 0.29, H * 0.5, cardS, cardS, style, p, t, -2);
      const rx = W * 0.71;
      const rw = W * 0.46;
      drawBadge(ctx, data.badge || "PROMO SPESIAL", rx, H * 0.28, style, W * fontScale, badgePop);
      ctx.save();
      ctx.globalAlpha = titlePop;
      ctx.translate(0, (1 - titlePop) * H * 0.04);
      drawFittedLines(ctx, data.name || "Produk Unggulan", rx, H * 0.49, rw, Math.round(H * 0.11), style.fontDisplay, 800, style.ink, 1.08, 2);
      if (data.subtitle) {
        drawFittedLines(ctx, data.subtitle, rx, H * 0.68, rw, Math.round(H * 0.048), style.fontBody, 700, style.muted, 1.2, 2);
      }
      ctx.restore();
    }
    return;
  }

  if (sc.kind === "feature") {
    const numPop = backOut(localT / 0.3);
    const textSlide = easeOut((localT - 0.08) / 0.42);
    const numLabel = String(sc.index).padStart(2, "0");
    if (portrait) {
      drawBadge(ctx, `KEUNGGULAN ${numLabel}`, W * 0.5, H * 0.14, style, W, numPop);
      const cardS = Math.min(contentW * 0.84, H * 0.38);
      const side = sc.index % 2 === 0 ? 2.5 : -2.5;
      drawProductCard(ctx, bmp, W * 0.5, H * 0.42, cardS, cardS, style, p, t, side);

      // Kartu teks keunggulan bawah
      const bx = padX;
      const by = H * 0.66;
      const bw = contentW;
      const bh = H * 0.21;
      ctx.save();
      ctx.globalAlpha = textSlide;
      ctx.translate(0, (1 - textSlide) * H * 0.05);
      roundRectPath(ctx, bx, by, bw, bh, 22);
      ctx.fillStyle = style.cardBg;
      ctx.fill();
      ctx.strokeStyle = style.cardBorder;
      ctx.lineWidth = Math.max(2, W * 0.004);
      ctx.stroke();

      drawFittedLines(ctx, sc.text, W * 0.5, by + bh * 0.5, bw * 0.86, Math.round(W * 0.07), style.fontBody, 800, style.ink, 1.15, 3);
      ctx.restore();
    } else {
      const cardS = Math.min(H * 0.64, W * 0.35);
      const imgOnLeft = sc.index % 2 === 1;
      const imgX = imgOnLeft ? W * 0.27 : W * 0.73;
      const txtX = imgOnLeft ? W * 0.71 : W * 0.29;
      drawProductCard(ctx, bmp, imgX, H * 0.5, cardS, cardS, style, p, t, imgOnLeft ? -2.5 : 2.5);
      drawBadge(ctx, `KEUNGGULAN ${numLabel}`, txtX, H * 0.31, style, W * fontScale, numPop);
      ctx.save();
      ctx.globalAlpha = textSlide;
      ctx.translate((imgOnLeft ? 1 : -1) * (1 - textSlide) * W * 0.04, 0);
      drawFittedLines(ctx, sc.text, txtX, H * 0.55, W * 0.44, Math.round(H * 0.09), style.fontDisplay, 800, style.ink, 1.12, 3);
      ctx.restore();
    }
    return;
  }

  if (sc.kind === "price") {
    const normal = Number(data.priceNormal) || 0;
    const promo = Number(data.pricePromo) || 0;
    const discount = calcDiscountPct(normal, promo);
    const strikeP = easeInOut((p - 0.16) / 0.22);
    const promoPop = backOut((p - 0.34) / 0.28);

    const cardW = portrait ? contentW : W * 0.68;
    const cardH = portrait ? H * 0.5 : H * 0.62;
    const cx = W * 0.5;
    const cy = portrait ? H * 0.52 : H * 0.56;

    ctx.save();
    roundRectPath(ctx, cx - cardW / 2, cy - cardH / 2, cardW, cardH, 28);
    ctx.fillStyle = style.cardBg;
    ctx.fill();
    ctx.strokeStyle = style.cardBorder;
    ctx.lineWidth = Math.max(3, W * 0.005);
    ctx.stroke();

    // Foto mini produk di atas kartu harga
    if (bmp) {
      const thumb = Math.min(cardW * 0.34, cardH * 0.32);
      const tx = cx;
      const ty = cy - cardH * 0.28;
      ctx.save();
      roundRectPath(ctx, tx - thumb / 2, ty - thumb / 2, thumb, thumb, 18);
      ctx.clip();
      const s = Math.max(thumb / bmp.width, thumb / bmp.height);
      ctx.drawImage(bmp, tx - (bmp.width * s) / 2, ty - (bmp.height * s) / 2, bmp.width * s, bmp.height * s);
      ctx.restore();
    }

    // Harga normal dicoret
    if (normal > 0) {
      const nfs = Math.round(Math.min(cardW * 0.088, cardH * 0.13));
      const ny = cy + cardH * 0.02;
      const nText = formatRupiah(normal);
      ctx.font = `700 ${nfs}px ${style.fontBody}`;
      ctx.fillStyle = style.muted;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(nText, cx, ny);

      if (strikeP > 0 && promo > 0) {
        const tw = ctx.measureText(nText).width * 1.1;
        ctx.strokeStyle = style.strikeColor;
        ctx.lineWidth = Math.max(4, nfs * 0.14);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cx - tw / 2, ny + nfs * 0.14);
        ctx.lineTo(cx - tw / 2 + tw * strikeP, ny + nfs * 0.14 - nfs * 0.28 * strikeP);
        ctx.stroke();
      }
    }

    // Efek cincin digambar di BELAKANG teks harga promo agar angka selalu bersih terbaca
    if (discount > 0 && p > 0.42) {
      const ringP = clamp01((p - 0.42) / 0.35);
      ctx.save();
      ctx.globalAlpha = (1 - ringP) * 0.65;
      ctx.strokeStyle = style.accent;
      ctx.lineWidth = Math.max(3, W * 0.005);
      ctx.beginPath();
      ctx.arc(cx, cy + cardH * 0.25, cardW * (0.14 + ringP * 0.32), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Harga promo memantul masuk
    const showVal = promo > 0 ? promo : normal;
    if (showVal > 0 && promoPop > 0.01) {
      const py = cy + cardH * 0.25;
      const pfs = Math.round(Math.min(cardW * 0.16, cardH * 0.22));
      ctx.save();
      ctx.translate(cx, py);
      ctx.scale(promoPop, promoPop);
      ctx.font = `900 ${pfs}px ${style.fontDisplay}`;
      ctx.fillStyle = style.priceColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(formatRupiah(showVal), 0, 0);
      ctx.restore();
    }

    ctx.restore();

    // Badge diskon digambar di lapisan paling atas agar tidak pernah tertutup bingkai kartu
    drawBadge(
      ctx,
      discount > 0 ? `DISKON ${discount}% HARI INI` : "HARGA SPESIAL",
      cx,
      portrait ? H * 0.17 : H * 0.14,
      style,
      portrait ? W : W * fontScale,
      backOut(localT / 0.3)
    );
    return;
  }

  // Outro CTA
  const pulse = 1 + Math.sin(t * 7.2) * 0.045;
  const enter = backOut(localT / 0.36);
  const cx = W * 0.5;
  const thumbS = portrait ? Math.min(W * 0.36, H * 0.2) : H * 0.28;
  const thumbY = portrait ? H * 0.26 : H * 0.27;

  drawProductCard(ctx, bmp, cx, thumbY, thumbS, thumbS, style, p, t, 0);
  drawFittedLines(ctx, data.name || "Produk Unggulan", cx, portrait ? H * 0.45 : H * 0.5, contentW, Math.round(Math.min(W, H) * 0.075), style.fontDisplay, 800, style.ink, 1.1, 2);

  // Tombol CTA berdenyut
  const btnText = (data.cta || "Checkout Sekarang").toUpperCase();
  const bfs = Math.round(Math.min(W, H) * 0.052);
  ctx.save();
  ctx.translate(cx, portrait ? H * 0.62 : H * 0.68);
  ctx.scale(enter * pulse, enter * pulse);
  ctx.font = `800 ${bfs}px ${style.fontBody}`;
  const tw = ctx.measureText(btnText).width;
  const bw = Math.min(W * 0.86, tw + bfs * 2.4);
  const bh = bfs * 2.35;
  ctx.shadowColor = "rgba(0,0,0,0.32)";
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  // Buat gradient linear dari warna style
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

  if (data.ctaNote) {
    drawFittedLines(ctx, data.ctaNote, cx, portrait ? H * 0.74 : H * 0.84, contentW * 0.9, Math.round(Math.min(W, H) * 0.036), style.fontBody, 700, style.muted, 1.2, 2);
  }
}

/**
 * Fungsi gambar tunggal yang dipakai bersama oleh:
 * 1) Live Preview di browser
 * 2) OffscreenCanvas saat Export MP4 WebCodecs
 */
export function renderPromoFrame(ctx, timeline, data, t, W, H) {
  const { style, scenes, total, transDur } = timeline;
  const clampedT = Math.max(0, Math.min(total - 0.001, t));

  drawBackground(ctx, style, clampedT, W, H);

  let idx = scenes.findIndex((s) => clampedT >= s.start && clampedT < s.end);
  if (idx < 0) idx = scenes.length - 1;
  const cur = scenes[idx];
  const prev = idx > 0 ? scenes[idx - 1] : null;
  const sinceCut = clampedT - cur.start;

  if (prev && sinceCut < transDur) {
    const k = easeInOut(sinceCut / transDur);
    // Transisi keluar-masuk ringan berdasarkan gaya
    ctx.save();
    if (style.transition === "slide-left") {
      ctx.globalAlpha = 1 - k;
      ctx.translate(-W * 0.16 * k, 0);
    } else if (style.transition === "zoom-burst") {
      ctx.globalAlpha = 1 - k;
      ctx.translate(W / 2, H / 2);
      ctx.scale(1 + 0.12 * k, 1 + 0.12 * k);
      ctx.translate(-W / 2, -H / 2);
    } else {
      ctx.globalAlpha = 1 - k;
    }
    drawSceneContent(ctx, prev, data, style, clampedT, W, H);
    ctx.restore();

    ctx.save();
    if (style.transition === "slide-left") {
      ctx.globalAlpha = k;
      ctx.translate(W * 0.18 * (1 - k), 0);
    } else if (style.transition === "zoom-burst") {
      ctx.globalAlpha = k;
      ctx.translate(W / 2, H / 2);
      ctx.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k);
      ctx.translate(-W / 2, -H / 2);
    } else if (style.transition === "wipe-diag") {
      ctx.beginPath();
      const edge = W * (k * 1.4 - 0.2);
      ctx.moveTo(0, 0);
      ctx.lineTo(edge + H * 0.25, 0);
      ctx.lineTo(edge - H * 0.25, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.clip();
    } else {
      ctx.globalAlpha = k;
    }
    drawSceneContent(ctx, cur, data, style, clampedT, W, H);
    ctx.restore();
  } else {
    drawSceneContent(ctx, cur, data, style, clampedT, W, H);
  }

  // Watermark toko / akun di pojok kanan atas
  if (data.watermark) {
    const wfs = Math.round(Math.min(W, H) * 0.028);
    ctx.save();
    ctx.font = `700 ${wfs}px ${style.fontBody}`;
    ctx.fillStyle = style.ink;
    ctx.globalAlpha = 0.62;
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillText(data.watermark, W * 0.94, H * 0.045);
    ctx.restore();
  }

  // Progress bar tipis di bagian paling bawah
  const barH = Math.max(5, Math.round(H * 0.006));
  ctx.fillStyle = "rgba(128, 128, 128, 0.28)";
  ctx.fillRect(0, H - barH, W, barH);
  ctx.fillStyle = style.accent;
  ctx.fillRect(0, H - barH, W * clamp01(clampedT / total), barH);
}

/**
 * Bangun AudioBuffer stereo berisi SFX sintetis dari lib/sfx-bank.js + musik/VO opsional.
 */
export async function buildPromoAudioBuffer(timeline, { sfxEnabled = true, customAudioBuffer = null, customVolume = 0.72 } = {}) {
  const sr = 44100;
  const total = timeline.total;
  const len = Math.ceil(total * sr);
  const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });

  const L = out.getChannelData(0);
  const R = out.getChannelData(1);

  // Campur musik / VO upload user bila ada
  if (customAudioBuffer) {
    const srcSr = customAudioBuffer.sampleRate;
    const srcL = customAudioBuffer.getChannelData(0);
    const srcR = customAudioBuffer.numberOfChannels > 1 ? customAudioBuffer.getChannelData(1) : srcL;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const idx = Math.floor(t * srcSr) % srcL.length;
      const fadeOut = t > total - 1.2 ? clamp01((total - t) / 1.2) : 1;
      const fadeIn = t < 0.25 ? clamp01(t / 0.25) : 1;
      const gain = customVolume * fadeIn * fadeOut;
      L[i] += srcL[idx] * gain;
      R[i] += srcR[idx] * gain;
    }
  } else if (sfxEnabled) {
    // Beat lembut sintetis (tanpa file eksternal) agar video tetap terasa hidup
    const tempo = timeline.style.id === "promo-meledak" ? 124 : timeline.style.id === "editorial-hangat" ? 92 : 108;
    const beatDur = 60 / tempo;
    for (let b = 0; b * beatDur < total; b++) {
      const startSample = Math.floor(b * beatDur * sr);
      const isDown = b % 4 === 0;
      const pulseLen = Math.floor(sr * 0.22);
      for (let j = 0; j < pulseLen && startSample + j < len; j++) {
        const dt = j / sr;
        const env = Math.exp(-dt * (isDown ? 14 : 22));
        const freq = isDown ? 58 + 52 * Math.exp(-dt * 28) : 110;
        const val = Math.sin(Math.PI * 2 * freq * dt) * env * (isDown ? 0.14 : 0.06);
        L[startSample + j] += val;
        R[startSample + j] += val;
      }
    }
  }

  // Campur SFX sintetis di setiap pergantian scene / angka harga / CTA
  if (sfxEnabled) {
    for (let k = 0; k < timeline.cues.length; k++) {
      const cue = timeline.cues[k];
      const clip = oneShot(cue.id, sr, k % 3);
      const startSample = Math.max(0, Math.floor(cue.t * sr));
      const gain = cue.vol * (customAudioBuffer ? 0.55 : 0.78);
      for (let j = 0; j < clip.length && startSample + j < len; j++) {
        const v = clip[j] * gain;
        L[startSample + j] += v;
        R[startSample + j] += v;
      }
    }
  }

  // Batasi puncak agar tidak clipping
  normalize(L);
  normalize(R);
  // Sedikit headroom (-1 dB)
  for (let i = 0; i < len; i++) {
    L[i] *= 0.88;
    R[i] *= 0.88;
  }
  return out;
}

/**
 * Render MP4 langsung di browser menggunakan WebCodecs (Mediabunny).
 * Mencoba hardware dulu, fallback ke software & 720p bila diperlukan.
 */
export async function exportPromoMp4({ timeline, data, width, height, fps = 30, audioMode = "sfx", customAudioBuffer = null, onProgress }) {
  await loadStyleFonts(timeline.style);
  const sfxEnabled = audioMode !== "mute";
  const audio = await buildPromoAudioBuffer(timeline, {
    sfxEnabled,
    customAudioBuffer: audioMode === "mute" ? null : customAudioBuffer,
  });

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
  for (const a of attempts) {
    try {
      const W = a.w;
      const H = a.h;
      const videoCodec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: W, height: H, hardwareAcceleration: a.hw });
      if (!videoCodec) throw new Error("Browser ini tidak mendukung encode video WebCodecs. Gunakan Chrome terbaru.");
      const audioCodec = sfxEnabled
        ? await getFirstEncodableAudioCodec(["aac", "opus"], { numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate })
        : null;

      const target = new BufferTarget();
      const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });

      const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(W, H) : Object.assign(document.createElement("canvas"), { width: W, height: H });
      const ctx = canvas.getContext("2d", { alpha: false });
      const video = new CanvasSource(canvas, { codec: videoCodec, bitrate: Math.round(W * H * 2.6), keyFrameInterval: 2, hardwareAcceleration: a.hw });
      output.addVideoTrack(video, { frameRate: fps });

      let audioSrc = null;
      if (audioCodec) {
        audioSrc = new AudioBufferSource({ codec: audioCodec, bitrate: 160_000 });
        output.addAudioTrack(audioSrc);
      }

      await output.start();
      if (audioSrc) await audioSrc.add(audio);

      const frames = Math.ceil(timeline.total * fps);
      for (let f = 0; f < frames; f++) {
        const t = f / fps;
        renderPromoFrame(ctx, timeline, data, t, W, H);
        await video.add(t, 1 / fps);
        if (onProgress && (f % 3 === 0 || f === frames - 1)) {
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
  throw new Error(`Render MP4 gagal: ${lastErr?.message || "tidak diketahui"}`);
}
