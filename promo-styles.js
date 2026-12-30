/**
 * 5 gaya visual video promo produk (MVP) + 3 contoh produk siap coba.
 * Semua font memakai font lokal offline di vendor/fonts/sub/.
 */

export const PROMO_STYLES = [
  {
    id: "tech-launch",
    name: "Tech Launch",
    tagline: "Futuristik • Grid neon & glow",
    bgMode: "grid",
    bgA: "#050914",
    bgB: "#0f1e3d",
    accent: "#38bdf8",
    accent2: "#818cf8",
    ink: "#f8fafc",
    muted: "#94a3b8",
    cardBg: "rgba(15, 23, 42, 0.78)",
    cardBorder: "rgba(56, 189, 248, 0.42)",
    badgeBg: "#38bdf8",
    badgeInk: "#041827",
    ctaBg: "linear-gradient(90deg, #38bdf8, #818cf8)",
    ctaInk: "#041225",
    priceColor: "#38bdf8",
    strikeColor: "#f43f5e",
    fontDisplay: '"Orbitron", "Montserrat", sans-serif',
    fontBody: '"Poppins", "TK Text", sans-serif',
    fontDisplayLoad: '800 64px "Orbitron"',
    fontBodyLoad: '800 48px "Poppins"',
    transition: "zoom-burst",
    sfx: {
      intro: "swoosh_up",
      cut: "whoosh",
      item: "data",
      strike: "swish",
      price: "sub_drop",
      cta: "chime",
    },
    previewSwatch: ["#050914", "#38bdf8", "#818cf8"],
  },
  {
    id: "midnight-story",
    name: "Midnight Story",
    tagline: "Mewah • Spotlight emas & bokeh",
    bgMode: "bokeh",
    bgA: "#0b090e",
    bgB: "#221912",
    accent: "#f5c16c",
    accent2: "#d97706",
    ink: "#faf5eb",
    muted: "#c9bba7",
    cardBg: "rgba(24, 18, 14, 0.80)",
    cardBorder: "rgba(245, 193, 108, 0.45)",
    badgeBg: "#f5c16c",
    badgeInk: "#1c1208",
    ctaBg: "linear-gradient(90deg, #f5c16c, #fbbf24)",
    ctaInk: "#1c1208",
    priceColor: "#fde68a",
    strikeColor: "#fb7185",
    fontDisplay: '"Playfair Display", Georgia, serif',
    fontBody: '"Poppins", "TK Text", sans-serif',
    fontDisplayLoad: '900 64px "Playfair Display"',
    fontBodyLoad: '800 48px "Poppins"',
    transition: "fade",
    sfx: {
      intro: "whoosh_rev",
      cut: "air_soft",
      item: "tap_soft",
      strike: "paper",
      price: "shimmer",
      cta: "harp",
    },
    previewSwatch: ["#0b090e", "#f5c16c", "#92400e"],
  },
  {
    id: "promo-meledak",
    name: "Promo Meledak",
    tagline: "Energi tinggi • Flash sale & kontras",
    bgMode: "rays",
    bgA: "#b91c1c",
    bgB: "#ea580c",
    accent: "#fde047",
    accent2: "#ffffff",
    ink: "#ffffff",
    muted: "#ffedd5",
    cardBg: "rgba(24, 10, 8, 0.72)",
    cardBorder: "rgba(253, 224, 71, 0.75)",
    badgeBg: "#fde047",
    badgeInk: "#450a0a",
    ctaBg: "linear-gradient(90deg, #fde047, #facc15)",
    ctaInk: "#450a0a",
    priceColor: "#fde047",
    strikeColor: "#fef08a",
    fontDisplay: '"Anton", Impact, sans-serif',
    fontBody: '"Montserrat", sans-serif',
    fontDisplayLoad: '400 64px "Anton"',
    fontBodyLoad: '900 48px "Montserrat"',
    transition: "slide-left",
    sfx: {
      intro: "punch",
      cut: "whoosh",
      item: "pop",
      strike: "scratch",
      price: "cash",
      cta: "tada",
    },
    previewSwatch: ["#b91c1c", "#ea580c", "#fde047"],
  },
  {
    id: "pastel-ceria",
    name: "Pastel Ceria",
    tagline: "Cerah & playful • Kuliner / skincare",
    bgMode: "blobs",
    bgA: "#fff3eb",
    bgB: "#ffe1ef",
    accent: "#e11d48",
    accent2: "#0d9488",
    ink: "#1f1622",
    muted: "#6b5568",
    cardBg: "rgba(255, 255, 255, 0.86)",
    cardBorder: "rgba(225, 29, 72, 0.28)",
    badgeBg: "#e11d48",
    badgeInk: "#ffffff",
    ctaBg: "linear-gradient(90deg, #e11d48, #f43f5e)",
    ctaInk: "#ffffff",
    priceColor: "#e11d48",
    strikeColor: "#64748b",
    fontDisplay: '"Fredoka", "Poppins", sans-serif',
    fontBody: '"Poppins", "TK Text", sans-serif',
    fontDisplayLoad: '700 64px "Fredoka"',
    fontBodyLoad: '800 48px "Poppins"',
    transition: "wipe-diag",
    sfx: {
      intro: "bubble_pop",
      cut: "swish",
      item: "pop",
      strike: "swish",
      price: "sparkle",
      cta: "correct",
    },
    previewSwatch: ["#fff3eb", "#e11d48", "#0d9488"],
  },
  {
    id: "editorial-hangat",
    name: "Editorial Hangat",
    tagline: "Majalah bersih • Fashion / kriya",
    bgMode: "paper",
    bgA: "#f5efe6",
    bgB: "#e8ddcc",
    accent: "#b45309",
    accent2: "#1f1712",
    ink: "#1f1712",
    muted: "#6b5c4d",
    cardBg: "rgba(255, 252, 246, 0.88)",
    cardBorder: "rgba(31, 23, 18, 0.22)",
    badgeBg: "#1f1712",
    badgeInk: "#f5efe6",
    ctaBg: "linear-gradient(90deg, #1f1712, #443124)",
    ctaInk: "#faf5eb",
    priceColor: "#b45309",
    strikeColor: "#9f1239",
    fontDisplay: '"Playfair Display", Georgia, serif',
    fontBody: '"Oswald", sans-serif',
    fontDisplayLoad: '900 64px "Playfair Display"',
    fontBodyLoad: '700 48px "Oswald"',
    transition: "fade",
    sfx: {
      intro: "paper",
      cut: "air_soft",
      item: "tap_soft",
      strike: "pen_scribble",
      price: "ding",
      cta: "chime",
    },
    previewSwatch: ["#f5efe6", "#b45309", "#1f1712"],
  },
];

