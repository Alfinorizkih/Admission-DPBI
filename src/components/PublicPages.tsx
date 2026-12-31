import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  FileCheck2,
  HelpCircle,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import type { FeaturedProgramItem, ProgramItem, SelectionStageConfig, SiteIdentity } from '../types';
import type { AppRoute } from './Navbar';
import { useToast } from './ToastContext';

interface PublicOverviewPayload {
  programs: ProgramItem[];
  activeProgram: ProgramItem | null;
  stages: SelectionStageConfig[];
  cms: Record<string, { title: string; subtitle: string; body: any }>;
  siteIdentity?: SiteIdentity | null;
  featuredPrograms?: FeaturedProgramItem[];
  announcements: any[];
}

interface PublicPagesProps {
  route: AppRoute;
  overview: PublicOverviewPayload | null;
  participantLoggedIn?: boolean;
  onNavigate: (route: AppRoute, anchor?: string) => void;
  onSelectProgramForReg: (slug: string) => void;
}

const FAQ_CATEGORIES: Array<{
  category: string;
  items: Array<{ q: string; a: string }>;
}> = [
  {
    category: 'Umum',
    items: [
      {
        q: 'Apa itu ADMISSION DPBI?',
        a: 'ADMISSION DPBI adalah portal resmi pendaftaran dan seleksi Duta Pelajar Berbudaya Indonesia yang terhubung langsung dengan ekosistem SATU DPBI untuk mengelola proses seleksi secara transparan dari pendaftaran hingga pengumuman.',
      },
      {
        q: 'Apakah pendaftaran DPBI dipungut biaya?',
        a: 'Informasi resmi mengenai ketentuan seleksi maupun pembiayaan program disampaikan secara terbuka hanya melalui laman resmi ADMISSION DPBI dan kanal terverifikasi @dutapelajarberbudaya.',
      },
    ],
  },
  {
    category: 'Akun & Login',
    items: [
      {
        q: 'Haruskah membuat akun terlebih dahulu sebelum mengisi formulir?',
        a: 'Anda dapat memilih salah satu dari dua jalur: membuat akun terlebih dahulu melalui menu Buat Akun (dengan verifikasi OTP email), atau langsung mengisi Formulir Pendaftaran untuk mendapatkan Nomor Registrasi dan akses Portal Peserta otomatis.',
      },
      {
        q: 'Bagaimana jika lupa kata sandi akun Portal Peserta?',
        a: 'Gunakan halaman Lupa Kata Sandi untuk meminta kode OTP ke email terdaftar Anda atau melakukan verifikasi identitas pendaftaran.',
      },
    ],
  },
  {
    category: 'Formulir Pendaftaran',
    items: [
      {
        q: 'Apakah data formulir hilang jika koneksi terputus atau menutup browser?',
        a: 'Tidak. Formulir ADMISSION DPBI dilengkapi autosave ke browser dan server secara berkala, serta memiliki langkah Review Ringkasan di Langkah 6 sebelum pengajuan dikirim.',
      },
      {
        q: 'Mengapa peserta di bawah 18 tahun diminta data orang tua/wali?',
        a: 'Sebagai bentuk perlindungan pelajar di bawah umur, peserta berusia di bawah 18 tahun berdasarkan tanggal lahir wajib mencantumkan nama, kontak wali, dan menyetujui pernyataan izin orang tua/wali.',
      },
    ],
  },
  {
    category: 'Unggah Berkas',
    items: [
      {
        q: 'Apa saja dokumen wajib yang harus disiapkan peserta?',
        a: 'Daftar dokumen meliputi: (1) Scan Kartu Pelajar / KTM / Surat Keterangan Siswa/Mahasiswa Aktif, (2) Foto Diri Formal/Semi-Formal, (3) Bukti Publikasi Instagram Story, (4) Bukti Unggahan Instagram Feed Twibbon, (5) Bukti Mengikuti Media Sosial Resmi DPBI, serta (6) Sertifikat Prestasi Pendukung apabila Anda mencantumkan riwayat prestasi.',
      },
      {
        q: 'Format dan ukuran file apa yang diterima oleh sistem?',
        a: 'Sistem menerima format PDF, JPG, JPEG, atau PNG dengan batas ukuran maksimal umumnya 5 MB per berkas sesuai rincian pada masing-masing kartu unggahan.',
      },
    ],
  },
  {
    category: 'Verifikasi & Revisi',
    items: [
      {
        q: 'Apa arti status "Perlu Perbaikan" di Portal Peserta?',
        a: 'Artinya panitia verifikator menemukan berkas yang kurang jelas atau belum sesuai ketentuan. Sistem secara otomatis hanya membuka kembali unggahan dokumen yang ditandai revisi agar dokumen lain yang sudah disetujui tetap aman.',
      },
      {
        q: 'Apakah saya bisa memperbaiki salah ketik biodata setelah mengirim formulir?',
        a: 'Ya. Setelah formulir terkunci, Anda dapat mengajukan Permohonan Koreksi Data (Change Request) langsung melalui tab Profil di Portal Peserta untuk ditinjau panitia.',
      },
    ],
  },
  {
    category: 'Seleksi & Penilaian',
    items: [
      {
        q: 'Bagaimana pembobotan nilai Tahap CBT dan Video Profil?',
        a: 'Seleksi Administrasi bersifat syarat kelayakan. Peserta yang Lolos Administrasi melanjutkan ke Tahap CBT Eksternal dan Tahap Video Profil dengan bobot masing-masing 50% (atau sesuai pengaturan batch aktif).',
      },
      {
        q: 'Kapan tautan CBT dan pengumpulan Video Profil dapat diakses?',
        a: 'Akses CBT, unggah Video Profil, dan tautan Grup WhatsApp Resmi terbuka otomatis di Portal Peserta setelah status administrasi Anda dinyatakan Lolos oleh panitia.',
      },
    ],
  },
  {
    category: 'Pengumuman & Kartu Peserta',
    items: [
      {
        q: 'Bagaimana cara mengunduh Kartu Peserta Digital?',
        a: 'Masuk ke Dashboard Portal Peserta, lalu tekan tombol Unduh Kartu Peserta (PDF). Kartu Peserta hanya memuat nama, Nomor Registrasi, program, sekolah, provinsi, foto diri, dan status tanpa menampilkan data sensitif seperti NIK atau alamat lengkap.',
      },
      {
        q: 'Bagaimana cara mengecek pengumuman kelulusan secara privat?',
        a: 'Buka halaman Hasil Seleksi dan masukkan kombinasi Nomor Registrasi dan Kode Verifikasi Khusus milik Anda. Sistem melindungi privasi dengan tidak menyediakan daftar pencarian nama secara terbuka.',
      },
    ],
  },
  {
    category: 'Privasi & Bantuan',
    items: [
      {
        q: 'Bagaimana keamanan dokumen dan percakapan Live Chat dijaga?',
        a: 'Seluruh dokumen persyaratan disimpan di storage privat berautentikasi dan riwayat pesan Live Chat Pusat Bantuan dihapus otomatis setelah 7 hari untuk menjaga kerahasiaan data peserta.',
      },
      {
        q: 'Bagaimana menghubungi panitia jika membutuhkan bantuan mendesak?',
        a: 'Peserta yang telah masuk akun dapat menggunakan fitur Live Chat Pusat Bantuan di Portal Peserta (/portal/bantuan), sedangkan publik dapat mengirim pesan melalui formulir di halaman Bantuan atau Kontak.',
      },
    ],
  },
];

