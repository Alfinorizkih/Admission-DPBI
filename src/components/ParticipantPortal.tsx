import { useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  HelpCircle,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  MessageCircle,
  Send,
  ShieldAlert,
  Upload,
  User,
  Video,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, setParticipantToken } from '../api/client';
import type { AppRoute } from './Navbar';

type PortalTab =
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
}

export function ParticipantPortal({ onNavigate }: ParticipantPortalProps) {
  const [tab, setTab] = useState<PortalTab>('dashboard');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // Account recovery state
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recRegNo, setRecRegNo] = useState('');
  const [recVerCode, setRecVerCode] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recBirthDate, setRecBirthDate] = useState('');
  const [recNewPassword, setRecNewPassword] = useState('');
  const [recMsg, setRecMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [recSubmitting, setRecSubmitting] = useState(false);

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

  // Help/Aspirations ticket form
  const [aspCategory, setAspCategory] = useState('Pertanyaan Seleksi');
  const [aspSubject, setAspSubject] = useState('');
  const [aspMessage, setAspMessage] = useState('');
  const [aspFeedback, setAspFeedback] = useState<string | null>(null);

  const loadPortal = async () => {
    setLoading(true);
    try {
      const me = await apiFetch<any>('/api/participant/me', { authScope: 'participant' });
      setData(me);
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
      if (me.videoSubmission) {
        setVideoUrl(me.videoSubmission.externalVideoUrl || '');
        setIgUrl(me.videoSubmission.instagramPostUrl || '');
        setCollabClaimed(me.videoSubmission.collabAccountClaimed ?? true);
      }
      setAuthError(null);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortal();
  }, []);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string }>('/api/public/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setParticipantToken(res.token);
      await loadPortal();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal masuk ke portal.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setRecSubmitting(true);
    setRecMsg(null);
    try {
      const res = await apiFetch<{ ok: boolean; registrationNumber: string }>('/api/public/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          registrationNumber: recRegNo,
          verificationCode: recVerCode,
          email: recEmail,
          birthDate: recBirthDate,
          newPassword: recNewPassword,
        }),
      });
      setRecMsg({
        ok: true,
        text: `Kata sandi untuk ${res.registrationNumber} berhasil diperbarui. Silakan masuk dengan kata sandi baru Anda.`,
      });
      setIdentifier(res.registrationNumber);
      setRecoveryMode(false);
    } catch (err) {
      setRecMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Gagal memulihkan kata sandi.',
      });
    } finally {
      setRecSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/public/logout', { method: 'POST' }).catch(() => {});
    setParticipantToken(null);
    setData(null);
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
      await loadPortal();
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    if (nextPassword !== confirmNextPassword) {
      setPwMsg({ ok: false, text: 'Konfirmasi kata sandi baru tidak cocok.' });
      return;
    }
    try {
      await apiFetch('/api/participant/change-password', {
        method: 'POST',
        authScope: 'participant',
        body: JSON.stringify({ currentPassword, newPassword: nextPassword }),
      });
      setPwMsg({ ok: true, text: 'Kata sandi akun berhasil diperbarui.' });
      setCurrentPassword('');
      setNextPassword('');
      setConfirmNextPassword('');
    } catch (err) {
      setPwMsg({ ok: false, text: err instanceof Error ? err.message : 'Gagal mengganti kata sandi.' });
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
      await loadPortal();
    } catch (err) {
      setVideoMsg(err instanceof Error ? err.message : 'Gagal mengirim video profil.');
    } finally {
      setVideoSubmitting(false);
    }
  };

  const handleSubmitAspiration = async (e: FormEvent) => {
    e.preventDefault();
    setAspFeedback(null);
    try {
      await apiFetch('/api/participant/aspirations', {
        method: 'POST',
        authScope: 'participant',
        body: JSON.stringify({ category: aspCategory, subject: aspSubject, message: aspMessage }),
      });
      setAspSubject('');
      setAspMessage('');
      setAspFeedback('Pertanyaan / laporan bantuan berhasil dikirim ke sekretariat panitia.');
      await loadPortal();
    } catch (err) {
      setAspFeedback(err instanceof Error ? err.message : 'Gagal mengirim pesan bantuan.');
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
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm">
          <div className="flex items-center gap-3">
            <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-10 h-10 object-contain" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B8860B]">Portal Peserta DPBI</p>
              <h1 className="font-display text-2xl font-bold text-[#1A1A24] mt-0.5">
                {recoveryMode ? 'Pemulihan Kata Sandi' : 'Masuk Akun Pendaftaran'}
              </h1>
            </div>
          </div>

          {recMsg && (
            <div
              role="alert"
              className={`p-3 rounded-xl text-xs border ${
                recMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {recMsg.text}
            </div>
          )}

          {recoveryMode ? (
            <form onSubmit={handleResetPassword} className="space-y-3.5">
              <p className="text-xs text-[#4B4E5C] leading-relaxed">
                Verifikasi identitas pendaftaran Anda untuk mengatur kata sandi baru secara mandiri.
              </p>
              <div>
                <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Nomor Registrasi *</label>
                <input
                  type="text"
                  required
                  value={recRegNo}
                  onChange={(e) => setRecRegNo(e.target.value)}
                  placeholder="DPBI-2027-00001"
                  className="w-full px-3.5 py-2 text-sm font-mono-num border border-[#E4E6EC] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kode Verifikasi Hasil *</label>
                <input
                  type="text"
                  required
                  value={recVerCode}
                  onChange={(e) => setRecVerCode(e.target.value)}
                  placeholder="VER-XXXX"
                  className="w-full px-3.5 py-2 text-sm font-mono-num border border-[#E4E6EC] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Email Terdaftar *</label>
                <input
                  type="email"
                  required
                  value={recEmail}
                  onChange={(e) => setRecEmail(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Tanggal Lahir *</label>
                <input
                  type="date"
                  required
                  value={recBirthDate}
                  onChange={(e) => setRecBirthDate(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kata Sandi Baru (min. 8 karakter) *</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={recNewPassword}
                  onChange={(e) => setRecNewPassword(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                />
              </div>
              <button
                type="submit"
                disabled={recSubmitting}
                className="w-full py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
              >
                {recSubmitting ? 'Memverifikasi...' : 'Atur Ulang Kata Sandi'}
              </button>
              <button
                type="button"
                onClick={() => setRecoveryMode(false)}
                className="w-full py-2 text-xs font-semibold text-[#4B4E5C] hover:text-[#1A1A24] cursor-pointer"
              >
                Kembali ke Halaman Login
              </button>
            </form>
          ) : (
            <>
              <p className="text-xs text-[#4B4E5C] leading-relaxed">
                Gunakan Nomor Registrasi atau Email serta kata sandi yang Anda buat saat mengisi formulir pendaftaran.
              </p>

              {authError && (
                <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
                  {authError}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label htmlFor="loginIdentifier" className="block text-xs font-semibold text-[#1A1A24] mb-1">
                    Nomor Registrasi atau Email
                  </label>
                  <input
                    id="loginIdentifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="DPBI-2027-00001 atau nama@email.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="loginPassword" className="block text-xs font-semibold text-[#1A1A24]">
                      Kata Sandi
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setRecoveryMode(true);
                        setRecMsg(null);
                      }}
                      className="text-[11px] font-semibold text-[#B8860B] hover:underline cursor-pointer"
                    >
                      Lupa kata sandi?
                    </button>
                  </div>
                  <input
                    id="loginPassword"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loggingIn}
                  className="w-full py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                >
                  {loggingIn ? 'Memeriksa...' : 'Masuk Portal Peserta'}
                </button>
              </form>

              <div className="pt-4 border-t border-[#E4E6EC] text-xs text-[#4B4E5C] flex items-center justify-between">
                <span>Belum mendaftar?</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/daftar')}
                  className="font-bold text-[#1A1A24] underline decoration-[#D4A017] underline-offset-4 cursor-pointer"
                >
                  Isi Formulir Langsung
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const p = data.participant;
  const unreadCount = (data.notifications || []).filter((n: any) => !n.is_read).length;
  const cbtStage = (data.stages || []).find((s: any) => s.stageKey === 'cbt');
  const videoStage = (data.stages || []).find((s: any) => s.stageKey === 'video_profil');
  const isApprovedActive = p.adminStatus === 'lolos' && p.accountActive;
  const profileLocked = p.isLocked && p.adminStatus !== 'perlu_perbaikan';

  const menuItems: Array<{ id: PortalTab; label: string; icon: any; badge?: number }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'profil', label: 'Profil Saya', icon: User },
    { id: 'formulir', label: 'Formulir Pendaftaran', icon: FileText },
    { id: 'berkas', label: 'Berkas Persyaratan', icon: Upload },
    { id: 'seleksi', label: 'Status Seleksi', icon: Award },
    { id: 'jadwal', label: 'Jadwal Seleksi', icon: Calendar },
    { id: 'informasi', label: 'Informasi & Panduan', icon: Megaphone },
    { id: 'pengumuman', label: 'Pengumuman', icon: CheckCircle2 },
    { id: 'notifikasi', label: 'Notifikasi', icon: Bell, badge: unreadCount },
    { id: 'whatsapp', label: 'Grup WhatsApp', icon: MessageCircle },
    { id: 'riwayat', label: 'Riwayat Pendaftaran', icon: History },
    { id: 'akun', label: 'Pengaturan Akun', icon: KeyRound },
    { id: 'bantuan', label: 'Bantuan & Aspirasi', icon: HelpCircle },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar Menu */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-[#1A1A24] text-white rounded-2xl p-5 border-b-4 border-[#D4A017]">
            <div className="flex items-center gap-2.5 mb-3 pb-3 border-b border-white/10">
              <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-8 h-8 object-contain" />
              <span className="text-[11px] font-semibold uppercase tracking-widest text-[#F5D98F]">Portal Peserta DPBI</span>
            </div>
            <p className="text-[11px] uppercase tracking-widest text-[#D8DAE3]">Nomor Registrasi</p>
            <p className="font-mono-num text-base font-bold text-[#F5D98F] mt-0.5">{p.registrationNumber}</p>
            <p className="text-xs text-[#D8DAE3] mt-1 truncate">{p.fullName}</p>
            <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between text-xs">
              <span className="text-[#D8DAE3]">Akun: {p.accountActive ? 'Aktif' : 'Pra-Aktivasi'}</span>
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

          <nav aria-label="Menu Portal Peserta" className="bg-white border border-[#E4E6EC] rounded-2xl p-2 flex lg:flex-col gap-1 overflow-x-auto shadow-sm">
            {menuItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-[#1A1A24] text-white' : 'text-[#4B4E5C] hover:bg-[#FDFBF7]'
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
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">{data.program.name}</p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-1">
                  Selamat Datang, {p.fullName}
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#4B4E5C]">
                  <span className="font-mono-num font-semibold text-[#1A1A24]">{p.registrationNumber}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Kode Verifikasi Hasil: <strong className="font-mono-num text-[#B8860B]">{p.verificationCode}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{data.program.batchName}</span>
                </div>

                {p.adminStatus === 'perlu_perbaikan' && (
                  <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1">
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
                  <div className="mt-4 p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <p className="text-xs text-[#4B4E5C]">
                      Lengkapi seluruh dokumen wajib dan kirim pengajuan agar dapat diproses ke tahap verifikasi administrasi.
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

              {/* 4-Node Progress Tracker */}
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 shadow-sm">
                <h2 className="font-display text-xl font-bold text-[#1A1A24] mb-4">Progres Tahapan Seleksi</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {(data.progressTracker || []).map((node: any, idx: number) => (
                    <div
                      key={node.key}
                      className={`border rounded-xl p-4 ${
                        node.unlocked ? 'border-[#D4A017]/50 bg-[#FDF5E6]/50' : 'border-[#E4E6EC] bg-white opacity-80'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs text-[#636675]">
                        <span className="font-mono-num font-bold text-[#B8860B]">0{idx + 1}</span>
                        {!node.unlocked && <Lock className="w-3.5 h-3.5 text-[#636675]" />}
                      </div>
                      <p className="text-sm font-bold text-[#1A1A24] mt-1.5">{node.label}</p>
                      <p className="text-xs text-[#4B4E5C] mt-1">{node.statusLabel}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Quick Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-[#E4E6EC] rounded-2xl p-5 flex flex-col justify-between shadow-sm">
                  <div>
                    <h3 className="text-sm font-bold text-[#1A1A24]">Grup WhatsApp Resmi Peserta</h3>
                    <p className="text-xs text-[#4B4E5C] mt-1">
                      {isApprovedActive
                        ? 'Akses grup WhatsApp resmi batch Anda telah terbuka.'
                        : 'Terbuka otomatis setelah pengajuan administrasi disetujui panitia.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('whatsapp')}
                    className="mt-4 self-start px-4 py-2 text-xs font-bold text-white bg-[#1A1A24] rounded-xl cursor-pointer"
                  >
                    {isApprovedActive ? 'Buka Tautan Grup WhatsApp' : 'Lihat Ketentuan Grup'}
                  </button>
                </div>

                <div className="bg-white border border-[#E4E6EC] rounded-2xl p-5 flex flex-col justify-between shadow-sm">
                  <div>
                    <h3 className="text-sm font-bold text-[#1A1A24]">Pengumuman Kelulusan</h3>
                    <p className="text-xs text-[#4B4E5C] mt-1">
                      {data.publishedResult
                        ? 'Hasil kelulusan telah resmi dipublikasikan.'
                        : `Dijadwalkan terbit pada ${data.program.announcementDateAt?.slice(0, 10)}.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/hasil-seleksi')}
                    className="mt-4 self-start px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                  >
                    Buka Halaman Hasil Seleksi
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'profil' && (
            <form onSubmit={handleSaveProfile} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#E4E6EC] pb-3">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Profil Saya</h2>
                {profileLocked && <span className="text-xs font-semibold text-[#636675]">Data Terkunci untuk Verifikasi</span>}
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
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Nomor WhatsApp</label>
                  <input
                    type="text"
                    disabled={profileLocked}
                    value={profileForm.whatsapp}
                    onChange={(e) => setProfileForm((f) => ({ ...f, whatsapp: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kabupaten / Kota</label>
                  <input
                    type="text"
                    disabled={profileLocked}
                    value={profileForm.city}
                    onChange={(e) => setProfileForm((f) => ({ ...f, city: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kecamatan</label>
                  <input
                    type="text"
                    disabled={profileLocked}
                    value={profileForm.district}
                    onChange={(e) => setProfileForm((f) => ({ ...f, district: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Sekolah / Institusi</label>
                  <input
                    type="text"
                    disabled={profileLocked}
                    value={profileForm.schoolOrInstitution}
                    onChange={(e) => setProfileForm((f) => ({ ...f, schoolOrInstitution: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kelas/Smt</label>
                    <input
                      type="text"
                      disabled={profileLocked}
                      value={profileForm.schoolGrade}
                      onChange={(e) => setProfileForm((f) => ({ ...f, schoolGrade: e.target.value }))}
                      className="w-full px-2.5 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Jurusan</label>
                    <input
                      type="text"
                      disabled={profileLocked}
                      value={profileForm.schoolMajor}
                      onChange={(e) => setProfileForm((f) => ({ ...f, schoolMajor: e.target.value }))}
                      className="w-full px-2.5 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Thn Masuk</label>
                    <input
                      type="text"
                      disabled={profileLocked}
                      value={profileForm.educationYear}
                      onChange={(e) => setProfileForm((f) => ({ ...f, educationYear: e.target.value }))}
                      className="w-full px-2.5 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Alamat Domisili</label>
                <textarea
                  rows={2}
                  disabled={profileLocked}
                  value={profileForm.address}
                  onChange={(e) => setProfileForm((f) => ({ ...f, address: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Pengalaman Organisasi</label>
                  <textarea
                    rows={2}
                    disabled={profileLocked}
                    value={profileForm.orgExperience}
                    onChange={(e) => setProfileForm((f) => ({ ...f, orgExperience: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Minat, Bakat &amp; Prestasi</label>
                  <textarea
                    rows={2}
                    disabled={profileLocked}
                    value={profileForm.talents}
                    onChange={(e) => setProfileForm((f) => ({ ...f, talents: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl disabled:bg-[#FDFBF7]"
                  />
                </div>
              </div>
              {!profileLocked && (
                <button type="submit" className="px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer">
                  Simpan Perubahan Profil
                </button>
              )}
            </form>
          )}

          {tab === 'formulir' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Ringkasan Formulir Pendaftaran</h2>
              <div className="divide-y divide-[#E4E6EC] text-sm">
                {Object.entries(data.answers || {}).map(([k, v]) => (
                  <div key={k} className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                    <span className="text-xs font-semibold text-[#636675] uppercase">{k}</span>
                    <span className="text-sm text-[#1A1A24]">{String(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'berkas' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1A1A24]">Berkas Persyaratan</h2>
                  <p className="text-xs text-[#4B4E5C] mt-0.5">
                    Status administrasi:{' '}
                    {p.adminStatus === 'lolos'
                      ? 'Lolos Administrasi'
                      : p.adminStatus === 'menunggu_verifikasi'
                        ? 'Menunggu Verifikasi'
                        : p.adminStatus === 'perlu_perbaikan'
                          ? 'Perlu Perbaikan'
                          : p.adminStatus === 'tidak_lolos'
                            ? 'Tidak Lolos'
                            : 'Draft'}
                  </p>
                </div>
                {(!p.isLocked || p.adminStatus === 'perlu_perbaikan') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/daftar/berkas')}
                    className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                  >
                    Kelola / Unggah Berkas
                  </button>
                )}
              </div>
              <div className="divide-y divide-[#E4E6EC]">
                {(data.docRequirements || []).map((req: any) => {
                  const up = (data.uploadedDocs || []).find((d: any) => d.requirement_id === req.id);
                  return (
                    <div key={req.id} className="py-3.5 flex items-center justify-between gap-4 text-sm">
                      <div>
                        <p className="font-semibold text-[#1A1A24]">{req.name}</p>
                        <p className="text-xs text-[#636675]">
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
                      </div>
                      {up && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadWithAuth(`/api/participant/documents/${up.id}/view`, up.original_filename, 'participant')
                          }
                          className="px-3 py-1.5 text-xs font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl cursor-pointer"
                        >
                          Pratinjau
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'seleksi' && (
            <div className="space-y-6">
              {/* Tahap 2: External CBT */}
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">
                      Tahap 2 · Bobot {cbtStage?.weightPercent ?? 50}%
                    </p>
                    <h2 className="font-display text-xl font-bold text-[#1A1A24]">{cbtStage?.title || 'Seleksi CBT Eksternal'}</h2>
                  </div>
                  {!isApprovedActive && <Lock className="w-5 h-5 text-[#636675]" />}
                </div>

                {!isApprovedActive ? (
                  <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-xs text-[#4B4E5C] flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-[#B8860B] shrink-0" />
                    <span>Tahap CBT Eksternal baru terbuka setelah berkas administrasi Anda dinyatakan Lolos &amp; Akun Aktif.</span>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p className="text-sm text-[#4B4E5C] leading-relaxed">{cbtStage?.description}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs">
                      <div>
                        <p className="text-[#636675]">Jadwal Pelaksanaan</p>
                        <p className="font-mono-num font-semibold text-[#1A1A24] mt-0.5">
                          {cbtStage?.scheduleStart?.slice(0, 10)} s.d. {cbtStage?.scheduleEnd?.slice(0, 10)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#636675]">Status Keikutsertaan</p>
                        <p className="font-semibold text-[#1A1A24] mt-0.5">
                          {data.cbt?.participationStatus === 'selesai_dinilai'
                            ? 'Selesai & Dinilai'
                            : data.cbt?.participationStatus === 'terjadwal'
                              ? 'Terjadwal'
                              : data.cbt?.participationStatus === 'tidak_hadir'
                                ? 'Tidak Hadir'
                                : 'Menunggu Pelaksanaan'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#636675]">Nilai CBT Tercatat</p>
                        <p className="font-mono-num font-bold text-[#1A1A24] mt-0.5">
                          {data.cbt?.score !== null && data.cbt?.score !== undefined ? `${data.cbt.score} / 100` : 'Menunggu rekap panitia'}
                        </p>
                      </div>
                    </div>
                    {cbtStage?.instructions && (
                      <div className="text-xs text-[#4B4E5C] whitespace-pre-line leading-relaxed">
                        <p className="font-semibold text-[#1A1A24] mb-1">Petunjuk Teknis &amp; Ketentuan Pengerjaan:</p>
                        {cbtStage.instructions}
                      </div>
                    )}
                    {cbtStage?.externalAccessNotes && (
                      <p className="text-xs text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/35 rounded-xl p-3">
                        <span className="font-bold">Info Akses Ujian: </span>
                        {cbtStage.externalAccessNotes}
                      </p>
                    )}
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

              {/* Tahap 3: Video Profil & Instagram Collab */}
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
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
                  <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-xs text-[#4B4E5C]">
                    Tahap Video Profil terbuka setelah Lolos Seleksi Administrasi.
                  </div>
                ) : (
                  <div className="space-y-5">
                    {videoStage?.videoRulesJson && (
                      <div className="bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs space-y-2">
                        <p className="font-bold text-[#1A1A24]">Ketentuan Video Profil &amp; Instagram:</p>
                        <p>
                          Durasi: <strong className="font-mono-num">{videoStage.videoRulesJson.durationLimit}</strong> · Format:{' '}
                          <strong>{videoStage.videoRulesJson.formatResolution}</strong> · Maks{' '}
                          <strong className="font-mono-num">{videoStage.videoRulesJson.maxSizeMb} MB</strong>
                        </p>
                        <p>
                          Wajib publikasi di Instagram &amp; undang Collab dengan{' '}
                          <strong className="text-[#B8860B]">{videoStage.videoRulesJson.instagramCollabAccount}</strong>.
                        </p>
                        <ul className="list-disc pl-4 space-y-1 text-[#4B4E5C]">
                          {(videoStage.videoRulesJson.contentGuidelines || []).map((g: string, i: number) => (
                            <li key={i}>{g}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="p-3.5 border border-[#E4E6EC] rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Status Pengumpulan:{' '}
                        <strong className="text-[#1A1A24]">
                          {data.videoSubmission?.submissionStatus === 'diterima'
                            ? 'Diterima'
                            : data.videoSubmission?.submissionStatus === 'sudah_mengirim' ||
                                data.videoSubmission?.submissionStatus === 'menunggu_pemeriksaan'
                              ? 'Menunggu Pemeriksaan Panitia'
                              : data.videoSubmission?.submissionStatus === 'perlu_perbaikan'
                                ? 'Perlu Perbaikan'
                                : 'Belum Mengirim'}
                        </strong>
                      </span>
                      {data.videoSubmission?.reviewerNote && (
                        <span className="text-[#4B4E5C]">Catatan penilai: {data.videoSubmission.reviewerNote}</span>
                      )}
                    </div>

                    {videoMsg && (
                      <div className="p-3 bg-[#FDF5E6] border border-[#D4A017]/35 rounded-xl text-xs text-[#1A1A24] font-medium">
                        {videoMsg}
                      </div>
                    )}

                    <form onSubmit={handleSubmitVideo} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#1A1A24] mb-1">
                            Unggah Video Profil ke Portal (MP4/MOV)
                          </label>
                          <input
                            type="file"
                            accept=".mp4,.mov,.webm"
                            onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                            className="w-full text-xs border border-[#E4E6EC] rounded-xl p-2"
                          />
                          {data.videoSubmission?.portalFilename && (
                            <p className="text-[11px] text-emerald-700 mt-1">Tersimpan: {data.videoSubmission.portalFilename}</p>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#1A1A24] mb-1">
                            Atau Tautan Video Asli (Drive/Cloud)
                          </label>
                          <input
                            type="url"
                            value={videoUrl}
                            onChange={(e) => setVideoUrl(e.target.value)}
                            placeholder="https://..."
                            className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-[#1A1A24] mb-1">
                            Tautan Postingan Instagram (Wajib) *
                          </label>
                          <input
                            type="url"
                            required
                            value={igUrl}
                            onChange={(e) => setIgUrl(e.target.value)}
                            placeholder="https://www.instagram.com/reel/..."
                            className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#1A1A24] mb-1">
                            Bukti Tangkapan Layar Collab Instagram (JPG/PNG)
                          </label>
                          <input
                            type="file"
                            accept=".jpg,.jpeg,.png,.pdf"
                            onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                            className="w-full text-xs border border-[#E4E6EC] rounded-xl p-2"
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
                        <span>Saya telah mengundang fitur Collab ke akun resmi @dutapelajarberbudaya dan akun saya bersifat publik.</span>
                      </label>

                      <button
                        type="submit"
                        disabled={videoSubmitting}
                        className="px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                      >
                        {videoSubmitting ? 'Mengirim...' : 'Kirim Pengumpulan Video Profil'}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'jadwal' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Jadwal Seleksi Resmi</h2>
              <div className="divide-y divide-[#E4E6EC]">
                {(data.program.schedulesSummary || []).map((s: any, i: number) => (
                  <div key={i} className="py-3.5 flex items-center justify-between text-sm">
                    <span className="font-semibold text-[#1A1A24]">{s.label}</span>
                    <span className="font-mono-num text-xs text-[#4B4E5C]">{s.dateRange}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(tab === 'informasi' || tab === 'pengumuman') && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">
                {tab === 'informasi' ? 'Pusat Informasi & Panduan Resmi' : 'Pengumuman Peserta'}
              </h2>
              <div className="space-y-4">
                {(data.announcements || []).map((ann: any) => (
                  <article key={ann.id} className="border border-[#E4E6EC] rounded-xl p-4 bg-[#FDFBF7]">
                    <p className="text-xs text-[#B8860B] font-semibold">
                      {ann.category} · <span className="font-mono-num">{ann.published_at?.slice(0, 10)}</span>
                    </p>
                    <h3 className="text-sm font-bold text-[#1A1A24] mt-1">{ann.title}</h3>
                    <p className="text-xs sm:text-sm text-[#4B4E5C] mt-2 leading-relaxed">{ann.content}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {tab === 'notifikasi' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Notifikasi Portal</h2>
              <div className="divide-y divide-[#E4E6EC]">
                {(data.notifications || []).map((n: any) => (
                  <div key={n.id} className="py-3.5 flex items-start justify-between gap-4">
                    <div>
                      <p className={`text-sm font-semibold ${n.is_read ? 'text-[#636675]' : 'text-[#1A1A24]'}`}>{n.title}</p>
                      <p className="text-xs text-[#4B4E5C] mt-1">{n.message}</p>
                      <p className="text-[11px] font-mono-num text-[#636675] mt-1">{n.created_at}</p>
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
                        Tandai dibaca
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'whatsapp' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Grup WhatsApp Resmi Peserta</h2>
              {!isApprovedActive ? (
                <div className="p-5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-sm text-[#4B4E5C] space-y-2">
                  <p className="font-semibold text-[#1A1A24]">Akses Belum Terbuka</p>
                  <p className="text-xs leading-relaxed">
                    Demi keamanan koordinasi, tautan grup WhatsApp resmi tidak ditampilkan di halaman publik dan hanya dapat diakses setelah berkas administrasi Anda dinyatakan <strong>Lolos</strong> oleh panitia.
                  </p>
                </div>
              ) : (data.whatsappGroups || []).length === 0 ? (
                <p className="text-sm text-[#4B4E5C]">Belum ada tautan grup aktif yang ditetapkan oleh admin untuk batch ini.</p>
              ) : (
                <div className="space-y-4">
                  {(data.whatsappGroups || []).map((g: any) => (
                    <div key={g.id} className="border border-[#E4E6EC] rounded-xl p-5 bg-[#FDFBF7] space-y-3">
                      <p className="text-xs font-semibold text-[#B8860B]">{g.batch_label}</p>
                      <h3 className="text-base font-bold text-[#1A1A24]">{g.title}</h3>
                      <p className="text-xs text-[#4B4E5C] leading-relaxed">{g.instructions}</p>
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
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Riwayat Aktivitas Pendaftaran</h2>
              <div className="divide-y divide-[#E4E6EC]">
                {(data.history || []).map((h: any, idx: number) => (
                  <div key={idx} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-semibold text-[#1A1A24]">{h.action}</p>
                      <p className="text-[#636675]">
                        Oleh: {h.actor_name} ({h.actor_role})
                      </p>
                    </div>
                    <span className="font-mono-num text-[#636675]">{h.created_at}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'akun' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pengaturan Akun &amp; Keamanan</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs">
                <div>
                  <p className="text-[#636675]">Email Terdaftar</p>
                  <p className="font-semibold text-[#1A1A24] mt-0.5">{p.email}</p>
                </div>
                <div>
                  <p className="text-[#636675]">Nomor Registrasi</p>
                  <p className="font-mono-num font-bold text-[#1A1A24] mt-0.5">{p.registrationNumber}</p>
                </div>
                <div>
                  <p className="text-[#636675]">Kode Verifikasi Hasil</p>
                  <p className="font-mono-num font-bold text-[#B8860B] mt-0.5">{p.verificationCode}</p>
                </div>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-4 max-w-md pt-2">
                <h3 className="text-sm font-bold text-[#1A1A24]">Ubah Kata Sandi Portal</h3>
                {pwMsg && (
                  <p className={`text-xs p-3 rounded-xl border ${pwMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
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
                    className="w-full px-3.5 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kata Sandi Baru (min. 8 karakter) *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={nextPassword}
                    onChange={(e) => setNextPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Konfirmasi Kata Sandi Baru *</label>
                  <input
                    type="password"
                    required
                    value={confirmNextPassword}
                    onChange={(e) => setConfirmNextPassword(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-[#E4E6EC] rounded-xl"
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
            <div className="space-y-6">
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 text-sm text-[#4B4E5C] shadow-sm">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pusat Bantuan &amp; Aspirasi Peserta</h2>
                <p>Apabila mengalami kendala teknis unggah berkas, sinkronisasi CBT, atau perbaikan biodata, kirim tiket bantuan di bawah ini atau hubungi sekretariat resmi:</p>
                <ul className="list-disc pl-5 space-y-1 text-xs">
                  <li>Email Resmi: sekretariat@dutapelajarberbudaya.web.id</li>
                  <li>Instagram Resmi: @dutapelajarberbudaya</li>
                  <li>
                    Sertakan Nomor Registrasi Anda (<strong className="text-[#1A1A24]">{p.registrationNumber}</strong>) dalam setiap korespondensi.
                  </li>
                </ul>
              </div>

              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <h3 className="text-base font-bold text-[#1A1A24]">Kirim Tiket Pertanyaan / Aspirasi</h3>
                {aspFeedback && <p className="text-xs font-semibold text-[#1A1A24] bg-[#FDF5E6] p-3 rounded-xl">{aspFeedback}</p>}
                <form onSubmit={handleSubmitAspiration} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kategori</label>
                      <select
                        value={aspCategory}
                        onChange={(e) => setAspCategory(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl bg-white"
                      >
                        <option value="Pertanyaan Seleksi">Pertanyaan Seleksi</option>
                        <option value="Kendala Berkas">Kendala Berkas / Dokumen</option>
                        <option value="Kendala CBT & Video">Kendala CBT &amp; Video Profil</option>
                        <option value="Aspirasi Program">Aspirasi Program DPBI</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Subjek *</label>
                      <input
                        type="text"
                        required
                        value={aspSubject}
                        onChange={(e) => setAspSubject(e.target.value)}
                        placeholder="Ringkasan kendala atau pertanyaan"
                        className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Pesan Lengkap *</label>
                    <textarea
                      rows={3}
                      required
                      value={aspMessage}
                      onChange={(e) => setAspMessage(e.target.value)}
                      placeholder="Tuliskan pertanyaan atau masukan Anda..."
                      className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Kirim ke Panitia
                  </button>
                </form>

                {(data.aspirations || []).length > 0 && (
                  <div className="pt-4 border-t border-[#E4E6EC] space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#636675]">Riwayat Tiket Bantuan Anda</h4>
                    {data.aspirations.map((asp: any) => (
                      <div key={asp.id} className="border border-[#E4E6EC] rounded-xl p-4 bg-[#FDFBF7] text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#1A1A24]">{asp.subject}</span>
                          <span className="px-2 py-0.5 rounded bg-[#FDF5E6] text-[#6E4F2A] font-semibold uppercase">{asp.status}</span>
                        </div>
                        <p className="text-[#4B4E5C]">{asp.message}</p>
                        {asp.admin_reply && (
                          <div className="mt-2 p-2.5 bg-white border border-[#E4E6EC] rounded-lg">
                            <span className="font-bold text-[#B8860B]">Balasan Panitia: </span>
                            <span className="text-[#1A1A24]">{asp.admin_reply}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