export const getStyleById = (id) => PROMO_STYLES.find((s) => s.id === id) || PROMO_STYLES[0];

export const RATIOS = [
  { id: "9:16", label: "9:16", hint: "TikTok / Reels", w: 720, h: 1280, w1080: 1080, h1080: 1920 },
  { id: "1:1", label: "1:1", hint: "Feed IG / Marketplace", w: 720, h: 720, w1080: 1080, h1080: 1080 },
  { id: "16:9", label: "16:9", hint: "YouTube / Landscape", w: 1280, h: 720, w1080: 1920, h1080: 1080 },
];

export const getRatioSpec = (id, hd = false) => {
  const r = RATIOS.find((x) => x.id === id) || RATIOS[0];
  return hd ? { width: r.w1080, height: r.h1080 } : { width: r.w, height: r.h };
};

export async function loadStyleFonts(style) {
  if (!document.fonts) return;
  const tasks = [
    document.fonts.load(style.fontDisplayLoad, "Rp0123456789Aa").catch(() => {}),
    document.fonts.load(style.fontBodyLoad, "Rp0123456789Aa").catch(() => {}),
  ];
  await Promise.all(tasks);
}

// Generator SVG ilustrasi produk contoh supaya preview langsung hidup tanpa wajib upload foto
function svgDataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const SAMPLE_PRESETS = [
  {
    id: "earbuds",
    label: "Earbuds Pro",
    styleId: "tech-launch",
    badge: "FLASH SALE HARI INI",
    name: "NovaBuds Pro ANC",
    subtitle: "Suara studio di saku kamu",
    features: [
      "Peredam bising aktif 42dB",
      "Baterai tahan hingga 36 jam",
      "Tahan cipratan air IPX5",
    ],
    priceNormal: 349000,
    pricePromo: 149000,
    cta: "Checkout Sekarang",
    ctaNote: "Gratis ongkir + garansi 12 bulan",
    watermark: "@novatech.id",
    images: [
      svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
        <defs>
          <radialGradient id="g" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stop-color="#1e3a8a"/>
            <stop offset="100%" stop-color="#050b18"/>
          </radialGradient>
          <linearGradient id="c" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#e2e8f0"/>
            <stop offset="100%" stop-color="#475569"/>
          </linearGradient>
        </defs>
        <rect width="800" height="800" rx="48" fill="url(#g)"/>
        <circle cx="400" cy="400" r="245" fill="#38bdf8" opacity="0.16"/>
        <ellipse cx="400" cy="605" rx="190" ry="32" fill="#020617" opacity="0.65"/>
        <rect x="225" y="290" width="350" height="260" rx="74" fill="url(#c)" stroke="#38bdf8" stroke-width="4"/>
        <rect x="225" y="290" width="350" height="104" rx="52" fill="#cbd5e1" opacity="0.55"/>
        <circle cx="330" cy="425" r="46" fill="#0f172a" stroke="#38bdf8" stroke-width="5"/>
        <circle cx="470" cy="425" r="46" fill="#0f172a" stroke="#818cf8" stroke-width="5"/>
        <rect x="330" y="500" width="140" height="10" rx="5" fill="#38bdf8"/>
        <circle cx="400" cy="465" r="6" fill="#22c55e"/>
        <text x="400" y="175" text-anchor="middle" fill="#7dd3fc" font-family="Arial, sans-serif" font-size="30" font-weight="700" letter-spacing="6">WIRELESS ANC</text>
        <text x="400" y="690" text-anchor="middle" fill="#f8fafc" font-family="Arial, sans-serif" font-size="44" font-weight="800">NOVABUDS PRO</text>
      </svg>`),
    ],
  },
  {
    id: "kopi",
    label: "Kopi Botolan",
    styleId: "pastel-ceria",
    badge: "BEST SELLER",
    name: "Kopi Aren Gula Melaka",
    subtitle: "Fresh brew tiap pagi, tinggal tuang",
    features: [
      "100% Arabika Pangalengan",
      "Gula aren asli tanpa pemanis buatan",
      "Botol 500ml untuk 4 gelas",
    ],
    priceNormal: 55000,
    pricePromo: 32000,
    cta: "Pesan Lewat WA",
    ctaNote: "Promo khusus 50 pembeli pertama",
    watermark: "@senjakopi.id",
    images: [
      svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
        <defs>
          <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fde8d7"/>
            <stop offset="100%" stop-color="#f7c6b8"/>
          </linearGradient>
          <linearGradient id="coffee" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#9a5b32"/>
            <stop offset="100%" stop-color="#3e1f0d"/>
          </linearGradient>
        </defs>
        <rect width="800" height="800" rx="48" fill="url(#bg)"/>
        <circle cx="400" cy="400" r="245" fill="#fff" opacity="0.55"/>
        <ellipse cx="400" cy="645" rx="135" ry="24" fill="#7c2d12" opacity="0.24"/>
        <rect x="345" y="135" width="110" height="46" rx="12" fill="#451a03"/>
        <rect x="355" y="175" width="90" height="58" fill="#d6b28d"/>
        <rect x="290" y="220" width="220" height="405" rx="54" fill="url(#coffee)" stroke="#fff7ed" stroke-width="6"/>
        <rect x="290" y="345" width="220" height="175" fill="#fffaf0"/>
        <text x="400" y="405" text-anchor="middle" fill="#451a03" font-family="Georgia, serif" font-size="34" font-weight="700">SENJA</text>
        <text x="400" y="445" text-anchor="middle" fill="#b45309" font-family="Arial, sans-serif" font-size="22" font-weight="700" letter-spacing="4">KOPI AREN</text>
        <text x="400" y="485" text-anchor="middle" fill="#78716c" font-family="Arial, sans-serif" font-size="18">500 ML • COLD BREW</text>
        <text x="400" y="715" text-anchor="middle" fill="#7c2d12" font-family="Arial, sans-serif" font-size="28" font-weight="800">FRESHLY BREWED</text>
      </svg>`),
    ],
  },
  {
    id: "parfum",
    label: "Parfum Mewah",
    styleId: "midnight-story",
    badge: "EDISI TERBATAS",
    name: "Velvet Amber Extrait",
    subtitle: "Aroma hangat yang tahan seharian",
    features: [
      "Konsentrat Extrait de Parfum",
      "Ketahanan aroma hingga 12 jam",
      "BPOM resmi • aman di kulit",
    ],
    priceNormal: 249000,
    pricePromo: 99000,
    cta: "Ambil Promo Sekarang",
    ctaNote: "Stok batch ini tersisa sedikit",
    watermark: "@velvetscent",
    images: [
      svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800">
        <defs>
          <radialGradient id="lux" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stop-color="#3f2d1c"/>
            <stop offset="100%" stop-color="#0b090e"/>
          </radialGradient>
          <linearGradient id="amber" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#fcd34d"/>
            <stop offset="55%" stop-color="#b45309"/>
            <stop offset="100%" stop-color="#451a03"/>
          </linearGradient>
        </defs>
        <rect width="800" height="800" rx="48" fill="url(#lux)"/>
        <circle cx="400" cy="400" r="245" fill="#f5c16c" opacity="0.12"/>
        <ellipse cx="400" cy="645" rx="150" ry="26" fill="#000" opacity="0.6"/>
        <rect x="342" y="135" width="116" height="92" rx="12" fill="#1c1917" stroke="#f5c16c" stroke-width="4"/>
        <rect x="368" y="227" width="64" height="36" fill="#d97706"/>
        <rect x="260" y="260" width="280" height="365" rx="34" fill="url(#amber)" stroke="#fde68a" stroke-width="4"/>
        <rect x="292" y="345" width="216" height="190" rx="14" fill="#140f0c" stroke="#f5c16c" stroke-width="2"/>
        <text x="400" y="425" text-anchor="middle" fill="#fde68a" font-family="Georgia, serif" font-size="38" font-weight="700" letter-spacing="4">VELVET</text>
        <text x="400" y="465" text-anchor="middle" fill="#e7d6be" font-family="Arial, sans-serif" font-size="22" letter-spacing="6">AMBER</text>
        <text x="400" y="504" text-anchor="middle" fill="#a89070" font-family="Arial, sans-serif" font-size="16">EXTRAIT • 50 ML</text>
        <text x="400" y="710" text-anchor="middle" fill="#f5c16c" font-family="Georgia, serif" font-size="26" letter-spacing="5">EAU DE PARFUM</text>
      </svg>`),
    ],
  },
];
