import { useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  HelpCircle,
  History,
  IdCard,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  ShieldAlert,
  Upload,
  User,
  Video,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, setParticipantToken } from '../api/client';
import { validatePasswordStrength } from '../lib/selectionEngine';
import { AuthPages } from './AuthPages';
import type { AppRoute } from './Navbar';
import { SupportChatPanel } from './SupportChatPanel';
import { useToast } from './ToastContext';

export type PortalTab =
  | 'dashboard'
  | 'profil'
  | 'formulir'
  | 'berkas'
  | 'seleksi'
  | 'jadwal'
  | 'informasi'
  | 'pengumuman'
  | 'notifikasi'
  | 'whatsapp'
  | 'riwayat'
  | 'akun'
  | 'bantuan';

interface ParticipantPortalProps {
  onNavigate: (route: AppRoute) => void;
  initialTab?: PortalTab;
  onAuthChanged?: (loggedIn: boolean, unreadCount?: number) => void;
}

export function ParticipantPortal({ onNavigate, initialTab = 'dashboard', onAuthChanged }: ParticipantPortalProps) {
  const { pushToast } = useToast();
  const [tab, setTab] = useState<PortalTab>(initialTab);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [bellOpen, setBellOpen] = useState(false);

  // Profile edit
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileForm, setProfileForm] = useState({
    fullName: '',
    whatsapp: '',
    city: '',
    district: '',
    address: '',
    schoolOrInstitution: '',
    educationLevel: '',
    schoolGrade: '',
    schoolMajor: '',
    educationYear: '',
    orgExperience: '',
    achievements: '',
    talents: '',
    contributionPlan: '',
    motivation: '',
  });

  // Change Request (Permohonan Koreksi Data)
  const [crField, setCrField] = useState('schoolOrInstitution');
  const [crValue, setCrValue] = useState('');
  const [crReason, setCrReason] = useState('');
  const [crSubmitting, setCrSubmitting] = useState(false);

  // Change password (in Pengaturan Akun tab)
  const [currentPassword, setCurrentPassword] = useState('');
  const [nextPassword, setNextPassword] = useState('');
  const [confirmNextPassword, setConfirmNextPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Video submission form
  const [videoUrl, setVideoUrl] = useState('');
  const [igUrl, setIgUrl] = useState('');
  const [collabClaimed, setCollabClaimed] = useState(true);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [videoSubmitting, setVideoSubmitting] = useState(false);
  const [videoMsg, setVideoMsg] = useState<string | null>(null);

  // Card PDF download loading
  const [downloadingCard, setDownloadingCard] = useState(false);
  const [uploadingReqId, setUploadingReqId] = useState<number | null>(null);

  useEffect(() => {
    if (initialTab) setTab(initialTab);
  }, [initialTab]);

  const loadPortal = async () => {
    setLoading(true);
    try {
      const me = await apiFetch<any>('/api/participant/me', { authScope: 'participant' });
      setData(me);
      onAuthChanged?.(true, me.unreadNotificationsCount || 0);

      if (me.participant) {
        setProfileForm({
          fullName: me.participant.fullName || '',
          whatsapp: me.participant.whatsapp || '',
          city: me.participant.city || '',
          district: me.participant.district || '',
          address: me.participant.address || '',
          schoolOrInstitution: me.participant.schoolOrInstitution || '',
          educationLevel: me.participant.educationLevel || '',
          schoolGrade: me.participant.schoolGrade || '',
          schoolMajor: me.participant.schoolMajor || '',
          educationYear: me.participant.educationYear || '',
          orgExperience: me.participant.orgExperience || '',
          achievements: me.participant.achievements || '',
          talents: me.participant.talents || '',
          contributionPlan: me.participant.contributionPlan || '',
          motivation: me.participant.motivation || '',
        });
      }
      if (me.videoSubmission) {
        setVideoUrl(me.videoSubmission.externalVideoUrl || '');
        setIgUrl(me.videoSubmission.instagramPostUrl || '');
        setCollabClaimed(me.videoSubmission.collabAccountClaimed ?? true);
      }
    } catch {
      setData(null);
      onAuthChanged?.(false, 0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortal();
  }, []);

  const handleLogout = async () => {
    await apiFetch('/api/public/logout', { method: 'POST' }).catch(() => {});
    setParticipantToken(null);
    setData(null);
    onAuthChanged?.(false, 0);
    pushToast('info', 'Anda telah keluar dari Portal Peserta.');
  };

  const handleDownloadCard = async () => {
    if (!data?.participant) return;
    setDownloadingCard(true);
    try {
      await downloadWithAuth(
        '/api/participant/card-pdf',
        `Kartu-Peserta-${data.participant.registrationNumber}.pdf`,
        'participant'
      );
      pushToast('success', 'Kartu Peserta Digital berhasil diunduh.');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengunduh Kartu Peserta.');
    } finally {
      setDownloadingCard(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    try {
      await apiFetch('/api/participant/profile', {
        method: 'PUT',
        authScope: 'participant',
        body: JSON.stringify(profileForm),
      });
      setProfileMsg('Profil berhasil diperbarui.');
      pushToast('success', 'Profil peserta diperbarui.');
      await loadPortal();
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    }
  };

  const handleSubmitChangeRequest = async (e: FormEvent) => {
    e.preventDefault();
    setCrSubmitting(true);
    try {
      await apiFetch('/api/participant/change-requests', {
        method: 'POST',
        authScope: 'participant',
        body: JSON.stringify({ fieldKey: crField, requestedValue: crValue, reason: crReason }),
      });
      setCrValue('');
      setCrReason('');
      pushToast('success', 'Permohonan koreksi data dikirim untuk ditinjau panitia.');
      await loadPortal();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengirim permohonan koreksi.');
    } finally {
      setCrSubmitting(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (nextPassword !== confirmNextPassword) {
      setPwMsg({ ok: false, text: 'Konfirmasi kata sandi baru tidak cocok.' });
      return;
    }
    const check = validatePasswordStrength(nextPassword, {
      email: data?.user?.email,
      fullName: data?.user?.fullName,
    });
    if (!check.valid) {
      setPwMsg({ ok: false, text: check.errors[0] });
      return;
    }
    try {
      const res = await apiFetch<{ ok: boolean; token?: string }>('/api/participant/change-password', {
        method: 'POST',
        authScope: 'participant',
        body: JSON.stringify({ currentPassword, newPassword: nextPassword }),
      });
      if (res.token) setParticipantToken(res.token);
      setPwMsg({ ok: true, text: 'Kata sandi akun berhasil diperbarui dan sesi perangkat lain dicabut.' });
      setCurrentPassword('');
      setNextPassword('');
      setConfirmNextPassword('');
    } catch (err) {
      setPwMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal mengganti kata sandi.' });
    }
  };

  const handleUploadDoc = async (reqId: number, file: File | null) => {
    if (!file) return;
    setUploadingReqId(reqId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await apiFetch(`/api/participant/documents/${reqId}`, {
        method: 'POST',
        authScope: 'participant',
        body: fd,
      });
      pushToast('success', 'Dokumen berhasil diunggah.');
      await loadPortal();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengunggah dokumen.');
    } finally {
      setUploadingReqId(null);
    }
  };

  const handleSubmitDocs = async () => {
    try {
      await apiFetch('/api/participant/submit-documents', { method: 'POST', authScope: 'participant' });
      pushToast('success', 'Seluruh berkas dikirim ke antrean verifikasi panitia.');
      await loadPortal();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Gagal mengirim berkas.');
    }
  };

  const handleSubmitVideo = async (e: FormEvent) => {
    e.preventDefault();
    setVideoSubmitting(true);
    setVideoMsg(null);
    try {
      const fd = new FormData();
      fd.append('externalVideoUrl', videoUrl);
      fd.append('instagramPostUrl', igUrl);
      fd.append('collabAccountClaimed', String(collabClaimed));
      if (videoFile) fd.append('videoFile', videoFile);
      if (proofFile) fd.append('collabProof', proofFile);

      await apiFetch('/api/participant/video-submission', {
        method: 'POST',
        authScope: 'participant',
        body: fd,
      });
      setVideoMsg('Pengumpulan Video Profil & tautan Instagram berhasil dikirim untuk pemeriksaan panitia.');
      pushToast('success', 'Video Profil terkirim.');
      await loadPortal();
    } catch (err) {
      setVideoMsg(err instanceof Error ? err.message : 'Gagal mengirim video profil.');
    } finally {
      setVideoSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-16 space-y-4">
        <div className="h-32 bg-[#E4E6EC] rounded-2xl animate-pulse" />
        <div className="h-64 bg-[#E4E6EC] rounded-2xl animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return <AuthPages mode="login" onNavigate={onNavigate} onAuthSuccess={loadPortal} />;
  }

  const user = data.user;
  const p = data.participant;
  const unreadCount = data.unreadNotificationsCount || 0;
  const supportUnreadCount = data.supportUnreadCount || 0;
  const displayName = p?.fullName || user?.fullName || 'Peserta DPBI';

  // Account-only mode (registered account via /daftar-akun, has not yet submitted main registration form)
  if (!p) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 pb-24">
        <div className="bg-[#1A1A24] text-white rounded-2xl p-6 sm:p-8 border-b-4 border-[#D4A017] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#F5D98F]">ADMISSION DPBI · Akun Aktif</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">Halo, {displayName}!</h1>
            <p className="text-xs sm:text-sm text-white/80 mt-1">
              Email akun: <span className="font-semibold text-white">{user?.email}</span> · Anda belum mengirim formulir pendaftaran utama.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/daftar')}
              className="px-5 py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#E5B32B] rounded-xl cursor-pointer"
            >
              Isi Formulir Pendaftaran
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2.5 text-xs font-semibold text-white border border-white/25 rounded-xl hover:bg-white/10 cursor-pointer"
            >
              Keluar
            </button>
          </div>
        </div>

        {/* 6-Phase Visual Timeline (Phase 1 Draft) */}
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[#1A1A24]">Progres Perjalanan Pendaftaran</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {(data.sixPhaseTimeline || []).map((ph: any, i: number) => (
              <div
                key={ph.key}
                className={`p-3.5 rounded-xl border text-xs ${
                  ph.status === 'selesai'
                    ? 'bg-emerald-50 border-emerald-200'
                    : ph.status === 'berlangsung'
                      ? 'bg-[#FDF5E6] border-[#D4A017]'
                      : 'bg-white border-[#E4E6EC] opacity-75'
                }`}
              >
                <p className="font-mono-num text-[11px] font-bold text-[#B8860B]">0{i + 1}</p>
                <p className="font-bold text-[#1A1A24] mt-0.5">{ph.label}</p>
                <p className="text-[11px] text-[#4A4A5E] mt-1 leading-snug">{ph.description}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Live Chat Help Center still available for logged-in accounts */}
        <div className="space-y-3">
          <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pusat Bantuan (Live Chat Panitia)</h2>
          <SupportChatPanel />
        </div>
      </div>
    );
  }

  const cbtStage = (data.stages || []).find((s: any) => s.stageKey === 'cbt');
  const videoStage = (data.stages || []).find((s: any) => s.stageKey === 'video_profil');
  const isApprovedActive = p.adminStatus === 'lolos' && p.accountActive;
  const profileLocked = p.isLocked && p.adminStatus !== 'perlu_perbaikan';

  const statusText =
    p.adminStatus === 'lolos'
      ? 'Lolos Administrasi'
      : p.adminStatus === 'menunggu_verifikasi'
        ? 'Menunggu Verifikasi'
        : p.adminStatus === 'perlu_perbaikan'
          ? 'Perlu Perbaikan'
          : p.adminStatus === 'tidak_lolos'
            ? 'Tidak Lolos'
            : 'Draf / Pelengkapan Berkas';

  const menuItems: Array<{ id: PortalTab; label: string; icon: any; badge?: number }> = [
    { id: 'dashboard', label: 'Dashboard & Kartu', icon: LayoutDashboard },
    { id: 'profil', label: 'Profil & Koreksi Data', icon: User },
    { id: 'formulir', label: 'Formulir Pendaftaran', icon: FileText },
    { id: 'berkas', label: 'Kelengkapan Berkas', icon: Upload },
    { id: 'seleksi', label: 'Tahap CBT & Video', icon: Award },
    { id: 'jadwal', label: 'Jadwal Seleksi', icon: Calendar },
    { id: 'informasi', label: 'Informasi & Panduan', icon: Megaphone },
    { id: 'pengumuman', label: 'Pengumuman', icon: CheckCircle2 },
    { id: 'notifikasi', label: 'Notifikasi', icon: Bell, badge: unreadCount },
    { id: 'whatsapp', label: 'Grup WhatsApp', icon: MessageCircle },
    { id: 'riwayat', label: 'Riwayat Aktivitas', icon: History },
    { id: 'akun', label: 'Keamanan & Sandi', icon: KeyRound },
    { id: 'bantuan', label: 'Live Chat Bantuan', icon: HelpCircle, badge: supportUnreadCount },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 pb-24">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar Menu */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-[#1A1A24] text-white rounded-2xl p-5 border-b-4 border-[#D4A017]">
            <div className="flex items-center justify-between gap-2 mb-3 pb-3 border-b border-white/10">
              <div className="flex items-center gap-2">
                <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-8 h-8 object-contain" />
                <span className="text-[11px] font-semibold uppercase tracking-widest text-[#F5D98F]">Portal Peserta</span>
              </div>
              <div className="relative">
                <button
                  type="button"
                  aria-label="Buka notifikasi"
                  onClick={() => setBellOpen((o) => !o)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer relative"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#D4A017] text-[#1A1A24] text-[10px] font-mono-num font-bold flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>
                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-72 bg-white text-[#1A1A24] rounded-xl shadow-xl border border-[#E4E6EC] p-3 z-50 space-y-2">
                    <div className="flex items-center justify-between border-b border-[#E4E6EC] pb-2">
                      <span className="text-xs font-bold">Notifikasi Terbaru</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch('/api/participant/notifications/read-all', {
                            method: 'POST',
                            authScope: 'participant',
                          });
                          setBellOpen(false);
                          loadPortal();
                        }}
                        className="text-[11px] font-semibold text-[#B8860B] hover:underline cursor-pointer"
                      >
                        Tandai semua dibaca
                      </button>
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-[#E4E6EC]">
                      {(data.notifications || []).slice(0, 5).map((n: any) => (
                        <div key={n.id} className="py-2 text-xs">
                          <p className={n.is_read ? 'text-[#6B6B7F]' : 'font-bold text-[#1A1A24]'}>{n.title}</p>
                          <p className="text-[11px] text-[#4A4A5E] line-clamp-2">{n.message}</p>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setBellOpen(false);
                        setTab('notifikasi');
                      }}
                      className="w-full py-1.5 text-center text-xs font-bold text-[#6E4F2A] bg-[#FDF5E6] rounded-lg cursor-pointer"
                    >
                      Lihat Semua &amp; Preferensi
                    </button>
                  </div>
                )}
              </div>
            </div>

            <p className="text-[11px] uppercase tracking-widest text-[#D8DAE3]">Nomor Registrasi</p>
            <p className="font-mono-num text-base font-bold text-[#F5D98F] mt-0.5">{p.registrationNumber}</p>
            <p className="text-xs text-[#D8DAE3] mt-1 truncate">{p.fullName}</p>
            <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between text-xs">
              <span className="text-[#D8DAE3]">Status: {p.accountActive ? 'Aktif' : 'Verifikasi'}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1 text-[#F5D98F] hover:underline cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          </div>

          <nav
            aria-label="Menu Portal Peserta"
            className="glass-card rounded-2xl p-2 flex lg:flex-col gap-1 overflow-x-auto"
          >
            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-[#1A1A24] text-white' : 'text-[#4A4A5E] hover:bg-[#FDFBF7]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F5D98F]' : ''}`} />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <span className="font-mono-num text-[11px] px-1.5 py-0.5 rounded bg-[#D4A017] text-[#1A1A24] font-bold">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content */}
        <div className="lg:col-span-9 space-y-6">
          {tab === 'dashboard' && (
            <div className="space-y-6">
              <div className="glass-card rounded-2xl p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">{data.program.name}</p>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-1">
                      Halo, {p.fullName}!
                    </h1>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#4A4A5E]">
                      <span className="font-mono-num font-bold text-[#1A1A24]">{p.registrationNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Kode Hasil: <strong className="font-mono-num text-[#B8860B]">{p.verificationCode}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{statusText}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={downloadingCard}
                    onClick={handleDownloadCard}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] border border-[#D4A017]/50 rounded-xl shrink-0 cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#D4A017]" />
                    <span>{downloadingCard ? 'Menyiapkan PDF...' : 'Unduh Kartu Peserta (PDF)'}</span>
                  </button>
                </div>

                {p.adminStatus === 'perlu_perbaikan' && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
                    <p className="font-bold">Berkas Anda Memerlukan Perbaikan</p>
                    <p>{p.adminNote || 'Silakan periksa dokumen yang ditandai panitia.'}</p>
                    {p.revisionDeadline && <p className="font-mono-num">Tenggat perbaikan: {p.revisionDeadline}</p>}
                    <button
                      type="button"
                      onClick={() => onNavigate('/daftar/berkas')}
                      className="mt-2 inline-block px-3.5 py-1.5 font-bold text-[#1A1A24] bg-[#D4A017] rounded-lg cursor-pointer"
                    >
                      Perbaiki Berkas Sekarang
                    </button>
                  </div>
                )}

                {p.adminStatus === 'draft' && (
                  <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-[#4A4A5E]">
                      Formulir biodata Anda telah tercatat. Lengkapi 6 berkas persyaratan agar dapat diproses oleh Tim Verifikator.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigate('/daftar/berkas')}
                      className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Lengkapi Berkas Pendaftaranmu
                    </button>
                  </div>
                )}
              </div>

              {/* KARTU PESERTA DIGITAL PREVIEW */}
              <div className="bg-gradient-to-br from-[#14141E] via-[#1A1A24] to-[#2B2418] text-white rounded-2xl p-6 border-2 border-[#D4A017]/60 shadow-lg space-y-4">
                <div className="flex items-center justify-between border-b border-white/15 pb-3">
                  <div className="flex items-center gap-2.5">
                    <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-9 h-9 object-contain bg-white rounded-full p-0.5" />
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5D98F]">Kartu Peserta Digital</p>
                      <p className="text-xs text-white/80">{data.program.batchName}</p>
                    </div>
                  </div>
                  <IdCard className="w-6 h-6 text-[#D4A017]" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
                  <div>
                    <p className="text-white/60">Nama Peserta</p>
                    <p className="text-sm font-bold text-white mt-0.5">{p.fullName}</p>
                  </div>
                  <div>
                    <p className="text-white/60">Nomor Registrasi</p>
                    <p className="font-mono-num text-sm font-bold text-[#F5D98F] mt-0.5">{p.registrationNumber}</p>
                  </div>
                  <div>
                    <p className="text-white/60">Asal Daerah &amp; Sekolah</p>
                    <p className="text-sm font-semibold text-white mt-0.5">{p.province}</p>
                    <p className="text-[11px] text-white/75">{p.schoolOrInstitution}</p>
                  </div>
                  <div>
                    <p className="text-white/60">Status Verifikasi</p>
                    <p className="text-sm font-bold text-emerald-300 mt-0.5">{statusText}</p>
                  </div>
                </div>
                <p className="text-[11px] text-white/60">
                  Demi privasi, Kartu Peserta hanya memuat identitas keikutsertaan resmi tanpa menampilkan NIK, tanggal lahir, atau alamat rumah.
                </p>
              </div>

              {/* 6-PHASE REGISTRATION TIMELINE */}
              <div className="glass-card rounded-2xl p-6 space-y-4">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Lini Masa 6 Fase Pendaftaran</h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {(data.sixPhaseTimeline || []).map((node: any, idx: number) => (
                    <div
                      key={node.key}
                      className={`border rounded-xl p-3.5 text-xs ${
                        node.status === 'selesai'
                          ? 'border-emerald-300 bg-emerald-50/70'
                          : node.status === 'revisi'
                            ? 'border-amber-300 bg-amber-50'
                            : node.status === 'berlangsung'
                              ? 'border-[#D4A017] bg-[#FDF5E6]'
                              : 'border-[#E4E6EC] bg-white opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-bold text-[#B8860B]">0{idx + 1}</span>
                        <span className="text-[10px] font-bold uppercase text-[#4A4A5E]">{node.status}</span>
                      </div>
                      <p className="font-bold text-[#1A1A24] mt-1">{node.label}</p>
                      <p className="text-[11px] text-[#4A4A5E] mt-1 leading-snug">{node.description}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* 4-Node Selection Stages */}
              <div className="glass-card rounded-2xl p-6">
                <h2 className="font-display text-xl font-bold text-[#1A1A24] mb-4">Progres Tahapan Seleksi</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {(data.progressTracker || []).map((node: any, idx: number) => (
                    <div
                      key={node.key}
                      className={`border rounded-xl p-4 ${
                        node.unlocked ? 'border-[#D4A017]/50 bg-[#FDF5E6]/50' : 'border-[#E4E6EC] bg-white opacity-80'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-[#6B6B7F]">
                        <span className="font-mono-num font-bold text-[#B8860B]">0{idx + 1}</span>
                        {!node.unlocked && <Lock className="w-3.5 h-3.5 text-[#6B6B7F]" />}
                      </div>
                      <p className="text-sm font-bold text-[#1A1A24] mt-1.5">{node.label}</p>
                      <p className="text-xs text-[#4A4A5E] mt-1">{node.statusLabel}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="glass-card rounded-2xl p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#1A1A24]">Grup WhatsApp Resmi</h3>
                    <p className="text-xs text-[#4A4A5E] mt-1">
                      {isApprovedActive ? 'Tautan grup resmi batch Anda telah terbuka.' : 'Terbuka otomatis setelah lolos administrasi.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('whatsapp')}
                    className="mt-4 self-start px-4 py-2 text-xs font-bold text-white bg-[#1A1A24] rounded-xl cursor-pointer"
                  >
                    {isApprovedActive ? 'Buka Grup WhatsApp' : 'Lihat Ketentuan'}
                  </button>
                </div>

                <div className="glass-card rounded-2xl p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#1A1A24]">Live Chat Pusat Bantuan</h3>
                    <p className="text-xs text-[#4A4A5E] mt-1">
                      Konsultasikan kendala berkas atau seleksi langsung bersama panitia.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('bantuan')}
                    className="mt-4 self-start px-4 py-2 text-xs font-bold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl cursor-pointer"
                  >
                    Buka Live Chat ({supportUnreadCount} baru)
                  </button>
                </div>

                <div className="glass-card rounded-2xl p-5 flex flex-col justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#1A1A24]">Pengumuman Kelulusan</h3>
                    <p className="text-xs text-[#4A4A5E] mt-1">
                      {data.publishedResult
                        ? 'Hasil kelulusan telah resmi dipublikasikan.'
                        : `Dijadwalkan terbit ${data.program.announcementDateAt?.slice(0, 10)}.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/hasil-seleksi')}
                    className="mt-4 self-start px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                  >
                    Cek Hasil Seleksi
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'profil' && (
            <div className="space-y-6">
              <form onSubmit={handleSaveProfile} className="glass-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[#E4E6EC] pb-3">
                  <h2 className="font-display text-xl font-bold text-[#1A1A24]">Profil Peserta</h2>
                  {profileLocked && <span className="text-xs font-semibold text-[#6B6B7F]">Data Terkunci untuk Verifikasi</span>}
                </div>
                {profileMsg && <p className="text-xs font-semibold text-[#1A1A24] bg-[#FDF5E6] p-3 rounded-xl">{profileMsg}</p>}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Nama Lengkap</label>
                    <input
                      type="text"
                      disabled={profileLocked}
                      value={profileForm.fullName}
                      onChange={(e) => setProfileForm((f) => ({ ...f, fullName: e.target.value }))}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Nomor WhatsApp</label>
                    <input
                      type="text"
                      disabled={profileLocked}
                      value={profileForm.whatsapp}
                      onChange={(e) => setProfileForm((f) => ({ ...f, whatsapp: e.target.value }))}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kabupaten / Kota</label>
                    <input
                      type="text"
                      disabled={profileLocked}
                      value={profileForm.city}
                      onChange={(e) => setProfileForm((f) => ({ ...f, city: e.target.value }))}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Sekolah / Institusi</label>
                    <input
                      type="text"
                      disabled={profileLocked}
                      value={profileForm.schoolOrInstitution}
                      onChange={(e) => setProfileForm((f) => ({ ...f, schoolOrInstitution: e.target.value }))}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Alamat Domisili</label>
                  <textarea
                    rows={2}
                    disabled={profileLocked}
                    value={profileForm.address}
                    onChange={(e) => setProfileForm((f) => ({ ...f, address: e.target.value }))}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
                {!profileLocked && (
                  <button type="submit" className="px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer">
                    Simpan Perubahan Profil
                  </button>
                )}
              </form>

              {/* CHANGE REQUEST FORM FOR LOCKED SUBMISSIONS */}
              <div className="glass-card rounded-2xl p-6 space-y-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#1A1A24]">Permohonan Koreksi Data (Change Request)</h3>
                  <p className="text-xs text-[#4A4A5E] mt-0.5">
                    Jika terdapat kekeliruan penulisan nama, NISN, asal sekolah, atau domisili setelah formulir dikunci, ajukan permohonan koreksi kepada admin.
                  </p>
                </div>
                <form onSubmit={handleSubmitChangeRequest} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kolom Data</label>
                    <select
                      value={crField}
                      onChange={(e) => setCrField(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                    >
                      <option value="fullName">Nama Lengkap</option>
                      <option value="nisn">NISN</option>
                      <option value="schoolOrInstitution">Sekolah / Perguruan Tinggi</option>
                      <option value="province">Provinsi</option>
                      <option value="city">Kabupaten / Kota</option>
                      <option value="whatsapp">Nomor WhatsApp</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Nilai Perbaikan *</label>
                    <input
                      type="text"
                      required
                      value={crValue}
                      onChange={(e) => setCrValue(e.target.value)}
                      placeholder="Tuliskan data yang benar"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Alasan *</label>
                    <input
                      type="text"
                      required
                      value={crReason}
                      onChange={(e) => setCrReason(e.target.value)}
                      placeholder="Cth: Salah ketik huruf"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <button
                      type="submit"
                      disabled={crSubmitting}
                      className="px-4 py-2 text-xs font-bold text-white bg-[#1A1A24] rounded-xl cursor-pointer"
                    >
                      {crSubmitting ? 'Mengirim...' : 'Ajukan Permohonan Koreksi'}
                    </button>
                  </div>
                </form>

                {(data.changeRequests || []).length > 0 && (
                  <div className="pt-3 border-t border-[#E4E6EC] space-y-2 text-xs">
                    <p className="font-bold text-[#1A1A24]">Riwayat Permohonan Koreksi</p>
                    {data.changeRequests.map((cr: any) => (
                      <div key={cr.id} className="p-3 rounded-xl bg-white border border-[#E4E6EC] flex flex-wrap justify-between gap-2">
                        <div>
                          <span className="font-bold">{cr.fieldKey}</span>: {cr.currentValue || '-'} →{' '}
                          <strong className="text-[#6E4F2A]">{cr.requestedValue}</strong>
                          <p className="text-[#6B6B7F] mt-0.5">Alasan: {cr.reason}</p>
                        </div>
                        <span className="font-bold uppercase text-[#B8860B]">{cr.status}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'formulir' && (
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Ringkasan Formulir Pendaftaran</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs">
                <div><span className="text-[#6B6B7F]">NISN:</span> <strong className="font-mono-num">{p.nisn || '-'}</strong></div>
                <div><span className="text-[#6B6B7F]">Kesiapan Jadwal:</span> <strong>{p.availabilityStatus || '-'}</strong></div>
                <div className="sm:col-span-2">
                  <span className="text-[#6B6B7F]">Program Budaya Pilihan:</span>{' '}
                  <strong>{(p.featuredPrograms || []).join(', ') || '-'}</strong>
                </div>
              </div>
              <div className="divide-y divide-[#E4E6EC] text-sm">
                {Object.entries(data.answers || {}).map(([k, v]) => (
                  <div key={k} className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                    <span className="text-xs font-semibold text-[#6B6B7F] uppercase">{k}</span>
                    <span className="text-sm text-[#1A1A24]">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'berkas' && (
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1A1A24]">Kelengkapan Berkas Persyaratan</h2>
                  <p className="text-xs text-[#4A4A5E] mt-0.5">Status administrasi: <strong>{statusText}</strong></p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('/daftar/berkas')}
                    className="px-4 py-2 text-xs font-bold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl cursor-pointer"
                  >
                    Buka Halaman Checklist Penuh
                  </button>
                  {(!p.isLocked || p.adminStatus === 'perlu_perbaikan') && (
                    <button
                      type="button"
                      onClick={handleSubmitDocs}
                      className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                    >
                      Kirim Berkas untuk Verifikasi
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-[#E4E6EC]">
                {(data.docRequirements || []).map((req: any) => {
                  const up = (data.uploadedDocs || []).find((d: any) => d.requirement_id === req.id);
                  const canUpload =
                    !p.isLocked ||
                    (p.adminStatus === 'perlu_perbaikan' &&
                      (!up || up.verification_status === 'needs_revision' || up.verification_status === 'rejected'));
                  const isBusy = uploadingReqId === req.id;

                  return (
                    <div key={req.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
                      <div>
                        <p className="font-semibold text-[#1A1A24]">
                          {req.name}{' '}
                          <span className="text-xs font-bold text-red-700">{req.isRequired ? '* Wajib' : '(Opsional)'}</span>
                        </p>
                        <p className="text-xs text-[#6B6B7F]">
                          {up
                            ? `${up.original_filename} · ${
                                up.verification_status === 'approved'
                                  ? 'Disetujui'
                                  : up.verification_status === 'needs_revision'
                                    ? 'Perlu Perbaikan'
                                    : up.verification_status === 'rejected'
                                      ? 'Ditolak'
                                      : 'Terunggah'
                              }`
                            : 'Belum diunggah'}
                        </p>
                        {up?.revision_note && (
                          <p className="text-xs text-amber-800 mt-0.5">Catatan revisi: {up.revision_note}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {up && (
                          <button
                            type="button"
                            onClick={() =>
                              downloadWithAuth(`/api/participant/documents/${up.id}/view`, up.original_filename, 'participant')
                            }
                            className="px-3 py-1.5 text-xs font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-xl cursor-pointer"
                          >
                            Pratinjau
                          </button>
                        )}
                        {canUpload && (
                          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer">
                            <FileCheck2 className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Mengunggah...' : up ? 'Ganti' : 'Unggah'}</span>
                            <input
                              type="file"
                              className="sr-only"
                              accept={(req.allowedFormats || ['pdf', 'jpg', 'png']).map((f: string) => `.${f}`).join(',')}
                              onChange={(e) => handleUploadDoc(req.id, e.target.files?.[0] || null)}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'seleksi' && (
            <div className="space-y-6">
              <div className="glass-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">
                      Tahap 2 · Bobot {cbtStage?.weightPercent ?? 50}%
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#1A1A24]">{cbtStage?.title || 'Seleksi CBT Eksternal'}</h2>
                  </div>
                  {!isApprovedActive && <Lock className="w-5 h-5 text-[#6B6B7F]" />}
                </div>
                {!isApprovedActive ? (
                  <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-xs text-[#4A4A5E] flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#B8860B] shrink-0" />
                    <span>Tahap CBT Eksternal terbuka setelah berkas administrasi Anda dinyatakan Lolos &amp; Akun Aktif.</span>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-[#4A4A5E] leading-relaxed">{cbtStage?.description}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs">
                      <div>
                        <p className="text-[#6B6B7F]">Jadwal</p>
                        <p className="font-mono-num font-semibold text-[#1A1A24] mt-0.5">
                          {cbtStage?.scheduleStart?.slice(0, 10)} s.d. {cbtStage?.scheduleEnd?.slice(0, 10)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#6B6B7F]">Status</p>
                        <p className="font-semibold text-[#1A1A24] mt-0.5">{data.cbt?.participationStatus || 'Menunggu'}</p>
                      </div>
                      <div>
                        <p className="text-[#6B6B7F]">Nilai CBT</p>
                        <p className="font-mono-num font-bold text-[#1A1A24] mt-0.5">
                          {data.cbt?.score !== null && data.cbt?.score !== undefined ? `${data.cbt.score} / 100` : 'Menunggu rekap'}
                        </p>
                      </div>
                    </div>
                    {cbtStage?.externalUrl && (
                      <a
                        href={cbtStage.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-3 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors"
                      >
                        <span>MASUK KE HALAMAN CBT</span>
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              <div className="glass-card rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">
                      Tahap 3 · Bobot {videoStage?.weightPercent ?? 50}%
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#1A1A24]">
                      {videoStage?.title || 'Seleksi Video Profil & Publikasi Instagram'}
                    </h2>
                  </div>
                  <Video className="w-5 h-5 text-[#1A1A24]" />
                </div>

                {!isApprovedActive ? (
                  <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-xs text-[#4A4A5E]">
                    Tahap Video Profil terbuka setelah Lolos Seleksi Administrasi.
                  </div>
                ) : (
                  <form onSubmit={handleSubmitVideo} className="space-y-4">
                    {videoMsg && (
                      <div className="p-3 bg-[#FDF5E6] border border-[#D4A017]/35 rounded-xl text-xs text-[#1A1A24] font-medium">
                        {videoMsg}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Unggah Video (MP4/MOV)</label>
                        <input
                          type="file"
                          accept=".mp4,.mov,.webm"
                          onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                          className="w-full text-xs bg-white border border-[#E4E6EC] rounded-xl p-2"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Atau Tautan Video</label>
                        <input
                          type="url"
                          value={videoUrl}
                          onChange={(e) => setVideoUrl(e.target.value)}
                          placeholder="https://..."
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Tautan Postingan Instagram *</label>
                        <input
                          type="url"
                          required
                          value={igUrl}
                          onChange={(e) => setIgUrl(e.target.value)}
                          placeholder="https://www.instagram.com/reel/..."
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Bukti Collab Instagram</label>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.pdf"
                          onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                          className="w-full text-xs bg-white border border-[#E4E6EC] rounded-xl p-2"
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[#1A1A24] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={collabClaimed}
                        onChange={(e) => setCollabClaimed(e.target.checked)}
                        className="accent-[#1A1A24]"
                      />
                      <span>Saya telah mengundang Collab @dutapelajarberbudaya dengan akun publik.</span>
                    </label>
                    <button
                      type="submit"
                      disabled={videoSubmitting}
                      className="px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                    >
                      {videoSubmitting ? 'Mengirim...' : 'Kirim Video Profil'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}

          {tab === 'jadwal' && (
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Jadwal Seleksi Resmi</h2>
              <div className="divide-y divide-[#E4E6EC]">
                {(data.program.schedulesSummary || []).map((s: any, i: number) => (
                  <div key={i} className="py-3.5 flex items-center justify-between text-sm">
                    <span className="font-semibold text-[#1A1A24]">{s.label}</span>
                    <span className="font-mono-num text-xs text-[#4A4A5E]">{s.dateRange}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(tab === 'informasi' || tab === 'pengumuman') && (
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">
                {tab === 'informasi' ? 'Pusat Informasi & Panduan Resmi' : 'Pengumuman Peserta'}
              </h2>
              <div className="space-y-4">
                {(data.announcements || []).map((ann: any) => (
                  <article key={ann.id} className="border border-[#E4E6EC] rounded-xl p-4 bg-white">
                    <p className="text-xs text-[#B8860B] font-semibold">
                      {ann.category} · <span className="font-mono-num">{ann.published_at?.slice(0, 10)}</span>
                    </p>
                    <h3 className="text-sm font-bold text-[#1A1A24] mt-1">{ann.title}</h3>
                    <p className="text-xs sm:text-sm text-[#4A4A5E] mt-2 leading-relaxed">{ann.content}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {tab === 'notifikasi' && (
            <div className="space-y-4">
              <div className="glass-card rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-[#1A1A24]">Notifikasi Portal</h2>
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/participant/notifications/read-all', { method: 'POST', authScope: 'participant' });
                      loadPortal();
                    }}
                    className="text-xs font-bold text-[#B8860B] hover:underline cursor-pointer"
                  >
                    Tandai Semua Dibaca
                  </button>
                </div>
                <div className="divide-y divide-[#E4E6EC]">
                  {(data.notifications || []).map((n: any) => (
                    <div key={n.id} className="py-3.5 flex items-start justify-between gap-4">
                      <div>
                        <p className={`text-sm font-semibold ${n.is_read ? 'text-[#6B6B7F]' : 'text-[#1A1A24]'}`}>{n.title}</p>
                        <p className="text-xs text-[#4A4A5E] mt-1">{n.message}</p>
                        <p className="text-[11px] font-mono-num text-[#6B6B7F] mt-1">{n.created_at}</p>
                      </div>
                      {!n.is_read && (
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/participant/notifications/${n.id}/read`, {
                              method: 'POST',
                              authScope: 'participant',
                            });
                            loadPortal();
                          }}
                          className="text-xs font-semibold text-[#B8860B] underline cursor-pointer shrink-0"
                        >
                          Dibaca
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Notification Preferences */}
              <div className="glass-card rounded-2xl p-6 space-y-3 text-xs">
                <h3 className="font-display text-base font-bold text-[#1A1A24]">Preferensi Saluran Notifikasi</h3>
                {(['email', 'inApp', 'announcements'] as const).map((prefKey) => {
                  const labels: Record<string, string> = {
                    email: 'Pemberitahuan Email Status Verifikasi & Revisi',
                    inApp: 'Notifikasi Lonceng di Portal Peserta',
                    announcements: 'Warta & Pengumuman Tahap Seleksi',
                  };
                  const checked = data.notificationPrefs?.[prefKey] !== false;
                  return (
                    <label key={prefKey} className="flex items-center justify-between p-3 bg-white border border-[#E4E6EC] rounded-xl cursor-pointer">
                      <span className="font-semibold text-[#1A1A24]">{labels[prefKey]}</span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={async (e) => {
                          const next = { ...data.notificationPrefs, [prefKey]: e.target.checked };
                          await apiFetch('/api/participant/notifications/preferences', {
                            method: 'PUT',
                            authScope: 'participant',
                            body: JSON.stringify(next),
                          });
                          pushToast('success', 'Preferensi notifikasi disimpan.');
                          loadPortal();
                        }}
                        className="accent-[#1A1A24]"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'whatsapp' && (
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Grup WhatsApp Resmi Peserta</h2>
              {!isApprovedActive ? (
                <div className="p-5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-sm text-[#4A4A5E] space-y-2">
                  <p className="font-semibold text-[#1A1A24]">Akses Belum Terbuka</p>
                  <p className="text-xs leading-relaxed">
                    Tautan grup WhatsApp resmi hanya dapat diakses setelah berkas administrasi Anda dinyatakan <strong>Lolos</strong> oleh panitia.
                  </p>
                </div>
              ) : (data.whatsappGroups || []).length === 0 ? (
                <p className="text-sm text-[#4A4A5E]">Belum ada tautan grup aktif yang ditetapkan oleh admin.</p>
              ) : (
                <div className="space-y-4">
                  {(data.whatsappGroups || []).map((g: any) => (
                    <div key={g.id} className="border border-[#E4E6EC] rounded-xl p-5 bg-white space-y-3">
                      <p className="text-xs font-semibold text-[#B8860B]">{g.batch_label}</p>
                      <h3 className="text-base font-bold text-[#1A1A24]">{g.title}</h3>
                      <p className="text-xs text-[#4A4A5E] leading-relaxed">{g.instructions}</p>
                      <a
                        href={g.invite_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>GABUNG GRUP WHATSAPP RESMI</span>
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'riwayat' && (
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Riwayat Aktivitas Pendaftaran</h2>
              <div className="divide-y divide-[#E4E6EC]">
                {(data.history || []).map((h: any, idx: number) => (
                  <div key={idx} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-[#1A1A24]">{h.action}</p>
                      <p className="text-[#6B6B7F]">
                        Oleh: {h.actor_name} ({h.actor_role})
                      </p>
                    </div>
                    <span className="font-mono-num text-[#6B6B7F]">{h.created_at}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'akun' && (
            <div className="glass-card rounded-2xl p-6 space-y-5">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pengaturan Akun &amp; Keamanan</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs">
                <div>
                  <p className="text-[#6B6B7F]">Email Terdaftar</p>
                  <p className="font-semibold text-[#1A1A24] mt-0.5">{p.email}</p>
                </div>
                <div>
                  <p className="text-[#6B6B7F]">Nomor Registrasi</p>
                  <p className="font-mono-num font-bold text-[#1A1A24] mt-0.5">{p.registrationNumber}</p>
                </div>
                <div>
                  <p className="text-[#6B6B7F]">Kode Verifikasi Hasil</p>
                  <p className="font-mono-num font-bold text-[#B8860B] mt-0.5">{p.verificationCode}</p>
                </div>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-4 max-w-md pt-2">
                <h3 className="text-sm font-bold text-[#1A1A24]">Ubah Kata Sandi Portal (Min. 12 Karakter)</h3>
                {pwMsg && (
                  <p
                    className={`text-xs p-3 rounded-xl border ${
                      pwMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {pwMsg.text}
                  </p>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kata Sandi Saat Ini *</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kata Sandi Baru (min. 12 karakter) *</label>
                  <input
                    type="password"
                    required
                    value={nextPassword}
                    onChange={(e) => setNextPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Konfirmasi Kata Sandi Baru *</label>
                  <input
                    type="password"
                    required
                    value={confirmNextPassword}
                    onChange={(e) => setConfirmNextPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                >
                  Simpan Kata Sandi Baru
                </button>
              </form>
            </div>
          )}

          {tab === 'bantuan' && (
            <div className="space-y-4">
              <div className="glass-card rounded-2xl p-6 space-y-2">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Live Chat Pusat Bantuan Peserta</h2>
                <p className="text-xs text-[#4A4A5E]">
                  Hubungi panitia secara langsung mengenai kendala berkas, CBT, atau perbaikan biodata dengan menyertakan topik bantuan.
                </p>
              </div>
              <SupportChatPanel />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
