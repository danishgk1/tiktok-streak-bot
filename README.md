# TikTok Streak Automation (Scheduled Daily Sender — 03:00 WIB)

Aplikasi web full-stack siap deploy (**Node.js 20 + TypeScript + Express + Playwright + SQLite + React + Tailwind CSS**) untuk mengelola dan mengotomatisasi pengiriman pesan video TikTok harian demi menjaga **streak / api TikTok** bersama daftar teman setiap pukul **03:00 WIB (`Asia/Jakarta`)**.

---

## Arsitektur & Alur Kerja

```mermaid
flowchart LR
    A["node-cron (03:00 WIB)"] --> B["QueueEngine (Execution Lock + Idempotency WIB)"]
    M["Admin Dashboard (Manual / Test Send)"] --> B
    B --> C{"SenderAdapter"}
    C -- "MOCK" --> D["MockSenderAdapter (Simulasi Aman)"]
    C -- "REAL" --> E["PlaywrightSenderAdapter (Chromium + tiktokSelectors.ts)"]
    D --> F["SQLite (execution_logs & friends)"]
    E --> F
    E -- "CAPTCHA / Expired" --> G["Auto-Pause + Screenshot Debug + Status NEEDS_ACTION"]
    F --> H["SSE Stream -> Dashboard Real-Time"]
    F --> I["Telegram Bot / Discord Webhook"]
    G --> I
```

---

## 1. Menjalankan Secara Lokal (Mode Mock Terlebih Dahulu)

Disarankan selalu menguji alur di mode **MOCK** terlebih dahulu sebelum mengaktifkan mode **REAL**.

### Prasyarat
- Node.js **20 LTS** (atau 18+)
- npm

### Langkah Setup
```bash
# 1. Salin template environment
cp .env.example .env

# 2. Generate ENCRYPTION_KEY & JWT_SECRET acak yang aman
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
# Masukkan kedua nilai tersebut ke file .env, serta ubah ADMIN_PASSWORD

# 3. Install dependencies root, backend, dan frontend
npm install
npm run install:all

# 4. (Opsional untuk mode REAL di lokal) Install browser Chromium Playwright
npx --prefix backend playwright install chromium

# 5. Jalankan mode development (Backend :3000 + Frontend Vite :5173)
npm run dev
```

Buka `http://localhost:5173` lalu login menggunakan `ADMIN_USERNAME` dan `ADMIN_PASSWORD` dari `.env`.

---

## 2. Cara Export `storageState` / Cookies TikTok Secara Aman

Aplikasi ini **tidak pernah menyimpan password akun TikTok** Anda. Autentikasi browser menggunakan cookies / Playwright `storageState` yang dienkripsi dengan **AES-256-GCM** (`ENCRYPTION_KEY`) sebelum masuk ke SQLite.

### Opsi A (Paling Praktis — Ekstensi Browser)
1. Login ke `https://www.tiktok.com` di Chrome/Edge desktop hingga halaman `/messages` dapat dibuka normal.
2. Gunakan ekstensi **Cookie-Editor** (pilih *Export -> JSON*) atau **EditThisCookie** untuk menyalin JSON array cookies `tiktok.com`.
3. Buka Dashboard -> **Settings & Session** -> Paste JSON tersebut (atau simpan sebagai `.json` lalu upload) -> klik **Simpan & Enkripsi Session**.
4. Sistem otomatis mengonversi array cookies mentah menjadi format Playwright `storageState`.
5. Klik **Verify Session** untuk memastikan akun terbaca `CONNECTED` tanpa mengirim DM.

### Opsi B (Playwright CLI `storageState` Lengkap)
```bash
npx --prefix backend playwright codegen --save-storage=tiktok-session.json https://www.tiktok.com/messages
```
Login manual pada jendela browser yang terbuka, lalu tutup jendela tersebut. Upload file `tiktok-session.json` yang terbentuk ke menu **Settings & Session**, lalu **hapus file lokal `tiktok-session.json`** setelah selesai.

---

## 3. Deploy ke Linux VPS dengan Docker

```bash
# 1. Upload / clone folder proyek ke VPS, lalu masuk ke direktori proyek
cd tiktok-streak-automation

# 2. Buat & konfigurasi .env (pastikan ADMIN_PASSWORD, JWT_SECRET, ENCRYPTION_KEY sudah diganti)
cp .env.example .env
nano .env

# 3. Build dan jalankan container di background
docker compose up -d --build

# 4. Cek log & status kesehatan container
docker compose logs -f
curl http://127.0.0.1:3000/api/health
```

> **Catatan Cookie HTTP vs HTTPS:** Jika Anda mengakses VPS sementara lewat HTTP biasa (tanpa SSL/Nginx), tambahkan `ALLOW_INSECURE_COOKIE=true` di `.env` agar cookie sesi login admin dapat tersimpan di browser. **Selalu hapus baris ini setelah SSL/HTTPS aktif.**

---

## 4. Contoh Konfigurasi Nginx Reverse Proxy + SSL (HTTPS)

Buat file `/etc/nginx/sites-available/tiktok-streak`:

```nginx
server {
    listen 80;
    server_name streak.domainanda.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Penting agar SSE (/api/events/stream) tidak ter-buffer
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 3600s;
    }
}
```

Aktifkan konfigurasi & pasang SSL Let's Encrypt:
```bash
sudo ln -s /etc/nginx/sites-available/tiktok-streak /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d streak.domainanda.com
```

---

## 5. Cara Memperbarui Selector TikTok Web (`tiktokSelectors.ts`)

TikTok Web sewaktu-waktu dapat mengubah struktur DOM halaman DM. Seluruh selector diisolasi pada satu file:

`backend/src/automation/tiktokSelectors.ts`

Jika *Test Send* gagal dengan pesan *"Kolom input pesan DM TikTok tidak ditemukan"* atau tombol Message tidak terdeteksi:
1. Lihat **Screenshot Debug** dari halaman *Test Send* atau *Logs & History* untuk memastikan bukan masalah CAPTCHA / session expired.
2. Buka `https://www.tiktok.com/messages` di Chrome, klik kanan elemen yang berubah (misal kotak chat atau tombol kirim) -> **Inspect**.
3. Ambil atribut stabil seperti `data-e2e="..."` atau `aria-label="..."`.
4. Tambahkan selector baru ke urutan paling atas di array yang sesuai di `backend/src/automation/tiktokSelectors.ts`.
5. Rebuild (`docker compose up -d --build`).

---

## 6. Troubleshooting Singkat

- **Session berubah menjadi `NEEDS_ACTION` / `EXPIRED`:** TikTok memunculkan CAPTCHA atau meminta login ulang. Buka screenshot debug di dashboard, selesaikan verifikasi/login di browser desktop Anda, export cookies baru, lalu upload ulang di **Settings & Session**.
- **Pengiriman dilewati (`SKIPPED`):** Fitur **Idempotency Guard** mencegah pengiriman ganda ke teman yang sama pada tanggal WIB (`Asia/Jakarta`) yang sama. Gunakan halaman **Test Send** jika ingin menguji kirim ulang ke teman tersebut.
- **Chromium crash di VPS RAM kecil:** Pastikan `shm_size: "1gb"` pada `docker-compose.yml` tetap aktif dan VPS memiliki minimal 1–2 GB RAM (atau tambahkan swap 2 GB).
