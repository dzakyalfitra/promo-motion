# Promo Motion (MVP Standalone)

Web app ringan **tanpa ekstensi, tanpa server AI, dan tanpa biaya API (Rp0)** untuk mengubah **foto produk + harga + keunggulan** menjadi **video promosi MP4** dengan animasi *motion graphics*, efek suara sintetis, dan *live preview* langsung di browser HP maupun laptop.

Mesin render MP4 (`vendor/mediabunny.min.mjs`), font lokal (`vendor/fonts/sub/`), dan bank SFX sintetis (`lib/sfx-bank.js`, `lib/audio.js`) dipakai ulang dari `ai-konten` tanpa menyentuh repo aslinya.

## Fitur MVP Saat Ini

- **3 contoh produk siap pakai** (*Earbuds Pro*, *Kopi Botolan*, *Parfum Mewah*) — pratinjau langsung jalan begitu dibuka.
- **Upload 1–5 foto produk** sendiri (otomatis berganti di setiap adegan).
- **Timeline promo otomatis** (`15 dtk` atau `30 dtk`): **Hook judul → Poin keunggulan → Harga coret & diskon otomatis → Tombol CTA berdenyut**.
- **5 gaya visual siap pakai**:
  1. **Tech Launch** — grid neon perspektif 3D & glow
  2. **Midnight Story** — spotlight emas & bokeh mewah
  3. **Promo Meledak** — sinar starburst & warna flash sale
  4. **Pastel Ceria** — blob pastel lembut & playful
  5. **Editorial Hangat** — gaya majalah bersih dengan bingkai garis
- **3 rasio video**: `9:16` (TikTok/Reels), `1:1` (Feed IG/Marketplace), `16:9` (YouTube).
- **Audio & SFX sintetis bebas hak cipta** (`Beat + SFX Otomatis` dari `lib/sfx-bank.js`, **Upload MP3/WAV/M4A** sendiri, atau **Tanpa Suara**).
- **Export MP4 WebCodecs lokal** (`720p` atau `1080p`, 30 fps) dengan fallback encoder otomatis.

## Cara Menjalankan

```powershell
cd c:\Users\leadg\Work\promo-motion
node server.js
```

Lalu buka **`http://127.0.0.1:4188`** di Chrome (desktop atau HP pada jaringan lokal yang sama).

## Struktur Utama

- `index.html`, `styles.css`, `app.js` — antarmuka studio 4 langkah (responsif HP & desktop)
- `promo-styles.js` — definisi 5 gaya visual, rasio, loader font offline, dan 3 preset contoh
- `promo-engine.js` — *timeline builder*, `renderPromoFrame()` (dipakai bersama oleh preview & export MP4), mixer audio SFX, dan encoder WebCodecs MP4
- `server.js` — server statis lokal tanpa dependency npm
- `lib/` & `vendor/` — modul murni hasil salinan dari `ai-konten` (0 dependensi `chrome.*`)

## Roadmap Fase 2 (setelah presentasi)

- Mode **video talking head + potong jeda diam otomatis** (memakai `detectSpeech()` yang sudah tersedia di `lib/audio.js`)
- Teks di belakang objek (*person segmentation* lokal)
- Auto-transkrip / narator AI opsional dengan kuota harian ketat
- Tambahan gaya & simpan draf lokal di IndexedDB