export function PublicPages({ route, overview, participantLoggedIn, onNavigate, onSelectProgramForReg }: PublicPagesProps) {
  const { pushToast } = useToast();
  const [faqQuery, setFaqQuery] = useState('');
  const [selectedFaqCat, setSelectedFaqCat] = useState<string>('Semua');
  const [openFaqKey, setOpenFaqKey] = useState<string | null>('Umum-0');

  const [aspForm, setAspForm] = useState({ senderName: '', senderEmail: '', category: 'Pertanyaan', subject: '', message: '' });
  const [aspSubmitting, setAspSubmitting] = useState(false);

  const activeProgram = overview?.activeProgram || overview?.programs?.[0] || null;
  const identity = overview?.siteIdentity;
  const aboutCms = overview?.cms?.about_dpbi || { title: 'Tentang Duta Pelajar Berbudaya Indonesia', subtitle: '', body: { paragraphs: [], pillars: [] } };
  const privacyPolicy = overview?.cms?.privacy_policy;
  const termsConditions = overview?.cms?.terms_conditions;
  const featuredPrograms = overview?.featuredPrograms || [];

  const filteredFaqGroups = useMemo(() => {
    const q = faqQuery.trim().toLowerCase();
    return FAQ_CATEGORIES.filter((grp) => selectedFaqCat === 'Semua' || grp.category === selectedFaqCat)
      .map((grp) => ({
        ...grp,
        items: grp.items.filter(
          (item) =>
            !q ||
            item.q.toLowerCase().includes(q) ||
            item.a.toLowerCase().includes(q) ||
            grp.category.toLowerCase().includes(q)
        ),
      }))
      .filter((grp) => grp.items.length > 0);
  }, [faqQuery, selectedFaqCat]);

  const handleSubmitContact = async (e: FormEvent) => {
    e.preventDefault();
    setAspSubmitting(true);
    try {
      await apiFetch('/api/public/aspirations', {
        method: 'POST',
        body: JSON.stringify(aspForm),
      });
      pushToast('success', 'Pesan Anda telah diterima oleh Sekretariat ADMISSION DPBI.');
      setAspForm({ senderName: '', senderEmail: '', category: 'Pertanyaan', subject: '', message: '' });
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengirim pesan.');
    } finally {
      setAspSubmitting(false);
    }
  };

  if (route === '/tentang') {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 pb-24">
        <div className="glass-card rounded-2xl p-6 sm:p-10 space-y-5">
          <div className="flex items-center gap-3">
            <img src={identity?.logoUrl || '/assets/dpbi/dpbi-logo.png'} alt="Logo Resmi DPBI" className="w-12 h-12 object-contain" />
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Profil Kelembagaan</p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1A24]">{aboutCms.title}</h1>
            </div>
          </div>
          <p className="text-base text-[#4A4A5E] leading-relaxed">{aboutCms.subtitle}</p>
          <div className="space-y-4 text-sm sm:text-base text-[#4A4A5E] leading-relaxed">
            {(aboutCms.body?.paragraphs || []).map((p: string, idx: number) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
            {(aboutCms.body?.pillars || []).map((pil: { title: string; desc: string }, idx: number) => (
              <div key={idx} className="bg-white border border-[#E4E6EC] rounded-xl p-5">
                <p className="font-mono-num text-xs font-bold text-[#D4A017]">PILAR 0{idx + 1}</p>
                <h2 className="text-base font-bold text-[#1A1A24] mt-1">{pil.title}</h2>
                <p className="text-xs sm:text-sm text-[#4A4A5E] mt-1.5 leading-relaxed">{pil.desc}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#1A1A24] text-white rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-4 border-[#D4A017]">
          <div>
            <h2 className="font-display text-xl font-bold">Terintegrasi dengan Ekosistem SATU DPBI</h2>
            <p className="text-xs sm:text-sm text-white/80 mt-1">
              Data personalia delegasi terpilih tersinkronisasi secara resmi ke Sistem Administrasi Terpadu DPBI.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/daftar')}
            className="px-5 py-3 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#E5B32B] rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
          >
            Daftar Seleksi Sekarang
          </button>
        </div>
      </div>
    );
  }

  if (route === '/program') {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 pb-24">
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Program Budaya Unggulan</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1A24]">
            Tiga Pilar Aksi Budaya Pelajar Indonesia
          </h1>
          <p className="text-sm sm:text-base text-[#4A4A5E] max-w-3xl">
            Calon duta dapat mempelajari fokus kegiatan budaya DPBI dan memilih program kontribusi yang paling relevan dengan inisiatif daerahnya saat mengisi formulir pendaftaran.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {featuredPrograms.map((fp) => (
            <article key={fp.id} className="glass-card rounded-2xl overflow-hidden flex flex-col justify-between">
              <div>
                {fp.coverUrl && (
                  <div className="aspect-[16/10] bg-[#FDF5E6] overflow-hidden">
                    <img src={fp.coverUrl} alt={fp.title} className="w-full h-full object-cover" />
                  </div>
                )}
                <div className="p-6 space-y-3">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">{fp.tagline}</p>
                  <h2 className="font-display text-2xl font-bold text-[#1A1A24]">{fp.title}</h2>
                  <p className="text-sm text-[#4A4A5E] leading-relaxed">{fp.description}</p>
                  <div className="pt-2 border-t border-[#E4E6EC] space-y-2 text-xs text-[#4A4A5E]">
                    <p><strong className="text-[#1A1A24]">Tujuan:</strong> {fp.objectives}</p>
                    <p><strong className="text-[#1A1A24]">Sasaran:</strong> {fp.targetAudience}</p>
                    <p><strong className="text-[#1A1A24]">Format:</strong> {fp.activityFormat}</p>
                  </div>
                  {fp.sampleActivities.length > 0 && (
                    <ul className="space-y-1.5 pt-2 text-xs text-[#4A4A5E]">
                      {fp.sampleActivities.map((act, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Sparkles className="w-3.5 h-3.5 text-[#D4A017] shrink-0 mt-0.5" />
                          <span>{act}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <div className="px-6 pb-6 pt-3 border-t border-[#E4E6EC] space-y-3">
                <p className="text-xs text-[#6E4F2A] font-medium">{fp.contributionInfo}</p>
                <button
                  type="button"
                  onClick={() => {
                    if (activeProgram) onSelectProgramForReg(activeProgram.slug);
                    onNavigate('/daftar');
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] rounded-xl cursor-pointer"
                >
                  <span>Pilih &amp; Daftar Program</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#D4A017]" />
                </button>
              </div>
            </article>
          ))}
        </div>

        {activeProgram && (
          <div className="glass-card rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E4E6EC] pb-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">{activeProgram.batchName}</p>
                <h2 className="font-display text-2xl font-bold text-[#1A1A24]">{activeProgram.name}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  onSelectProgramForReg(activeProgram.slug);
                  onNavigate('/daftar');
                }}
                className="px-5 py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#E5B32B] rounded-xl cursor-pointer"
              >
                Daftar Seleksi Batch Ini
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <h3 className="text-sm font-bold text-[#1A1A24] mb-3">Persyaratan Resmi</h3>
                <ul className="space-y-2 text-sm text-[#4A4A5E]">
                  {activeProgram.requirementsSummary.map((r, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#1A1A24] mb-3">Benefit &amp; Fasilitas</h3>
                <ul className="space-y-2 text-sm text-[#4A4A5E]">
                  {activeProgram.benefitsSummary.map((b, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#6E4F2A] shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (route === '/panduan') {
    const guides: Array<{ step: string; title: string; desc: string }> = Array.isArray(overview?.cms?.guides?.body)
      ? overview!.cms.guides.body
      : [];
    const docsChecklist = [
      { name: 'Kartu Pelajar / KTM / Surat Keterangan Aktif', note: 'Wajib · PDF/JPG/PNG (Maks 5 MB)' },
      { name: 'Pas Foto Diri Rapi', note: 'Wajib · JPG/PNG (Maks 5 MB) — tampil di Kartu Peserta Digital' },
      { name: 'Bukti Share Poster di Instagram Story', note: 'Wajib · Screenshot IG Story mention akun resmi' },
      { name: 'Bukti Upload Twibbon di Instagram Feed', note: 'Wajib · Screenshot postingan Twibbon Feed' },
      { name: 'Bukti Follow Media Sosial Resmi DPBI', note: 'Wajib · Screenshot follow Instagram @dutapelajarberbudaya' },
      { name: 'Sertifikat / Piagam Prestasi Pendukung', note: 'Wajib bila mengisi prestasi · PDF/JPG/PNG (Maks 5 MB)' },
    ];

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8 pb-24">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Panduan Lengkap</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1A24]">Alur Pendaftaran &amp; Kelengkapan Berkas</h1>
          <p className="text-sm sm:text-base text-[#4A4A5E]">
            Formulir biodata utama dipisahkan dari unggahan berkas persyaratan agar pengisian data lebih ringan dan minim kesalahan.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {guides.map((g, i) => (
            <div key={i} className="glass-card rounded-2xl p-5 flex items-start gap-4">
              <span className="font-mono-num text-sm font-bold text-white bg-[#1A1A24] border border-[#D4A017]/50 rounded-xl px-3 py-2 shrink-0">
                {g.step}
              </span>
              <div>
                <h2 className="text-base font-bold text-[#1A1A24]">{g.title}</h2>
                <p className="text-xs sm:text-sm text-[#4A4A5E] mt-1 leading-relaxed">{g.desc}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="glass-card rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-[#B8860B]" />
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Checklist 6 Dokumen Persyaratan</h2>
          </div>
          <div className="divide-y divide-[#E4E6EC]">
            {docsChecklist.map((doc, idx) => (
              <div key={idx} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <span className="text-sm font-semibold text-[#1A1A24]">0{idx + 1}. {doc.name}</span>
                <span className="text-xs font-mono-num text-[#6E4F2A]">{doc.note}</span>
              </div>
            ))}
          </div>
          <div className="pt-2 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/daftar')}
              className="px-5 py-2.5 text-sm font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] rounded-xl cursor-pointer"
            >
              Mulai Isi Formulir
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/portal')}
              className="px-5 py-2.5 text-sm font-semibold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl cursor-pointer"
            >
              Buka Portal &amp; Unggah Berkas
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (route === '/jadwal') {
    const schedules = activeProgram?.schedulesSummary || [];
    const stages = overview?.stages || [];

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8 pb-24">
        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Lini Masa Seleksi</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1A24]">
            Jadwal Seleksi {activeProgram?.batchName || 'DPBI'}
          </h1>
          <p className="text-sm text-[#4A4A5E]">
            Tahap yang sedang berlangsung ditandai otomatis agar calon peserta selalu memantau tenggat terbaru.
          </p>
        </div>

        <div className="glass-card rounded-2xl p-6 sm:p-8 space-y-4">
          {schedules.map((sch, idx) => {
            const active = sch.status.toLowerCase().includes('berlangsung') || sch.status.toLowerCase().includes('dibuka');
            return (
              <div
                key={idx}
                className={`p-4 sm:p-5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  active ? 'bg-[#FDF5E6] border-[#D4A017]' : 'bg-white border-[#E4E6EC]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <Calendar className={`w-5 h-5 mt-0.5 shrink-0 ${active ? 'text-[#B8860B]' : 'text-[#6B6B7F]'}`} />
                  <div>
                    <h2 className="text-base font-bold text-[#1A1A24]">{sch.label}</h2>
                    <p className="text-xs font-mono-num text-[#4A4A5E] mt-0.5">{sch.dateRange}</p>
                  </div>
                </div>
                <span className={`text-xs font-bold uppercase tracking-wider ${active ? 'text-[#B8860B]' : 'text-[#6B6B7F]'}`}>
                  {sch.status}
                </span>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {stages.map((st, idx) => (
            <div key={st.stageKey || idx} className="glass-card rounded-2xl p-5 space-y-2">
              <p className="font-mono-num text-xs font-bold text-[#B8860B]">TAHAP 0{idx + 1}</p>
              <h3 className="font-display text-lg font-bold text-[#1A1A24]">{st.title}</h3>
              <p className="text-xs text-[#4A4A5E] leading-relaxed">{st.description}</p>
              {st.scheduleStart && (
                <p className="text-xs font-mono-num text-[#6E4F2A] pt-2 border-t border-[#E4E6EC]">
                  {st.scheduleStart.slice(0, 10)} s.d. {st.scheduleEnd?.slice(0, 10) || '-'}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === '/faq') {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8 pb-24">
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Pusat Informasi</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1A24]">Pertanyaan yang Sering Diajukan (FAQ)</h1>
          <div className="relative max-w-xl">
            <Search className="w-4 h-4 text-[#6B6B7F] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={faqQuery}
              onChange={(e) => setFaqQuery(e.target.value)}
              placeholder="Cari topik: OTP, NISN, Kartu Pelajar, Revisi, CBT, Kartu Peserta..."
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
            />
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            {['Semua', ...FAQ_CATEGORIES.map((c) => c.category)].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedFaqCat(cat)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                  selectedFaqCat === cat
                    ? 'bg-[#1A1A24] text-white border-[#1A1A24]'
                    : 'bg-white text-[#4A4A5E] border-[#E4E6EC] hover:bg-[#FDF5E6]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          {filteredFaqGroups.map((grp) => (
            <div key={grp.category} className="glass-card rounded-2xl overflow-hidden">
              <div className="bg-[#FDF5E6]/70 px-5 py-3 border-b border-[#E4E6EC]">
                <h2 className="text-sm font-bold text-[#6E4F2A]">{grp.category}</h2>
              </div>
              <div className="divide-y divide-[#E4E6EC] bg-white">
                {grp.items.map((item, idx) => {
                  const key = `${grp.category}-${idx}`;
                  const isOpen = openFaqKey === key;
                  return (
                    <div key={key}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => setOpenFaqKey(isOpen ? null : key)}
                        className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#1A1A24] hover:bg-[#FDFBF7] cursor-pointer"
                      >
                        <span>{item.q}</span>
                        {isOpen ? <ChevronUp className="w-4 h-4 shrink-0 text-[#B8860B]" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                      </button>
                      {isOpen && <div className="px-5 pb-4 text-sm text-[#4A4A5E] leading-relaxed">{item.a}</div>}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (route === '/kebijakan-privasi' || route === '/syarat-ketentuan' || route === '/persetujuan-orang-tua') {
    const isPrivacy = route === '/kebijakan-privasi';
    const isGuardian = route === '/persetujuan-orang-tua';
    const title = isGuardian
      ? 'Pedoman Persetujuan Orang Tua / Wali Peserta di Bawah 18 Tahun'
      : isPrivacy
        ? privacyPolicy?.title || 'Kebijakan Privasi ADMISSION DPBI'
        : termsConditions?.title || 'Syarat dan Ketentuan Seleksi DPBI';
    const sections: string[] = isGuardian
      ? [
          'Setiap calon peserta berusia di bawah 18 tahun pada tanggal penutupan pendaftaran wajib memperoleh pengetahuan dan izin resmi dari orang tua atau wali sah.',
          'Nama lengkap dan nomor kontak aktif orang tua/wali dicatat sebagai kontak darurat dan konfirmasi administratif selama masa seleksi.',
          'Orang tua/wali berhak memastikan keamanan dokumen pribadi peserta dan dapat menghubungi Sekretariat DPBI apabila memerlukan klarifikasi mengenai jadwal pembinaan maupun kegiatan luring/daring.',
          'Persetujuan orang tua/wali diberikan secara elektronik di Langkah 5 Formulir Pendaftaran dengan tanggung jawab penuh atas kebenaran identitas wali yang dicantumkan.',
        ]
      : (isPrivacy ? privacyPolicy?.body?.sections : termsConditions?.body?.sections) || [];

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6 pb-24">
        <div className="glass-card rounded-2xl p-6 sm:p-10 space-y-5">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-6 h-6 text-[#B8860B]" />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24]">{title}</h1>
          </div>
          <ul className="space-y-3 text-sm sm:text-base text-[#4A4A5E] list-disc pl-5 leading-relaxed">
            {sections.map((sec, idx) => (
              <li key={idx}>{sec}</li>
            ))}
          </ul>
          <div className="pt-4 border-t border-[#E4E6EC] flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/daftar')}
              className="px-5 py-2.5 text-sm font-bold text-white bg-[#1A1A24] rounded-xl cursor-pointer"
            >
              Kembali ke Pendaftaran
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="px-5 py-2.5 text-sm font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl cursor-pointer"
            >
              Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  // /kontak or /bantuan
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8 pb-24">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 space-y-5">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">
            {route === '/bantuan' ? 'Pusat Bantuan' : 'Kontak Resmi'}
          </p>
          <h1 className="font-display text-3xl font-bold text-[#1A1A24]">
            {route === '/bantuan' ? 'Layanan Bantuan & Live Chat Peserta' : 'Hubungi Sekretariat Nasional DPBI'}
          </h1>
          <p className="text-sm text-[#4A4A5E] leading-relaxed">
            Gunakan kanal resmi untuk pertanyaan seleksi, kendala teknis, atau permohonan klarifikasi berkas.
          </p>

          <div className="glass-card rounded-2xl p-5 space-y-3 text-sm text-[#4A4A5E]">
            <div className="flex items-center gap-2.5">
              <Mail className="w-4 h-4 text-[#B8860B] shrink-0" />
              <span>{identity?.contactEmail || 'sekretariat@dutapelajarberbudaya.web.id'}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Phone className="w-4 h-4 text-[#B8860B] shrink-0" />
              <span className="font-mono-num">{identity?.contactPhone || '+62 811-0000-2027'}</span>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
              <span>{identity?.contactAddress || 'Sekretariat Nasional DPBI, Jakarta Pusat'}</span>
            </div>
            <a
              href={identity?.satuPortalUrl || 'https://satu.dutapelajarberbudaya.web.id/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6E4F2A] hover:underline pt-1"
            >
              <span>Portal Induk SATU DPBI</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="bg-[#1A1A24] text-white rounded-2xl p-5 space-y-3 border-b-4 border-[#D4A017]">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-[#D4A017]" />
              <h2 className="font-display text-base font-bold">Live Chat Pusat Bantuan Peserta</h2>
            </div>
            <p className="text-xs text-white/80 leading-relaxed">
              Sudah memiliki akun ADMISSION DPBI? Masuk untuk berinteraksi langsung dengan panitia melalui Live Chat terenkripsi (pesan dihapus otomatis dalam 7 hari).
            </p>
            <button
              type="button"
              onClick={() => onNavigate(participantLoggedIn ? '/portal/bantuan' : '/masuk')}
              className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#E5B32B] rounded-xl cursor-pointer"
            >
              {participantLoggedIn ? 'Buka Live Chat Sekarang' : 'Masuk untuk Live Chat'}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmitContact} className="lg:col-span-7 glass-card rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex items-center gap-2 border-b border-[#E4E6EC] pb-3">
            <HelpCircle className="w-5 h-5 text-[#B8860B]" />
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Kirim Pertanyaan / Aspirasi Publik</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={aspForm.senderName}
                onChange={(e) => setAspForm((f) => ({ ...f, senderName: e.target.value }))}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Email Aktif *</label>
              <input
                type="email"
                required
                value={aspForm.senderEmail}
                onChange={(e) => setAspForm((f) => ({ ...f, senderEmail: e.target.value }))}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kategori</label>
              <select
                value={aspForm.category}
                onChange={(e) => setAspForm((f) => ({ ...f, category: e.target.value }))}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
              >
                <option value="Pertanyaan">Pertanyaan Pendaftaran</option>
                <option value="Kendala Teknis">Kendala Teknis / OTP</option>
                <option value="Saran & Aspirasi">Saran &amp; Aspirasi</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Subjek *</label>
              <input
                type="text"
                required
                value={aspForm.subject}
                onChange={(e) => setAspForm((f) => ({ ...f, subject: e.target.value }))}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Pesan Lengkap *</label>
            <textarea
              rows={4}
              required
              value={aspForm.message}
              onChange={(e) => setAspForm((f) => ({ ...f, message: e.target.value }))}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
            />
          </div>
          <button
            type="submit"
            disabled={aspSubmitting}
            className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] rounded-xl cursor-pointer"
          >
            <Compass className="w-4 h-4 text-[#D4A017]" />
            <span>{aspSubmitting ? 'Mengirim...' : 'Kirim Pesan ke Sekretariat'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
