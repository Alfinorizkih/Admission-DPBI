# Panduan Teknis, Administrasi, Integrasi SATU DPBI, Deployment & QA

**ADMISSION DPBI — Portal Pendaftaran dan Seleksi Duta Pelajar Berbudaya Indonesia**

---

## 1. Arsitektur Sistem & Stack Teknologi

Platform ini dibangun sebagai aplikasi web full-stack & PWA (Progressive Web App) independen yang melayani pembuatan akun peserta, pendaftaran terstruktur 6 langkah, checklist unggah berkas privat berversi, portal peserta dengan Kartu Peserta Digital & Live Chat Bantuan, konsol panitia berbasis 10 role RBAC dengan pratinjau dokumen bawaan, halaman pengumuman kelulusan (`/hasil-seleksi`), CMS & Media Library terpadu, serta adapter integrasi server-side ke **SATU DPBI Central Storage & API Gateway** (`https://satu.dutapelajarberbudaya.web.id/api/v1`).

| Lapisan | Teknologi & Implementasi |
| :--- | :--- |
| **Frontend SPA & PWA** | React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa` (Workbox offline cache + `/offline.html`, manifest resmi ADMISSION DPBI, install/update banner) |
| **Backend Server** | Node.js + Express (`server.ts`, `server/routes/publicRoutes.ts`, `participantRoutes.ts`, `adminRoutes.ts`, `adminCmsRoutes.ts`) |
| **Basis Data** | SQLite mode WAL (`better-sqlite3` di `data/dpbi.sqlite`) dengan *foreign keys* aktif serta migrasi non-destruktif |
| **Keamanan & Autentikasi** | Password hashing `crypto.scrypt`, token sesi HMAC-SHA256 dengan validasi `token_version` untuk revokasi sesi, cookie `HttpOnly` terpisah untuk peserta (`dpbi_participant_session`) & panitia (`dpbi_staff_session`), verifikasi OTP email (`email_verifications`), pemulihan sandi OTP sekali pakai (`password_resets`), *5-fail lockout*, proteksi CSRF header/origin, serta *rate limiting* in-memory |
| **Dokumen & Ekspor** | `multer` (upload memori dengan validasi ekstensi & ukuran), `pdfkit` (`server/pdfGenerator.ts` untuk Kartu Peserta Digital, Bukti Hasil Seleksi, dan Rekap Admin), `xlsx` (impor/ekspor CSV & Excel) |
| **Engine Aturan Seleksi & Wilayah** | Pure TypeScript modules (`src/lib/selectionEngine.ts`, `src/lib/indonesiaRegions.ts`) dengan unit tests `node:test` (`src/lib/selectionEngine.test.ts`) |

---

## 2. Peta Rute Utama

- `/` — Portal Publik **ADMISSION DPBI** (Splash Screen *"Your Journey Begins Here."*, Hero editorial berbasis CMS, Program Budaya Unggulan *Behind The Culture / Sedapnya Warisanku / Budaya Masuk Sekolah*, alur seleksi, statistik nasional, Galeri Kegiatan, Berita/Artikel, Testimoni Alumni, serta tautan resmi SATU DPBI).
- `/tentang`, `/program`, `/panduan`, `/jadwal`, `/faq`, `/kontak`, `/bantuan`, `/kebijakan-privasi`, `/syarat-ketentuan`, `/persetujuan-orang-tua` — Halaman informasi institusional & dokumentasi lengkap.
- `/daftar-akun`, `/masuk`, `/lupa-kata-sandi` — Pembuatan akun peserta dengan indikator kekuatan sandi (`>= 12 karakter`), verifikasi OTP email, autentikasi dengan *Remember Me*, dan reset sandi aman.
- `/daftar` & `/daftar/berkas` — Formulir Pendaftaran 6 langkah (38 provinsi resmi + cascading kota/kabupaten Indonesia, validasi NISN 10 digit, kalkulasi usia otomatis & izin orang tua/wali `< 18 tahun`, program budaya unggulan, pengisian kondisional pengalaman/prestasi, Langkah 6 Review Ringkasan, autosave dengan pengecekan konflik `expectedUpdatedAt`) serta Checklist Dokumen terpisah (`document_versions`).
- `/portal` & `/portal/bantuan` — Portal Peserta Privat (*Dashboard, Profil Saya, Formulir Pendaftaran, Berkas Persyaratan, Kartu Peserta Digital PDF, Timeline 6 Fase Seleksi, Koreksi Data / Change Request, Live Chat Pusat Bantuan, Pengumuman, Notifikasi + Preferensi, Grup WhatsApp, Pengaturan Akun*).
- `/hasil-seleksi` — Halaman Pengumuman Kelulusan Eksklusif DPBI (verifikasi Nomor Registrasi + Kode Verifikasi Khusus, tabel `RINCIAN HASIL SELEKSI`, unduh bukti PDF resmi).
- `/admin` — Konsol Manajemen Panitia & Admin: Ringkasan KPI & grafik SVG (Corong Seleksi & Top Provinsi), Daftar Peserta dengan deteksi **Peringatan Pendaftaran Ganda**, halaman detail peserta terintegrasi (**Pratinjau Dokumen Bawaan PDF/Gambar**, riwayat versi, template catatan revisi, **Koreksi Data**), **Inbox Live Chat Pusat Bantuan**, CBT & Video Rubrik, Finalisasi, CMS Program Unggulan & Testimoni, Media Library (Gambar & PDF), Pengaturan Sistem (`require_email_verification`, endpoint SATU DPBI), serta Backup & **Pulihkan Snapshot SQLite** (dengan *pre-restore safety snapshot* otomatis).

---

## 3. Skema Basis Data Relasional (`server/db.ts`)

1. `programs`, `selection_stages`, `video_rubric_criteria` — Master program/batch, kuota, bobot CBT & Video, 3 tahap seleksi, dan rubrik penilaian video.
2. `form_fields`, `registration_drafts`, `document_requirements` — Formulir dinamis langkah 1–5, autosave draf per akun, dan syarat dokumen beraturan format & ukuran.
3. `users`, `staff_accounts`, `email_verifications`, `password_resets` — Akun peserta & panitia (dengan `token_version`, `failed_login_attempts`, `locked_until`, `notification_preferences_json`), kode OTP verifikasi email & reset sandi sekali pakai.
4. `registrations`, `form_answers`, `participant_documents`, `document_versions`, `change_requests` — Data induk pendaftaran (`registration_number`, `verification_code`, `nisn`, `featured_programs_json`, `availability_status`), berkas privat berversi, dan permohonan koreksi data setelah penguncian formulir.
5. `cbt_records`, `video_submissions`, `video_rubric_scores`, `final_results` — Status dan nilai CBT/Video (`NULL` bila belum dinilai), akumulasi berbobot, keputusan final manual (`lulus`/`tidak_lulus`), serta sinkronisasi Personalia SATU DPBI (`idempotency_key`).
6. `support_conversations`, `support_messages` — Kanal Live Chat Pusat Bantuan peserta–panitia dengan lampiran privat dan pembersihan otomatis retensi 7 hari.
7. `site_identity`, `media_library`, `gallery_albums`, `gallery_photos`, `cms_articles`, `cms_revisions`, `cms_contents`, `featured_programs`, `testimonials` — CMS halaman publik, Program Budaya Unggulan, Testimoni Alumni, Media Library (gambar & PDF), galeri, dan artikel terjadwal.
8. `aspirations`, `whatsapp_groups`, `announcements`, `notifications`, `notification_templates`, `system_settings`, `satu_sync_logs`, `backup_history`, `audit_logs` — Komunikasi peserta, pengaturan sistem global, log sinkronisasi SATU, snapshot/restore SQLite, dan audit trail.

---

## 4. Integrasi SATU DPBI & Keamanan Lingkungan

- **Autentikasi Gateway**: `SATU_DPBI_API_KEY` hanya dibaca oleh backend melalui `process.env.SATU_DPBI_API_KEY` (atau endpoint yang disetel di `system_settings`) dan tidak pernah terekspos ke frontend.
- **Brankas Privat & Idempotensi**: Berkas peserta dan lampiran Live Chat disimpan di brankas privat `data/private_vault` (atau SATU DPBI Storage bila API key aktif) dan hanya diakses melalui endpoint terautentikasi (`/api/participant/...`, `/api/admin/...`). Sinkronisasi Personalia SATU menyertakan `idempotency_key`.
- **Variabel `.env` Produksi**: `PORT=3000`, `APP_URL`, `SESSION_SECRET`, `SATU_DPBI_API_KEY`, `SATU_API_BASE_URL`, `ADMIN_BOOTSTRAP_PASSCODE`.

---

## 5. Ringkasan Pengujian & Quality Assurance (QA)

| Kategori Uji | Cakupan & Hasil Terverifikasi |
| :--- | :--- |
| **Unit Tests (`src/lib/selectionEngine.test.ts`)** | Validasi umur `< 18 tahun` & izin wali, *conditional logic*, validasi NISN 10 digit, validasi kekuatan sandi `>= 12 karakter`, kalkulasi bobot 100%, penanganan nilai `null`, peringkat sementara, sanitasi rincian nilai publik, dan matriks 10 role RBAC (`npx --yes tsx --test src/lib/selectionEngine.test.ts`). |
| **TypeScript & Production Build** | `npm run lint` (`tsc --noEmit`) dan `npm run build` (`vite build` + Workbox PWA bundle) terverifikasi bersih tanpa galat. |
| **End-to-End Browser Verification (`playwright-cli`)** | Verifikasi Chromium desktop (`1440x900`) & mobile (`390x844`) mencakup Splash Screen & PWA manifest, subhalaman publik, pembuatan akun & verifikasi OTP, formulir 6 langkah + 38 provinsi + checklist berkas, Portal Peserta (Kartu Peserta Digital PDF, Timeline 6 fase, Koreksi Data, Live Chat), verifikasi `/hasil-seleksi`, dan Konsol Admin (grafik SVG, pratinjau dokumen bawaan, peringatan duplikat, Live Chat Inbox, CMS, Pengaturan Sistem, Backup/Restore). |
