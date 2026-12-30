# Panduan Teknis, Administrasi, Integrasi SATU DPBI, Deployment & QA

**Portal Pendaftaran dan Seleksi Duta Pelajar Berbudaya Indonesia (DPBI)**

---

## 1. Arsitektur Sistem & Stack Teknologi

Platform ini dibangun sebagai aplikasi web full-stack independen yang melayani alur pendaftaran langsung peserta, pengelolaan seleksi 3 tahap, portal peserta privat, dashboard panitia berbasis 10 role RBAC, halaman pengumuman kelulusan eksklusif (`/hasil-seleksi`), CMS & Media Library terpadu, serta adapter integrasi server-side ke **SATU DPBI Central Storage & API Gateway** (`https://satu.dutapelajarberbudaya.web.id/api/v1`).

| Lapisan | Teknologi & Implementasi |
| :--- | :--- |
| **Frontend SPA** | React 19, TypeScript, Vite, Tailwind CSS v4 (`src/App.tsx`, `src/components/*`, `src/components/admin/*`) |
| **Backend Server** | Node.js + Express (`server.ts`, `server/routes/publicRoutes.ts`, `participantRoutes.ts`, `adminRoutes.ts`, `adminCmsRoutes.ts`) |
| **Basis Data** | SQLite mode WAL (`better-sqlite3` di `data/dpbi.sqlite`) dengan *foreign keys* aktif serta migrasi non-destruktif |
| **Keamanan & Autentikasi** | Password hashing `crypto.scrypt`, token sesi HMAC-SHA256, cookie `HttpOnly` terpisah untuk peserta (`dpbi_participant_session`) & panitia (`dpbi_staff_session`), proteksi CSRF header/origin, *rate limiting* in-memory, serta pemulihan sandi berbasis verifikasi identitas (`/api/public/reset-password`) |
| **Dokumen & Ekspor** | `multer` (upload memori dengan validasi ekstensi & ukuran), `pdfkit` (`server/pdfGenerator.ts`), `xlsx` (ekspor/impor CBT & laporan Excel/CSV) |
| **Engine Aturan Seleksi** | Pure TypeScript module (`src/lib/selectionEngine.ts`) dengan cakupan unit test `node:test` (`src/lib/selectionEngine.test.ts`) |

---

## 2. Peta Rute Utama

- `/` — Portal Publik DPBI (Hero editorial berbasis CMS, countdown pendaftaran, profil program aktif, alur 3 tahapan seleksi, statistik partisipasi nasional, galeri kegiatan + lightbox, artikel/pengumuman publik, FAQ interaktif, formulir aspirasi/kontak resmi, kebijakan privasi/S&K, serta tautan resmi SATU DPBI).
- `/daftar` — Formulir Pendaftaran Langsung 6 langkah (5 bagian dinamis + **Langkah 6: Review Ringkasan** dengan pintasan *Ubah Bagian*, autosave draf ke `registration_drafts` + `localStorage`, *conditional logic*, serta proteksi izin orang tua/wali otomatis untuk peserta berusia `< 18 tahun`).
- `/daftar/berkas` — Tahap **"Lengkapi Berkas Pendaftaranmu"** (langsung terbuka setelah pengiriman biodata; unggah berkas privat, pratinjau, ganti/hapus, ringkasan, dan penguncian pengajuan final).
- `/portal` — Portal Peserta Privat dengan 13 menu (*Dashboard, Profil Saya, Formulir Pendaftaran, Berkas Persyaratan, Status Seleksi, Jadwal Seleksi, Informasi & Panduan, Pengumuman, Notifikasi, Grup WhatsApp, Riwayat Pendaftaran, Bantuan & Aspirasi, Pengaturan Akun*). Juga tersedia alur **Lupa kata sandi?** pada layar login peserta.
- `/hasil-seleksi` — Halaman Pengumuman Kelulusan Eksklusif DPBI (verifikasi Nomor Registrasi + Kode Verifikasi Khusus, animasi *reveal* ramah `prefers-reduced-motion`, tampilan `SELAMAT!` vs `TERIMA KASIH`, tabel `RINCIAN HASIL SELEKSI`, unduh bukti PDF, cetak, salin tautan verifikasi).
- `/admin` — Konsol Manajemen Panitia & Admin dengan sidebar terkelompok 7 kategori (*DASHBOARD, PENDAFTARAN, SELEKSI, KOMUNIKASI, WEBSITE CMS, LAPORAN, SISTEM*).

