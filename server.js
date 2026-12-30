const http = require("http");
const fs = require("fs");
const path = require("path");

const HOST = "127.0.0.1";
const PORT = 4188;
const ROOT = __dirname;
const ENV_PATH = path.join(ROOT, ".env");

// Rantai model cadangan seperti ai-konten/canvas/canvas.html:
// jika 1 model lambat/timeout/429/503, otomatis pindah ke model berikutnya yang sehat.
const FALLBACK_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
  "gemini-flash-lite-latest",
];
const MODEL_TIMEOUT_MS = 20000;
let lastWorkingModel = "";

const VALID_SFX = new Set([
  "whoosh", "whoosh_long", "whoosh_rev", "swish", "swoosh_up",
  "riser", "sub_drop", "boom", "thud", "hit_soft", "punch",
  "pop", "blip", "tick", "ding", "notif", "shimmer", "sparkle",
  "chime", "cash", "coin", "paper", "air_soft", "tap_soft",
  "bubble_pop", "data", "correct", "tada",
]);

function loadDotEnv() {
  const vars = {};
  if (!fs.existsSync(ENV_PATH)) return vars;
  const raw = fs.readFileSync(ENV_PATH, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function getGeminiConfig() {
  const env = loadDotEnv();
  const apiKey = (process.env.GEMINI_API_KEY || env.GEMINI_API_KEY || "").trim();
  const model = (process.env.GEMINI_MODEL || env.GEMINI_MODEL || "gemini-3.1-flash-lite").trim();
  return { apiKey, model };
}

function buildModelChain(preferred) {
  const list = [];
  const push = (m) => {
    const clean = String(m || "").trim();
    if (clean && !list.includes(clean)) list.push(clean);
  };
  if (lastWorkingModel) push(lastWorkingModel);
  push(preferred);
  FALLBACK_MODELS.forEach(push);
  return list;
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 20 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("Payload terlalu besar (maks 20 MB)."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new Error("Body JSON tidak valid."));
      }
    });
    req.on("error", reject);
  });
}

function clamp(n, min, max, fallback = min) {
  const x = Number(n);
  if (!Number.isFinite(x)) return fallback;
  return Math.max(min, Math.min(max, x));
}

function normalizePlan(raw, duration) {
  const dur = Math.max(1, Number(duration) || 16);
  const transcript = String(raw.transcript || "").trim();

  const captions = Array.isArray(raw.captions)
    ? raw.captions
        .map((c) => {
          const start = clamp(c.start, 0, dur - 0.1, 0);
          const end = clamp(c.end, start + 0.2, dur, Math.min(dur, start + 2));
          return {
            start: Number(start.toFixed(2)),
            end: Number(end.toFixed(2)),
            text: String(c.text || "").trim().slice(0, 80),
            highlight: String(c.highlight || "").trim().slice(0, 32),
          };
        })
        .filter((c) => c.text)
    : [];

  const zooms = Array.isArray(raw.zooms)
    ? raw.zooms.map((z) => {
        const start = clamp(z.start, 0, dur - 0.1, 0);
        const end = clamp(z.end, start + 0.3, dur, Math.min(dur, start + 2));
        return {
          start: Number(start.toFixed(2)),
          end: Number(end.toFixed(2)),
          scale: Number(clamp(z.scale, 1.0, 1.24, 1.08).toFixed(3)),
          reason: String(z.reason || "").trim().slice(0, 48),
        };
      })
    : [];

  const callouts = Array.isArray(raw.callouts)
    ? raw.callouts
        .map((c) => {
          const start = clamp(c.start, 0, dur - 0.1, 0);
          const end = clamp(c.end, start + 0.4, dur, Math.min(dur, start + 2.2));
          return {
            start: Number(start.toFixed(2)),
            end: Number(end.toFixed(2)),
            badge: String(c.badge || "").trim().slice(0, 28),
            title: String(c.title || "").trim().slice(0, 40),
          };
        })
        .filter((c) => c.badge || c.title)
    : [];

  let price = null;
  if (raw.price && (raw.price.promoText || Number(raw.price.promo) > 0)) {
    const start = clamp(raw.price.start, 0, dur - 0.5, dur * 0.6);
    const end = clamp(raw.price.end, start + 0.6, dur, Math.min(dur, start + 2.4));
    price = {
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      label: String(raw.price.label || "PROMO HARI INI").trim().slice(0, 26),
      normal: Number(raw.price.normal) > 0 ? Math.round(Number(raw.price.normal)) : 0,
      promo: Number(raw.price.promo) > 0 ? Math.round(Number(raw.price.promo)) : 0,
      promoText: String(raw.price.promoText || "").trim().slice(0, 24),
    };
  }

  let cta = null;
  if (raw.cta && (raw.cta.text || raw.cta.subtext)) {
    const start = clamp(raw.cta.start, 0, dur - 0.4, Math.max(0, dur - 2.6));
    const end = clamp(raw.cta.end, start + 0.5, dur, dur);
    cta = {
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      text: String(raw.cta.text || "Cek Sekarang").trim().slice(0, 28),
      subtext: String(raw.cta.subtext || "").trim().slice(0, 44),
    };
  }

  const sfx = Array.isArray(raw.sfx)
    ? raw.sfx
        .map((s) => ({
          t: Number(clamp(s.t, 0, dur - 0.05, 0).toFixed(2)),
          id: VALID_SFX.has(s.id) ? s.id : "pop",
          vol: Number(clamp(s.vol, 0.1, 0.85, 0.38).toFixed(2)),
        }))
        .slice(0, 20)
    : [];

  return {
    duration: Number(dur.toFixed(2)),
    transcript,
    summary: String(raw.summary || "").trim().slice(0, 120),
    captions,
    zooms,
    callouts,
    price,
    cta,
    sfx,
  };
}

