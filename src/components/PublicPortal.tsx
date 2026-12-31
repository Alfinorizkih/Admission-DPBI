import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Image as ImageIcon,
  Mail,
  MapPin,
  MessageSquarePlus,
  Newspaper,
  Phone,
  Quote,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '../api/client';
import type {
  CmsArticle,
  FeaturedProgramItem,
  GalleryAlbum,
  ProgramItem,
  SelectionStageConfig,
  SiteIdentity,
  TestimonialItem,
} from '../types';
import type { AppRoute } from './Navbar';

interface PublicOverviewData {
  programs: ProgramItem[];
  activeProgram: ProgramItem | null;
  stages: SelectionStageConfig[];
  cms: Record<string, { title: string; subtitle: string; body: any }>;
  siteIdentity?: SiteIdentity | null;
  galleryAlbums?: GalleryAlbum[];
  articles?: CmsArticle[];
  featuredPrograms?: FeaturedProgramItem[];
  testimonials?: TestimonialItem[];
  announcements: Array<{
    id: number;
    program_id: number | null;
    title: string;
    category: string;
    summary: string;
    content: string;
    published_at: string;
  }>;
  publicStats: {
    totalApplicants: number;
    verifiedApplicants?: number;
    representedProvinces: number;
    graduatedCount?: number;
    totalTargetProvinces: number;
  };
}

interface PublicPortalProps {
  overview: PublicOverviewData | null;
  loading: boolean;
  onNavigate: (route: AppRoute, anchor?: string) => void;
  onSelectProgramForReg: (slug: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  segera_dibuka: 'Segera Dibuka',
  dibuka: 'Pendaftaran Dibuka',
  ditutup: 'Pendaftaran Ditutup',
  dalam_seleksi: 'Dalam Proses Seleksi',
  pengumuman: 'Tahap Pengumuman',
  selesai: 'Program Selesai',
  diarsipkan: 'Diarsipkan',
};

export function PublicPortal({ overview, loading, onNavigate, onSelectProgramForReg }: PublicPortalProps) {
  const [selectedProgramSlug, setSelectedProgramSlug] = useState<string | null>(null);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [countdown, setCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });
  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState<number | null>(null);

  const [activeAlbumId, setActiveAlbumId] = useState<number | 'all'>('all');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const [readingArticle, setReadingArticle] = useState<CmsArticle | null>(null);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [aspOpen, setAspOpen] = useState(false);
  const [aspForm, setAspForm] = useState({ senderName: '', senderEmail: '', category: 'Pertanyaan', subject: '', message: '' });
  const [aspMsg, setAspMsg] = useState<string | null>(null);
  const [aspSubmitting, setAspSubmitting] = useState(false);

  const programs = overview?.programs || [];
  const activeProgram =
    programs.find((p) => p.slug === selectedProgramSlug) || overview?.activeProgram || programs[0] || null;