---

## 3. Skema Basis Data Relasional (`server/db.ts`)

1. `programs` — Master program/batch, kuota, bobot CBT & Video, status siklus (`segera_dibuka` s.d. `diarsipkan`), kebijakan publikasi rincian nilai (`publish_scores_json`).
2. `form_fields` & `registration_drafts` — Kolom formulir dinamis per program (langkah 1–5, tipe input, validasi, *conditional logic*) beserta penyimpanan draf otomatis sebelum submit final.
3. `document_requirements` — Syarat dokumen dinamis per program (wajib/opsional, format diizinkan, batas MB, izin revisi, tenggat).
4. `selection_stages` & `video_rubric_criteria` — Konfigurasi 3 tahap wajib (`administrasi`, `cbt`, `video_profil`) dan rubrik penilaian video.
5. `users`, `staff_accounts`, & `password_resets` — Akun peserta, akun panitia beserta role RBAC (`role_key`), cakupan program (`program_scope_id`), dan log pemulihan kata sandi.
6. `registrations`, `form_answers`, & `participant_documents` — Data induk pendaftaran (`registration_number`, `verification_code`, `account_active`, `is_locked`, `admin_status`, persetujuan wali, kecamatan/kelas/tahun pendidikan/pengalaman organisasi/minat bakat) dan berkas privat.
7. `cbt_records`, `video_submissions`, `video_rubric_scores`, & `final_results` — Status dan nilai CBT/Video (nilai kosong `NULL`), akumulasi bobot, keputusan final manual (`lulus`/`tidak_lulus`), serta sinkronisasi Personalia SATU.
8. `site_identity`, `media_library`, `gallery_albums`, `gallery_photos`, `cms_articles`, `cms_revisions`, `cms_contents` — Sistem manajemen konten penuh, aset media terpusat dengan cek keterpakai, galeri kegiatan, artikel terjadwal, dan riwayat revisi.
9. `aspirations`, `whatsapp_groups`, `announcements`, `notifications`, `notification_templates`, `satu_sync_logs`, `backup_history`, & `audit_logs` — Pusat bantuan/aspirasi, komunikasi peserta, log sinkronisasi SATU, riwayat pencadangan SQLite, dan audit trail.

---

## 4. Integrasi SATU DPBI Central Storage & API Gateway (`server/satuAdapter.ts`)

- **Autentikasi Server-Side**: Token API Gateway (`SATU_DPBI_API_KEY`, format `dpbi_live_<prefix>.<secret>`) hanya dibaca oleh backend melalui `process.env.SATU_DPBI_API_KEY` dan tidak pernah dikirim ke browser.
- **Route Gateway**:
  - `GET /api/v1/public/selection-status` dan `GET /api/v1/docs` terbuka publik (`HTTP 200`).
  - `POST/GET /api/v1/tenant/files`, `POST /api/v1/platform/email/send`, `GET /api/v1/platform/storage/buckets`, dan `POST /api/v1/platform/satu/personalia` terproteksi API key (`HTTP 401` bila belum disetel).
- **Kebijakan Tanpa Silent Fallback & Batch Reconcile**:
  - Jika `SATU_DPBI_API_KEY` dikonfigurasi dan unggahan gagal, sistem menolak transaksi dengan pesan galat eksplisit.
  - Jika `SATU_DPBI_API_KEY` belum dikonfigurasi, unggahan privat disimpan aman di direktori terbatas `data/private_vault` (tidak pernah diekspos sebagai folder statis publik).
  - Konsol **Integrasi SATU DPBI** mencatat setiap percobaan sinkronisasi ke tabel `satu_sync_logs` dan mendukung sinkronisasi batch untuk seluruh peserta berstatus `lulus` & `account_active = 1`.

---

## 5. Panduan Administrator & Matriks 10 Role RBAC