async function callGeminiWithFallback({ apiKey, preferredModel, payload }) {
  const models = buildModelChain(preferredModel);
  const errors = [];

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const t0 = Date.now();
    try {
      const apiRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      });
      const data = await apiRes.json().catch(() => ({}));
      if (!apiRes.ok) {
        const msg = data?.error?.message || `HTTP ${apiRes.status}`;
        errors.push(`${model}: ${msg.slice(0, 90)}`);
        continue;
      }
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
      if (!rawText) {
        errors.push(`${model}: respons kosong`);
        continue;
      }
      lastWorkingModel = model;
      return { model, rawText, ms: Date.now() - t0, tried: models.slice(0, models.indexOf(model) + 1) };
    } catch (err) {
      errors.push(`${model}: ${err.name === "TimeoutError" ? "timeout (>20s)" : err.message}`);
    }
  }
  throw new Error(`Semua model gagal (${errors.join(" | ")})`);
}

async function handleAnalyzeAudio(req, res) {
  const { apiKey, model } = getGeminiConfig();
  if (!apiKey) {
    sendJson(res, 400, {
      ok: false,
      error: "GEMINI_API_KEY belum diisi di file .env. Isi dulu di promo-motion/.env lalu restart server (atau tekan Muat Video Contoh).",
    });
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    sendJson(res, 400, { ok: false, error: err.message });
    return;
  }

  const audioBase64 = String(body.audioBase64 || "").trim();
  const mimeType = String(body.mimeType || "audio/wav").trim();
  const duration = Number(body.duration) || 15;
  const productHint = String(body.productHint || "").trim();

  if (!audioBase64) {
    sendJson(res, 400, { ok: false, error: "Audio kosong — gagal mengekstrak audio dari video." });
    return;
  }

  const promptText = [
    "Kamu adalah transkriber & Sutradara Motion Graphics untuk video pendek vertikal Indonesia (TikTok/Reels/Shopee).",
    `Durasi audio: ${duration.toFixed(2)} detik.`,
    productHint ? `Konteks produk dari user: ${productHint}` : "",
    "Tugas 1: Transkripsikan seluruh ucapan di audio KATA DEMI KATA dalam Bahasa Indonesia lengkap dengan tanda baca alami (. , ? !). JANGAN ringkas, JANGAN ubah kata.",
    "Tugas 2: Susun overlay JSON ringan (waktu detail kata akan disinkronkan ulang secara akustik di browser oleh alignToPauses).",
    "Kembalikan SATU objek JSON valid (tanpa teks lain):",
    JSON.stringify({
      transcript: "Transkrip lengkap kata demi kata sesuai ucapan di audio dengan tanda baca akurat.",
      summary: "Ringkasan 1 kalimat",
      zooms: [{ start: 0.0, end: 2.5, scale: 1.08, reason: "Hook" }],
      callouts: [{ start: 0.2, end: 2.6, badge: "STOP SCROLL", title: "JUDUL SINGKAT" }],
      price: { start: 11.0, end: 13.4, label: "PROMO HARI INI", normal: 249000, promo: 109000, promoText: "Rp100rb-an" },
      cta: { start: 13.4, end: 16.0, text: "Cek Promo Sekarang", subtext: "Klik keranjang sebelum habis" },
      sfx: [{ t: 0.08, id: "whoosh", vol: 0.35 }],
    }),
    "Aturan:",
    `- Semua waktu start/end berada di antara 0 sampai ${duration.toFixed(2)} detik.`,
    "- Jika tidak ada harga/promo disebut, set price menjadi null.",
    `- sfx.id hanya boleh dari: ${[...VALID_SFX].join(", ")}.`,
    "- Berikan 2-5 callouts (badge + title pendek) dan 2-5 zooms (scale 1.04-1.14).",
  ]
    .filter(Boolean)
    .join("\n");

  const payload = {
    contents: [
      {
        parts: [
          { text: promptText },
          { inlineData: { mimeType, data: audioBase64 } },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.15,
    },
  };

  try {
    const out = await callGeminiWithFallback({ apiKey, preferredModel: model, payload });
    const cleaned = out.rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    const plan = normalizePlan(parsed, duration);
    sendJson(res, 200, { ok: true, model: out.model, ms: out.ms, plan });
  } catch (err) {
    sendJson(res, 502, { ok: false, error: `Gagal analisis Gemini: ${err.message}` });
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
};

function serveStaticWithRange(req, res, filePath) {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(err && err.code === "ENOENT" ? 404 : 500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME[ext] || "application/octet-stream";
    const total = stat.size;
    const range = req.headers.range;

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(total - 1, Number(m[2])) : total - 1;
        if (start >= 0 && start <= end && start < total) {
          res.writeHead(206, {
            "Content-Type": contentType,
            "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": end - start + 1,
            "Cache-Control": "no-store",
          });
          fs.createReadStream(filePath, { start, end }).pipe(res);
          return;
        }
      }
      res.writeHead(416, { "Content-Range": `bytes */${total}` });
      res.end();
      return;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Accept-Ranges": "bytes",
      "Content-Length": total,
      "Cache-Control": "no-store",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${HOST}:${PORT}`);

  if (url.pathname === "/api/config" && req.method === "GET") {
    const { apiKey, model } = getGeminiConfig();
    sendJson(res, 200, { ok: true, geminiReady: Boolean(apiKey), model: lastWorkingModel || model, fallbackChain: FALLBACK_MODELS });
    return;
  }

  if (url.pathname === "/api/analyze-audio" && req.method === "POST") {
    handleAnalyzeAudio(req, res);
    return;
  }

  let rel = decodeURIComponent(url.pathname);
  if (rel === "/") rel = "/index.html";

  const filePath = path.normalize(path.join(ROOT, rel));
  const relSegments = path.relative(ROOT, filePath).split(path.sep);
  if (!filePath.startsWith(ROOT) || relSegments.some((seg) => seg.startsWith("."))) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  serveStaticWithRange(req, res, filePath);
});

server.listen(PORT, HOST, () => {
  const { apiKey, model } = getGeminiConfig();
  console.log(`Promo Motion berjalan di http://${HOST}:${PORT}`);
  console.log(`Gemini AI Director (.env): ${apiKey ? `SIAP (prioritas: ${model}, fallback otomatis aktif)` : "BELUM DIISI — pakai demo/manual atau isi .env"}`);
  console.log("Tekan Ctrl+C untuk berhenti.");
});