  useEffect(() => {
    if (!activeProgram?.registrationCloseAt) return;
    const targetMs = new Date(activeProgram.registrationCloseAt).getTime();
    const tick = () => {
      const diff = Math.max(0, targetMs - Date.now());
      setCountdown({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        minutes: Math.floor((diff % 3600000) / 60000),
        seconds: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [activeProgram?.registrationCloseAt]);

  if (loading || !overview) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 space-y-6">
        <div className="h-80 bg-[#E4E6EC]/60 rounded-2xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-[#E4E6EC]/60 rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const identity = overview.siteIdentity;
  const heroCms = overview.cms.hero?.body || {};
  const heroMedia = overview.cms.hero_media?.body || {};
  const aboutCms = overview.cms.about_dpbi || { title: 'Tentang DPBI', subtitle: '', body: { paragraphs: [], pillars: [] } };
  const faqs: Array<{ q: string; a: string }> = Array.isArray(overview.cms.faqs?.body) ? overview.cms.faqs.body : [];
  const guides: Array<{ step: string; title: string; desc: string }> = Array.isArray(overview.cms.guides?.body)
    ? overview.cms.guides.body
    : [];
  const partners: Array<{ name: string; role: string; url: string }> = Array.isArray(overview.cms.partners?.body)
    ? overview.cms.partners.body
    : [];
  const privacyPolicy = overview.cms.privacy_policy;
  const termsConditions = overview.cms.terms_conditions;
  const featuredPrograms = overview.featuredPrograms || [];
  const testimonials = overview.testimonials || [];

  const albums = overview.galleryAlbums || [];
  const allGalleryPhotos = albums.flatMap((a) =>
    (a.photos || []).map((ph) => ({ ...ph, albumTitle: a.title, activityDate: a.activityDate, albumId: a.id }))
  );
  const displayedPhotos =
    activeAlbumId === 'all' ? allGalleryPhotos : allGalleryPhotos.filter((p) => p.albumId === activeAlbumId);

  const handleSubmitAspiration = async (e: FormEvent) => {
    e.preventDefault();
    setAspSubmitting(true);
    setAspMsg(null);
    try {
      await apiFetch('/api/public/aspirations', {
        method: 'POST',
        body: JSON.stringify(aspForm),
      });
      setAspMsg('Terima kasih! Pesan atau pertanyaan Anda telah diterima oleh Sekretariat DPBI.');
      setAspForm({ senderName: '', senderEmail: '', category: 'Pertanyaan', subject: '', message: '' });
    } catch (err) {
      setAspMsg(err instanceof Error ? err.message : 'Gagal mengirim pesan.');
    } finally {
      setAspSubmitting(false);
    }
  };

  return (
    <div className="bg-[#FDFBF7] text-[#1A1A24] pb-16 lg:pb-0">
      {/* HERO SECTION — Official DPBI Ivory, White, Gold & Glass Surface Aesthetic */}
      <section className="relative bg-gradient-to-br from-[#FDFBF7] via-white to-[#FDF5E6] border-b border-[#E4E6EC] overflow-hidden">
        <div
          aria-hidden="true"
          className="absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#D4A017]/12 blur-3xl pointer-events-none"
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="flex items-center gap-3">
                <img
                  src={identity?.logoUrl || '/assets/dpbi/dpbi-logo.png'}
                  alt="Logo DPBI"
                  className="w-11 h-11 object-contain"
                />
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#B8860B]">
                    Selamat datang di ADMISSION DPBI!
                  </p>
                  <p className="text-[11px] font-medium text-[#6B6B7F]">
                    {heroCms.eyebrow || 'Pendaftaran Nasional Terbuka · 38 Provinsi'}
                  </p>
                </div>
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-extrabold text-[#1A1A24] leading-[1.12] tracking-tight">
                Mulai Perjalananmu, Jadilah Bagian dari Generasi Pelajar Berbudaya.
              </h1>

              <p className="text-base sm:text-lg text-[#4A4A5E] max-w-2xl leading-relaxed">
                {activeProgram?.description || overview.cms.hero?.subtitle}
              </p>

              {/* Period & Status Strip + Countdown */}
              {activeProgram && (
                <div className="glass-card rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A4A5E]">
                    <span className="font-bold text-[#6E4F2A]">{activeProgram.batchName}</span>
                    <span className="font-semibold text-[#1A1A24]">
                      Status: <strong className="text-[#B8860B]">{STATUS_LABELS[activeProgram.status] || activeProgram.status}</strong>
                    </span>
                    <span className="font-mono-num">
                      Periode: {activeProgram.registrationOpenAt.slice(0, 10)} s.d. {activeProgram.registrationCloseAt.slice(0, 10)}
                    </span>
                  </div>

                  <div aria-label="Hitung mundur penutupan pendaftaran" className="grid grid-cols-4 gap-3 text-center">
                    {[
                      { label: 'Hari', val: countdown.days },
                      { label: 'Jam', val: countdown.hours },
                      { label: 'Menit', val: countdown.minutes },
                      { label: 'Detik', val: countdown.seconds },
                    ].map((unit) => (
                      <div key={unit.label} className="bg-[#FDFBF7] border border-[#D4A017]/30 rounded-xl py-2.5 px-2">
                        <div className="font-mono-num text-xl sm:text-2xl font-bold text-[#1A1A24]">
                          {String(unit.val).padStart(2, '0')}
                        </div>
                        <div className="text-[11px] font-medium text-[#6B6B7F] mt-0.5">{unit.label}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Primary & Secondary CTAs */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (activeProgram) onSelectProgramForReg(activeProgram.slug);
                    onNavigate('/daftar');
                  }}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] border border-[#D4A017]/60 rounded-xl shadow-sm transition-colors cursor-pointer"
                >
                  <span>{heroCms.ctaPrimary || 'Daftar Sekarang'}</span>
                  <ArrowRight className="w-4 h-4 text-[#D4A017]" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/daftar-akun')}
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-[#1A1A24] bg-white hover:bg-[#FDF5E6] border border-[#E4E6EC] rounded-xl transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-[#B8860B]" />
                  <span>Buat Akun Peserta</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/hasil-seleksi')}
                  className="inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold text-[#6E4F2A] bg-[#FDF5E6] hover:bg-[#F5E7C4] border border-[#D4A017]/40 rounded-xl transition-colors cursor-pointer"
                >
                  <span>{heroCms.ctaSecondary || 'Cek Hasil Seleksi'}</span>
                </button>
              </div>
            </div>

            {/* Hero CMS Photography Frame */}
            <div className="lg:col-span-5">
              <div className="relative rounded-2xl overflow-hidden border-2 border-[#D4A017]/35 bg-[#1A1A24] shadow-lg aspect-[4/3]">
                <img
                  src={heroMedia.heroImageUrl || '/src/assets/images/hero_dpbi_ambassadors_1798627660100.jpg'}
                  alt={heroMedia.heroImageAlt || 'Delegasi Duta Pelajar Berbudaya Indonesia'}
                  style={{ objectPosition: heroMedia.heroFocal || 'center center' }}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#14141E]/95 via-[#14141E]/50 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-5 text-white">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F5D98F]">
                    {identity?.tagline || 'Berbudaya, Bergerak, Berdampak untuk Negeri'}
                  </p>
                  <p className="text-xs sm:text-sm text-white/90 mt-1 leading-snug">
                    Dapatkan Kartu Peserta Digital, pantau progres 6 fase seleksi, dan unggah berkas persyaratan secara terstruktur.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-Column Live Statistics Strip */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card rounded-xl p-5">
              <p className="text-xs uppercase tracking-wider text-[#6B6B7F]">Total Pendaftar</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-1.5">
                {overview.publicStats.totalApplicants}
              </p>
              <p className="text-[11px] text-[#6B6B7F] mt-1">Tercatat di sistem</p>
            </div>
            <div className="glass-card rounded-xl p-5">
              <p className="text-xs uppercase tracking-wider text-[#6B6B7F]">Lolos Administrasi</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#B8860B] mt-1.5">
                {overview.publicStats.verifiedApplicants ?? 0}
              </p>
              <p className="text-[11px] text-[#6B6B7F] mt-1">Peserta terverifikasi</p>
            </div>
            <div className="glass-card rounded-xl p-5">
              <p className="text-xs uppercase tracking-wider text-[#6B6B7F]">Sebaran Daerah</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-1.5">
                {overview.publicStats.representedProvinces}
                <span className="text-sm font-normal text-[#6B6B7F] ml-1">/ {overview.publicStats.totalTargetProvinces} Prov</span>
              </p>
              <p className="text-[11px] text-[#6B6B7F] mt-1">Target Nusantara</p>
            </div>
            <div className="glass-card rounded-xl p-5">
              <p className="text-xs uppercase tracking-wider text-[#6B6B7F]">Duta Terpilih</p>
              <p className="font-mono-num text-2xl sm:text-3xl font-bold text-[#6E4F2A] mt-1.5">
                {overview.publicStats.graduatedCount ?? 0}
              </p>
              <p className="text-[11px] text-[#6B6B7F] mt-1">Finalisasi lulus resmi</p>
            </div>
          </div>
        </div>
      </section>

      {/* TENTANG PROGRAM DPBI */}
      <section id="tentang" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Tentang Program</p>
              <button type="button" onClick={() => onNavigate('/tentang')} className="text-xs font-bold text-[#6E4F2A] hover:underline cursor-pointer">
                Selengkapnya →
              </button>
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#1A1A24]">{aboutCms.title}</h2>
            <p className="text-base text-[#4A4A5E] leading-relaxed">{aboutCms.subtitle}</p>
            {(aboutCms.body?.paragraphs || []).map((p: string, idx: number) => (
              <p key={idx} className="text-sm sm:text-base text-[#4A4A5E] leading-relaxed">
                {p}
              </p>
            ))}

            <div className="pt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(aboutCms.body?.pillars || []).map((pil: { title: string; desc: string }, idx: number) => (
                <div key={idx} className="glass-card rounded-xl p-4">
                  <p className="font-mono-num text-xs font-bold text-[#D4A017]">0{idx + 1}</p>
                  <h3 className="text-sm font-bold text-[#1A1A24] mt-1">{pil.title}</h3>
                  <p className="text-xs text-[#4A4A5E] mt-1.5 leading-relaxed">{pil.desc}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <figure className="glass-card rounded-2xl overflow-hidden">
              <img
                src={heroMedia.cultureImageUrl || '/src/assets/images/stage_cultural_heritage_1798627661076.jpg'}
                alt="Pelestarian Budaya Nusantara"
                className="w-full h-56 object-cover"
              />
              <figcaption className="p-4 text-xs text-[#4A4A5E] leading-relaxed">
                Pelestarian batik, wastra, seni tradisional, dan kearifan lokal sebagai fondasi karakter pelajar berbudaya.
              </figcaption>
            </figure>
            <figure className="glass-card rounded-2xl overflow-hidden">
              <img
                src={heroMedia.forumImageUrl || '/src/assets/images/stage_youth_forum_1798627661250.jpg'}
                alt="Forum Kepemimpinan Pelajar"
                className="w-full h-56 object-cover"
              />
              <figcaption className="p-4 text-xs text-[#4A4A5E] leading-relaxed">
                Kepemimpinan pelajar dan diplomasi gagasan antarperwakilan 38 provinsi di Indonesia.
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* PROGRAM BUDAYA UNGGULAN */}
      {featuredPrograms.length > 0 && (
        <section className="bg-white border-y border-[#E4E6EC] py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Aksi Nyata Delegasi</p>
                <h2 className="font-display text-3xl font-bold text-[#1A1A24] mt-1">Program Budaya Unggulan</h2>
                <p className="text-sm text-[#4A4A5E] mt-1">
                  Tiga program unggulan DPBI yang dapat dipilih peserta sebagai fokus kontribusi nyata.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/program')}
                className="self-start sm:self-auto px-4 py-2 text-xs font-bold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl hover:bg-[#F5E7C4] cursor-pointer"
              >
                Lihat Detail Semua Program →
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {featuredPrograms.map((fp) => (
                <article key={fp.id} className="glass-panel rounded-2xl overflow-hidden flex flex-col justify-between">
                  <div>
                    {fp.coverUrl && (
                      <div className="aspect-[16/10] bg-[#FDF5E6] overflow-hidden">
                        <img src={fp.coverUrl} alt={fp.title} className="w-full h-full object-cover" />
                      </div>
                    )}
                    <div className="p-5 space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#B8860B]">{fp.tagline}</p>
                      <h3 className="font-display text-xl font-bold text-[#1A1A24]">{fp.title}</h3>
                      <p className="text-xs sm:text-sm text-[#4A4A5E] leading-relaxed">{fp.description}</p>
                      {fp.sampleActivities.length > 0 && (
                        <ul className="pt-2 space-y-1 text-xs text-[#4A4A5E]">
                          {fp.sampleActivities.slice(0, 2).map((act, i) => (
                            <li key={i} className="flex items-start gap-1.5">
                              <Sparkles className="w-3.5 h-3.5 text-[#D4A017] shrink-0 mt-0.5" />
                              <span>{act}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                  <div className="px-5 pb-5 pt-3 border-t border-[#E4E6EC] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('/program')}
                      className="text-xs font-semibold text-[#6E4F2A] hover:underline cursor-pointer"
                    >
                      Rincian Program
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (activeProgram) onSelectProgramForReg(activeProgram.slug);
                        onNavigate('/daftar');
                      }}
                      className="px-3.5 py-2 text-xs font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] rounded-xl cursor-pointer"
                    >
                      Pilih &amp; Daftar
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* PERSYARATAN, BENEFIT & DETAIL PROGRAM */}
      <section id="program" className="bg-[#FDFBF7] border-b border-[#E4E6EC] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Persyaratan &amp; Benefit</p>
              <h2 className="font-display text-3xl font-bold text-[#1A1A24] mt-1">Program Seleksi Aktif</h2>
            </div>
            {programs.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {programs.map((prog) => (
                  <button
                    key={prog.id}
                    type="button"
                    onClick={() => setSelectedProgramSlug(prog.slug)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      activeProgram?.slug === prog.slug
                        ? 'bg-[#1A1A24] text-white border-[#1A1A24]'
                        : 'bg-white text-[#1A1A24] border-[#E4E6EC] hover:bg-[#FDF5E6]'
                    }`}
                  >
                    {prog.batchName}
                  </button>
                ))}
              </div>
            )}
          </div>

          {activeProgram && (
            <div className="glass-card rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[#E4E6EC]">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#4A4A5E]">
                    <span className="font-bold text-[#B8860B]">{activeProgram.batchName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{STATUS_LABELS[activeProgram.status] || activeProgram.status}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeProgram.regionScope}</span>
                  </div>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24]">{activeProgram.name}</h3>
                  <p className="text-sm font-medium text-[#6E4F2A]">Tema: {activeProgram.theme}</p>
                </div>

                <button
                  type="button"
                  disabled={activeProgram.status !== 'dibuka'}
                  onClick={() => {
                    onSelectProgramForReg(activeProgram.slug);
                    onNavigate('/daftar');
                  }}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] border border-[#D4A017]/50 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{activeProgram.status === 'dibuka' ? 'Daftar Sekarang' : 'Pendaftaran Ditutup'}</span>
                  <ArrowRight className="w-4 h-4 text-[#D4A017]" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B6B7F]">Tujuan Penyelenggaraan</h4>
                  <p className="text-sm text-[#4A4A5E] mt-1.5 leading-relaxed">{activeProgram.objectives}</p>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B6B7F]">Sasaran Peserta</h4>
                  <p className="text-sm text-[#4A4A5E] mt-1.5 leading-relaxed">{activeProgram.targetParticipants}</p>
                </div>
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B6B7F]">Kuota &amp; Pengumuman</h4>
                  <p className="text-sm text-[#1A1A24] mt-1.5 font-mono-num font-semibold">
                    {activeProgram.quota} Delegasi Terpilih
                  </p>
                  <p className="text-xs text-[#6B6B7F] mt-1 font-mono-num">
                    Jadwal Pengumuman: {activeProgram.announcementDateAt.slice(0, 10)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[#E4E6EC]">
                <div className="bg-white border border-[#E4E6EC] rounded-xl p-5">
                  <h4 className="font-display text-lg font-bold text-[#1A1A24] mb-3">Persyaratan Peserta</h4>
                  <ul className="space-y-2.5 text-sm text-[#4A4A5E]">
                    {activeProgram.requirementsSummary.map((req, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="font-mono-num text-xs font-bold text-[#B8860B] mt-0.5">0{idx + 1}.</span>
                        <span>{req}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="bg-white border border-[#E4E6EC] rounded-xl p-5">
                  <h4 className="font-display text-lg font-bold text-[#1A1A24] mb-3">Benefit &amp; Pembinaan</h4>
                  <ul className="space-y-2.5 text-sm text-[#4A4A5E]">
                    {activeProgram.benefitsSummary.map((ben, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="font-mono-num text-xs font-bold text-[#6E4F2A] mt-0.5">0{idx + 1}.</span>
                        <span>{ben}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* TESTIMONI DELEGASI & ALUMNI */}
      {testimonials.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Cerita Delegasi</p>
            <h2 className="font-display text-3xl font-bold text-[#1A1A24] mt-1">Testimoni Alumni &amp; Duta</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {testimonials.map((tm) => (
              <blockquote key={tm.id} className="glass-card rounded-2xl p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <Quote className="w-6 h-6 text-[#D4A017]" />
                  <p className="text-sm text-[#4A4A5E] leading-relaxed">“{tm.quote}”</p>
                </div>
                <footer className="pt-3 border-t border-[#E4E6EC]">
                  <p className="text-sm font-bold text-[#1A1A24]">{tm.personName}</p>
                  <p className="text-xs text-[#6E4F2A]">{tm.roleOrBatch} · {tm.province}</p>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* GALERI KEGIATAN DPBI */}
      <section id="galeri" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Dokumentasi Resmi</p>
            <h2 className="font-display text-3xl font-bold text-[#1A1A24] mt-1">Galeri Kegiatan DPBI</h2>
            <p className="text-sm text-[#4A4A5E] mt-1">
              Rekam jejak kegiatan kepemimpinan pelajar, ekspedisi budaya, dan pengukuhan duta Nusantara.
            </p>
          </div>
          {albums.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveAlbumId('all')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                  activeAlbumId === 'all'
                    ? 'bg-[#1A1A24] text-white border-[#1A1A24]'
                    : 'bg-white text-[#1A1A24] border-[#E4E6EC] hover:bg-[#FDF5E6]'
                }`}
              >
                Semua Album
              </button>
              {albums.map((alb) => (
                <button
                  key={alb.id}
                  type="button"
                  onClick={() => setActiveAlbumId(alb.id)}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    activeAlbumId === alb.id
                      ? 'bg-[#1A1A24] text-white border-[#1A1A24]'
                      : 'bg-white text-[#1A1A24] border-[#E4E6EC] hover:bg-[#FDF5E6]'
                  }`}
                >
                  {alb.title}
                </button>
              ))}
            </div>
          )}
        </div>

        {displayedPhotos.length === 0 ? (
          <div className="bg-white border border-[#E4E6EC] rounded-2xl p-10 text-center text-sm text-[#6B6B7F]">
            <ImageIcon className="w-8 h-8 mx-auto text-[#D4A017] mb-2" />
            Dokumentasi foto kegiatan akan segera diperbarui melalui CMS Galeri.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {displayedPhotos.map((photo, idx) => (
              <button
                key={`${photo.albumId}-${photo.id}-${idx}`}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className="group text-left glass-card rounded-2xl overflow-hidden hover:border-[#D4A017] transition-colors cursor-pointer"
              >
                <div className="aspect-[16/10] overflow-hidden bg-[#FDF5E6]">
                  <img
                    src={photo.fileUrl}
                    alt={photo.altText}
                    style={{ objectPosition: photo.focalPosition || 'center center' }}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#B8860B]">
                    {photo.albumTitle} · <span className="font-mono-num">{photo.activityDate}</span>
                  </p>
                  <p className="text-xs sm:text-sm font-medium text-[#1A1A24] mt-1 line-clamp-2">{photo.caption || photo.altText}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* TAHAPAN SELEKSI & JADWAL */}
      <section id="tahapan" className="bg-white border-y border-[#E4E6EC] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Alur Seleksi Resmi</p>
              <h2 className="font-display text-3xl font-bold text-[#1A1A24] mt-1">Tiga Tahap Seleksi Terstruktur</h2>
              <p className="text-sm sm:text-base text-[#4A4A5E] mt-2 max-w-2xl">
                Penilaian objektif dan transparan dari verifikasi berkas hingga penetapan delegasi nasional.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => onNavigate('/jadwal')} className="px-4 py-2 text-xs font-bold text-[#6E4F2A] bg-[#FDF5E6] rounded-xl border border-[#D4A017]/40 cursor-pointer">
                Jadwal Lengkap
              </button>
              <button type="button" onClick={() => onNavigate('/panduan')} className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-white rounded-xl border border-[#E4E6EC] cursor-pointer">
                Panduan Berkas
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {(overview.stages || []).map((stage, idx) => (
              <div key={stage.stageKey || idx} className="glass-panel rounded-2xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between text-xs text-[#6B6B7F] mb-3">
                    <span className="font-mono-num font-bold text-[#B8860B]">TAHAP 0{idx + 1}</span>
                    <span>
                      {stage.scoringMode === 'eligibility' ? 'Kelayakan Berkas' : `Bobot ${stage.weightPercent}%`}
                    </span>
                  </div>
                  <h3 className="font-display text-xl font-bold text-[#1A1A24]">{stage.title}</h3>
                  <p className="text-sm text-[#4A4A5E] mt-2 leading-relaxed">{stage.description}</p>
                </div>
                {stage.scheduleStart && (
                  <p className="mt-5 pt-4 border-t border-[#E4E6EC] text-xs font-mono-num text-[#6B6B7F]">
                    Jadwal: {stage.scheduleStart.slice(0, 10)} s.d. {stage.scheduleEnd?.slice(0, 10) || '-'}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div id="jadwal" className="glass-panel rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-2xl font-bold text-[#1A1A24]">Jadwal Seleksi</h3>
                <button type="button" onClick={() => onNavigate('/jadwal')} className="text-xs font-bold text-[#B8860B] hover:underline cursor-pointer">
                  Lihat semua
                </button>
              </div>
              <div className="divide-y divide-[#E4E6EC]">
                {(activeProgram?.schedulesSummary || []).map((sch, idx) => (
                  <div key={idx} className="py-3.5 flex items-center justify-between gap-4 text-sm">
                    <div>
                      <p className="font-semibold text-[#1A1A24]">{sch.label}</p>
                      <p className="text-xs font-mono-num text-[#6B6B7F] mt-0.5">{sch.dateRange}</p>
                    </div>
                    <span className="text-xs font-bold text-[#B8860B] whitespace-nowrap">{sch.status}</span>
                  </div>
                ))}
              </div>
            </div>

            <div id="panduan" className="glass-panel rounded-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-display text-2xl font-bold text-[#1A1A24]">Panduan Pendaftaran</h3>
                <button type="button" onClick={() => onNavigate('/panduan')} className="text-xs font-bold text-[#B8860B] hover:underline cursor-pointer">
                  Checklist Berkas
                </button>
              </div>
              <div className="space-y-4">
                {guides.map((g, idx) => (
                  <div key={idx} className="flex items-start gap-4">
                    <span className="font-mono-num text-sm font-bold text-white bg-[#1A1A24] border border-[#D4A017]/50 rounded-lg px-2.5 py-1.5 shrink-0">
                      {g.step}
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-[#1A1A24]">{g.title}</h4>
                      <p className="text-xs text-[#4A4A5E] mt-1 leading-relaxed">{g.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ARTIKEL/BERITA & PENGUMUMAN RESMI + FAQ */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-14">
        {(overview.articles || []).length > 0 && (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Warta &amp; Informasi</p>
              <h2 className="font-display text-3xl font-bold text-[#1A1A24] mt-1">Berita &amp; Panduan Seleksi</h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(overview.articles || []).map((art) => (
                <article
                  key={art.id}
                  className="glass-card rounded-2xl overflow-hidden flex flex-col sm:flex-row"
                >
                  {art.coverUrl && (
                    <img
                      src={art.coverUrl}
                      alt={art.title}
                      className="sm:w-44 h-44 sm:h-auto object-cover shrink-0 bg-[#FDF5E6]"
                    />
                  )}
                  <div className="p-5 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#B8860B]">
                        {art.category} {art.publishAt ? `· ${art.publishAt.slice(0, 10)}` : ''}
                      </p>
                      <h3 className="font-display text-lg font-bold text-[#1A1A24] mt-1">{art.title}</h3>
                      <p className="text-xs text-[#4A4A5E] mt-1.5 leading-relaxed">{art.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReadingArticle(art)}
                      className="self-start inline-flex items-center gap-1.5 text-xs font-bold text-[#1A1A24] underline decoration-[#D4A017] underline-offset-4 cursor-pointer"
                    >
                      <Newspaper className="w-3.5 h-3.5 text-[#B8860B]" />
                      Baca Artikel
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Papan Informasi</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24]">Pengumuman Resmi</h2>
            <div className="space-y-3">
              {overview.announcements.map((ann) => {
                const expanded = selectedAnnouncementId === ann.id;
                return (
                  <article key={ann.id} className="border border-[#E4E6EC] rounded-xl p-4 bg-white">
                    <div className="flex items-center gap-2 text-xs text-[#6B6B7F]">
                      <span className="font-bold text-[#B8860B]">{ann.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">{ann.published_at.slice(0, 10)}</span>
                    </div>
                    <h3 className="text-sm font-bold text-[#1A1A24] mt-1.5">{ann.title}</h3>
                    <p className="text-xs text-[#4A4A5E] mt-1.5 leading-relaxed">
                      {expanded ? ann.content : ann.summary}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSelectedAnnouncementId(expanded ? null : ann.id)}
                      className="mt-2 text-xs font-semibold text-[#1A1A24] underline decoration-[#D4A017] underline-offset-4 cursor-pointer"
                    >
                      {expanded ? 'Tutup rincian' : 'Baca selengkapnya'}
                    </button>
                  </article>
                );
              })}
            </div>
          </div>

          <div id="faq" className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">Pusat Bantuan</p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24]">
                  Pertanyaan yang Sering Diajukan
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/faq')}
                  className="px-3.5 py-2 text-xs font-bold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-xl hover:bg-[#FDF5E6] cursor-pointer"
                >
                  Semua FAQ
                </button>
                <button
                  type="button"
                  onClick={() => setAspOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/50 rounded-xl hover:bg-[#F5E7C4] cursor-pointer"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  Kirim Pertanyaan
                </button>
              </div>
            </div>
            <div className="divide-y divide-[#E4E6EC] border border-[#E4E6EC] rounded-2xl bg-white overflow-hidden">
              {faqs.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={idx}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#1A1A24] hover:bg-[#FDFBF7] cursor-pointer"
                    >
                      <span>{item.q}</span>
                      {isOpen ? <ChevronUp className="w-4 h-4 shrink-0 text-[#B8860B]" /> : <ChevronDown className="w-4 h-4 shrink-0" />}
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm text-[#4A4A5E] leading-relaxed">{item.a}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Ekosistem & Mitra */}
        {partners.length > 0 && (
          <div className="glass-card rounded-2xl p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B] mb-4">Ekosistem &amp; Mitra Resmi</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {partners.map((pt, i) => (
                <a
                  key={i}
                  href={pt.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 rounded-xl bg-[#FDFBF7] border border-[#E4E6EC] hover:border-[#D4A017] transition-colors flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[#1A1A24]">{pt.name}</p>
                    <p className="text-xs text-[#6B6B7F] mt-0.5">{pt.role}</p>
                  </div>
                  <ExternalLink className="w-4 h-4 text-[#B8860B] shrink-0" />
                </a>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* CTA BANNER & OFFICIAL INSTITUTIONAL FOOTER */}
      <section className="bg-[#14141E] text-white border-t-4 border-[#D4A017]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">Siap Mengikuti Seleksi DPBI?</h2>
            <p className="text-sm text-white/75 mt-1">
              Mulai dari pembuatan akun berverifikasi atau langsung isi formulir pendaftaran nasional.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                if (activeProgram) onSelectProgramForReg(activeProgram.slug);
                onNavigate('/daftar');
              }}
              className="px-6 py-3 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#E5B32B] rounded-xl cursor-pointer"
            >
              Daftar Sekarang
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/daftar-akun')}
              className="px-5 py-3 text-sm font-semibold text-white border border-white/25 hover:bg-white/10 rounded-xl cursor-pointer"
            >
              Buat Akun
            </button>
          </div>
        </div>

        <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 md:grid-cols-12 gap-8 text-sm">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-3">
              <img
                src={identity?.logoUrl || '/assets/dpbi/dpbi-logo.png'}
                alt="Logo Resmi DPBI"
                className="w-11 h-11 object-contain bg-white rounded-full p-0.5"
              />
              <div>
                <h3 className="font-display text-base font-bold text-white">
                  {identity?.siteName || 'Duta Pelajar Berbudaya Indonesia'}
                </h3>
                <p className="text-xs text-[#F5D98F]">{identity?.tagline}</p>
              </div>
            </div>
            <p className="text-xs text-white/75 leading-relaxed">
              {identity?.footerEcosystemText ||
                'Portal Pendaftaran ini merupakan bagian dari ekosistem digital Duta Pelajar Berbudaya Indonesia.'}
            </p>
            <p className="text-xs text-[#F5D98F] leading-relaxed">
              {identity?.footerSatuText ||
                'Terhubung dengan SATU DPBI — Sistem Administrasi Terpadu Duta Pelajar Berbudaya Indonesia.'}
            </p>
            <a
              href={identity?.satuPortalUrl || 'https://satu.dutapelajarberbudaya.web.id/'}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4A017] hover:underline"
            >
              <span>Kunjungi Portal SATU DPBI</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="md:col-span-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5D98F] mb-3">Navigasi &amp; Hukum</h4>
            <ul className="space-y-2 text-xs text-white/80">
              <li>
                <button type="button" onClick={() => onNavigate('/daftar')} className="hover:text-white cursor-pointer">
                  Formulir Pendaftaran
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/portal')} className="hover:text-white cursor-pointer">
                  Portal Peserta &amp; Berkas
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/hasil-seleksi')} className="hover:text-white cursor-pointer">
                  Pengumuman Hasil Seleksi
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/persetujuan-orang-tua')} className="hover:text-white cursor-pointer">
                  Persetujuan Orang Tua / Wali
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/kebijakan-privasi')} className="hover:text-white underline decoration-white/30 cursor-pointer">
                  Kebijakan Privasi
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/syarat-ketentuan')} className="hover:text-white underline decoration-white/30 cursor-pointer">
                  Syarat dan Ketentuan
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('/admin')} className="hover:text-white cursor-pointer">
                  Dashboard Panitia &amp; Admin
                </button>
              </li>
            </ul>
          </div>

          <div id="kontak" className="md:col-span-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#F5D98F] mb-3">Kontak &amp; Kanal Resmi</h4>
            <ul className="space-y-2.5 text-xs text-white/80">
              <li className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#D4A017] shrink-0" />
                <span>{identity?.contactEmail || heroCms.contactEmail || 'sekretariat@dutapelajarberbudaya.web.id'}</span>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-[#D4A017] shrink-0" />
                <span className="font-mono-num">{identity?.contactPhone || '+62 811-0000-2027'}</span>
              </li>
              <li className="flex items-center gap-2">
                <ExternalLink className="w-3.5 h-3.5 text-[#D4A017] shrink-0" />
                <span>Instagram Resmi: {identity?.socialInstagram || heroCms.contactInstagram || '@dutapelajarberbudaya'}</span>
              </li>
              <li className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#D4A017] shrink-0 mt-0.5" />
                <span>{identity?.contactAddress || heroCms.contactAddress || 'Sekretariat Nasional DPBI, Jakarta Pusat'}</span>
              </li>
              <li className="pt-1">
                <button type="button" onClick={() => onNavigate('/bantuan')} className="text-[#F5D98F] font-semibold hover:underline cursor-pointer">
                  Pusat Bantuan &amp; Hubungi Kami →
                </button>
              </li>
            </ul>
          </div>
        </footer>
        <div className="border-t border-white/10 py-4 px-4 text-center text-xs text-white/65 flex flex-col sm:flex-row items-center justify-center gap-2">
          <span>© {new Date().getFullYear()} Duta Pelajar Berbudaya Indonesia (DPBI).</span>
          <span className="hidden sm:inline">·</span>
          <span className="text-[#F5D98F] font-semibold">{identity?.footerPoweredText || 'Powered by SATU DPBI.'}</span>
        </div>
      </section>

      {/* GALLERY LIGHTBOX CAROUSEL MODAL */}
      {lightboxIdx !== null && displayedPhotos[lightboxIdx] && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="relative bg-white rounded-2xl max-w-4xl w-full overflow-hidden shadow-2xl">
            <button
              type="button"
              aria-label="Tutup galeri"
              onClick={() => setLightboxIdx(null)}
              className="absolute top-3 right-3 z-10 p-2 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="relative bg-[#14141E] aspect-[16/10] flex items-center justify-center">
              <img
                src={displayedPhotos[lightboxIdx].fileUrl}
                alt={displayedPhotos[lightboxIdx].altText}
                style={{ objectPosition: displayedPhotos[lightboxIdx].focalPosition || 'center center' }}
                className="w-full h-full object-contain"
              />
              {displayedPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Foto sebelumnya"
                    onClick={() => setLightboxIdx((lightboxIdx - 1 + displayedPhotos.length) % displayedPhotos.length)}
                    className="absolute left-3 p-2 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Foto berikutnya"
                    onClick={() => setLightboxIdx((lightboxIdx + 1) % displayedPhotos.length)}
                    className="absolute right-3 p-2 rounded-full bg-black/60 text-white hover:bg-black cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            <div className="p-5 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-[#B8860B]">
                  {displayedPhotos[lightboxIdx].albumTitle} · {displayedPhotos[lightboxIdx].activityDate}
                </p>
                <p className="text-sm font-semibold text-[#1A1A24] mt-1">
                  {displayedPhotos[lightboxIdx].caption || displayedPhotos[lightboxIdx].altText}
                </p>
              </div>
              <span className="font-mono-num text-xs text-[#6B6B7F] shrink-0">
                {lightboxIdx + 1} / {displayedPhotos.length}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ARTICLE READER MODAL */}
      {readingArticle && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 sm:p-8 space-y-4 my-8 max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">{readingArticle.category}</p>
                <h3 className="font-display text-2xl font-bold text-[#1A1A24] mt-1">{readingArticle.title}</h3>
              </div>
              <button type="button" onClick={() => setReadingArticle(null)} className="p-1.5 rounded-lg hover:bg-[#FDF5E6] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {readingArticle.coverUrl && (
              <img src={readingArticle.coverUrl} alt={readingArticle.title} className="w-full h-56 object-cover rounded-xl" />
            )}
            <div className="text-sm text-[#4A4A5E] leading-relaxed whitespace-pre-line">{readingArticle.content}</div>
          </div>
        </div>
      )}

      {/* PRIVACY POLICY & TERMS MODAL */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 sm:p-8 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E4E6EC] pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#B8860B]" />
                <h3 className="font-display text-xl font-bold text-[#1A1A24]">
                  {legalModal === 'privacy' ? privacyPolicy?.title || 'Kebijakan Privasi' : termsConditions?.title || 'Syarat dan Ketentuan'}
                </h3>
              </div>
              <button type="button" onClick={() => setLegalModal(null)} className="p-1 rounded hover:bg-[#FDF5E6] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#6B6B7F]">
              {legalModal === 'privacy' ? privacyPolicy?.subtitle : termsConditions?.subtitle}
            </p>
            <ul className="space-y-3 text-sm text-[#4A4A5E] list-disc pl-5">
              {((legalModal === 'privacy' ? privacyPolicy?.body?.sections : termsConditions?.body?.sections) || []).map(
                (sec: string, idx: number) => (
                  <li key={idx}>{sec}</li>
                )
              )}
            </ul>
          </div>
        </div>
      )}

      {/* PUBLIC ASPIRATION / HELP MODAL */}
      {aspOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitAspiration} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E4E6EC] pb-3">
              <div>
                <h3 className="font-display text-xl font-bold text-[#1A1A24]">Pusat Bantuan &amp; Aspirasi Publik</h3>
                <p className="text-xs text-[#6B6B7F]">Sampaikan pertanyaan seleksi atau aspirasi kepada panitia DPBI.</p>
              </div>
              <button type="button" onClick={() => setAspOpen(false)} className="p-1 rounded hover:bg-[#FDF5E6] cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            {aspMsg && <p className="p-3 rounded-lg bg-[#FDF5E6] border border-[#D4A017]/40 text-xs font-semibold text-[#6E4F2A]">{aspMsg}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Nama Lengkap"
                value={aspForm.senderName}
                onChange={(e) => setAspForm((f) => ({ ...f, senderName: e.target.value }))}
                className="px-3 py-2 text-sm border border-[#E4E6EC] rounded-lg"
              />
              <input
                type="email"
                required
                placeholder="Email Aktif"
                value={aspForm.senderEmail}
                onChange={(e) => setAspForm((f) => ({ ...f, senderEmail: e.target.value }))}
                className="px-3 py-2 text-sm border border-[#E4E6EC] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={aspForm.category}
                onChange={(e) => setAspForm((f) => ({ ...f, category: e.target.value }))}
                className="px-3 py-2 text-sm border border-[#E4E6EC] rounded-lg bg-white"
              >
                <option value="Pertanyaan">Pertanyaan Pendaftaran</option>
                <option value="Kendala Teknis">Kendala Teknis</option>
                <option value="Saran & Aspirasi">Saran &amp; Aspirasi</option>
              </select>
              <input
                type="text"
                required
                placeholder="Subjek Pesan"
                value={aspForm.subject}
                onChange={(e) => setAspForm((f) => ({ ...f, subject: e.target.value }))}
                className="px-3 py-2 text-sm border border-[#E4E6EC] rounded-lg"
              />
            </div>
            <textarea
              rows={3}
              required
              placeholder="Tuliskan pertanyaan atau aspirasi Anda..."
              value={aspForm.message}
              onChange={(e) => setAspForm((f) => ({ ...f, message: e.target.value }))}
              className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAspOpen(false)} className="px-4 py-2 text-xs font-semibold border border-[#E4E6EC] rounded-lg cursor-pointer">
                Tutup
              </button>
              <button type="submit" disabled={aspSubmitting} className="px-5 py-2 text-xs font-bold text-white bg-[#1A1A24] rounded-lg cursor-pointer">
                {aspSubmitting ? 'Mengirim...' : 'Kirim Pesan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
