# Promo Motion (Hybrid — Gemini Canvas & Web Lokal)

Studio **Mode Video (AI Editor ala Auto Motion)** + **Mode Foto Produk** yang merender video MP4 **100% lokal di browser** memakai WebCodecs (`vendor/mediabunny.min.mjs`), font lokal offline, dan SFX sintetis (`lib/sfx-bank.js`).

## 2 Mode Pemakaian (Otomatis Terdeteksi)

### 1. Mode Ekstensi Chrome — **Gemini Canvas (0 API Key, Tanpa Server Node)**
1. Buka `chrome://extensions` di Chrome desktop.
2. Aktifkan **Developer mode** (pojok kanan atas).
3. Klik **Load unpacked** → pilih folder `c:\Users\leadg\Work\promo-motion`.
4. Klik ikon **Promo Motion** di toolbar Chrome → terbuka di tab penuh.
5. Chip status otomatis hijau: **`Gemini Canvas: Tanpa API Key`**.
   - Klik **`↗ Buka Gemini Canvas`** bila tab Canvas (`9a0Ej5LqA68A`) belum terbuka.
   - Transkrip (`tkAudio`) & rencana *callout/zoom/harga/CTA/SFX* (`tkText`) memakai akun Google kamu sendiri di Gemini Canvas.
   - Timing kata disinkronkan lokal memakai `detectSpeech()` (`lib/audio.js`) + `alignToPauses()` (`lib/scenes.js`), ditambah slider **`Offset timing subtitle`**.

### 2. Mode Web App Lokal — **`.env` API (`gemini-transcribe-1` Word-Level Timestamps)**
1. Pastikan `GEMINI_API_KEY` sudah diisi di `.env` (lihat `.env.example`; file `.env` diblokir `403` dari akses HTTP).
2. Jalankan:
   ```powershell
   cd c:\Users\leadg\Work\promo-motion
   node server.js
   ```
3. Buka **`http://127.0.0.1:4188`** di Chrome (desktop maupun HP di jaringan lokal).
4. Chip status otomatis hijau: **`Gemini .env: Siap (gemini-3.1-flash-lite)`**.
   - **`gemini-transcribe-1`** (fallback: `gemini-3.5-transcribe`) menghasilkan **native force-aligned word-level timestamps** langsung dari fonem audio.
   - **`gemini-3.1-flash-lite`** (dengan rantai fallback otomatis) menyusun *zoom, callout, kartu harga, CTA, dan SFX* secara paralel.

## Catatan
- Repo asli `c:\Users\leadg\Work\ai-konten` **tidak dimodifikasi**.
- File contoh video Google Flow tersedia di `samples/demo-earbuds-ugc.mp4` (`16.0s`, `720×1280`).
- **Penting sebelum dibagikan/di-zip:** jangan sertakan file `.env` agar `GEMINI_API_KEY` tetap aman.