### Klaim Akun Super Admin Pertama Kali
Saat pertama kali dijalankan tanpa variabel `ADMIN_BOOTSTRAP_PASSCODE` dan belum ada akun panitia di basis data, buka `/admin` untuk mengisi formulir **Klaim Akun Super Admin Pertama**. Setelah diklaim, formulir inisialisasi terkunci otomatis.

### 10 Role RBAC (`src/lib/selectionEngine.ts`)
1. `super_admin` — Akses penuh seluruh modul, role panitia, backup database, audit log, dan sinkronisasi SATU DPBI.
2. `admin_program` — Manajemen program/batch, jadwal, tahapan, Form Builder, syarat dokumen, pembobotan, CMS, Media Library, dan galeri.
3. `admin_pendaftaran` — Pengelolaan data pendaftar, verifikasi administrasi, tiket aspirasi, notifikasi, dan ekspor laporan.
4. `verifikator_administrasi` — Pemeriksaan berkas persyaratan peserta, permintaan revisi per dokumen, dan persetujuan/penolakan administrasi.
5. `tim_cbt` — Pengaturan tautan/catatan CBT eksternal serta pencatatan & impor massal CSV/XLSX nilai CBT.
6. `penilai_video` — Pemeriksaan kepatuhan Video Profil & Instagram Collab `@dutapelajarberbudaya` serta input nilai rubrik per kriteria.
7. `tim_finalisasi` — Rekompilasi akumulasi bobot, tinjauan peringkat sementara, dan penetapan keputusan akhir (`lulus` / `tidak_lulus`).
8. `pengelola_pengumuman` — Pengelolaan pengumuman, CMS, Media Library, galeri, notifikasi, dan publikasi halaman `/hasil-seleksi`.
9. `admin_konten` — Pengelolaan Website CMS, Media Library, Galeri Kegiatan, Artikel & Revisi, Pengumuman, serta Tiket Bantuan & Aspirasi.
10. `viewer` — Akses baca overview, data peserta, dan audit log tanpa hak ubah status/nilai.

---

## 6. Deployment & Konfigurasi Lingkungan

Salin `.env.example` menjadi `.env` pada lingkungan produksi dan lengkapi variabel berikut:

- `PORT=3000`
- `APP_URL=https://domain-resmi-anda.id`
- `SESSION_SECRET=<string-acak-minimal-32-karakter>`
- `SATU_DPBI_API_KEY=<kunci-api-gateway-satu-dpbi>` *(opsional saat pengembangan lokal; wajib untuk penyimpanan objek & email melalui SATU DPBI)*
- `SATU_API_BASE_URL=https://satu.dutapelajarberbudaya.web.id/api/v1`
- `ADMIN_BOOTSTRAP_PASSCODE=` *(kosongkan agar klaim Super Admin dilakukan sekali melalui UI `/admin`, atau isi sandi kuat untuk menonaktifkan formulir klaim)*

Perintah build dan start produksi:

```bash
npm install
npm run build
npm start
```

---

## 7. Ringkasan Pengujian & Quality Assurance (QA)

| Kategori Uji | Cakupan & Hasil Terverifikasi |
| :--- | :--- |
| **Unit Tests (`src/lib/selectionEngine.test.ts`)** | Validasi umur `< 18 tahun` & persetujuan wali, *conditional form logic*, validasi total bobot 100%, perhitungan akumulasi bobot CBT + Video, penanganan nilai `null` agar tidak pernah tampil `0`, peringkat sementara, sanitasi rincian nilai publik, dan matriks izin 10 role RBAC (`npx --yes tsx --test src/lib/selectionEngine.test.ts`). |
| **TypeScript & Production Build** | `npm run lint` (`tsc --noEmit`) dan `npm run build` (`vite build`) terverifikasi tanpa galat. |
| **End-to-End Browser Verification (`playwright-cli`)** | Verifikasi Chromium desktop (`1440x900`) & mobile (`390x844`) mencakup beranda CMS/galeri/artikel/logo resmi, alur pendaftaran 6 langkah + autosave draf, login & fitur portal peserta (pemulihan sandi, aspirasi, pengaturan akun), verifikasi kelulusan `/hasil-seleksi`, dan konsol admin terkelompok (`WEBSITE CMS` & `SISTEM`). |
