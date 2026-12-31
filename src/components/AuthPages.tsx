import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, MailCheck, ShieldAlert, UserPlus } from 'lucide-react';
import { apiFetch, setParticipantToken } from '../api/client';
import { validatePasswordStrength } from '../lib/selectionEngine';
import type { AppRoute } from './Navbar';
import { useToast } from './ToastContext';

interface AuthPagesProps {
  mode: 'register-account' | 'login' | 'forgot-password';
  onNavigate: (route: AppRoute) => void;
  onAuthSuccess: () => void;
}

export function AuthPages({ mode, onNavigate, onAuthSuccess }: AuthPagesProps) {
  const { pushToast } = useToast();

  // Shared
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);

  // Register account state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [showRegPw, setShowRegPw] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [needsVerifyEmail, setNeedsVerifyEmail] = useState<string | null>(null);

  // Forgot password state
  const [forgotTab, setForgotTab] = useState<'otp' | 'identity'>('otp');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtpSent, setForgotOtpSent] = useState(false);
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [forgotNewPw, setForgotNewPw] = useState('');
  const [forgotConfirmPw, setForgotConfirmPw] = useState('');
  const [showForgotPw, setShowForgotPw] = useState(false);

  // Fallback identity reset state
  const [recRegNo, setRecRegNo] = useState('');
  const [recVerCode, setRecVerCode] = useState('');
  const [recEmail, setRecEmail] = useState('');
  const [recBirthDate, setRecBirthDate] = useState('');

  const strength = validatePasswordStrength(mode === 'forgot-password' ? forgotNewPw : regPassword, {
    email: mode === 'forgot-password' ? forgotEmail : regEmail,
    fullName: regName,
  });

  const handleRegisterAccount = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    if (!strength.valid) {
      setError(strength.errors[0]);
      return;
    }
    if (regPassword !== regConfirm) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        requiresVerification: boolean;
        token?: string;
        email: string;
        previewOtp?: string;
      }>('/api/public/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          fullName: regName,
          email: regEmail,
          password: regPassword,
          confirmPassword: regConfirm,
        }),
      });
      if (res.requiresVerification) {
        setOtpStep(true);
        setPreviewOtp(res.previewOtp || null);
        setInfoMsg(`Kode OTP 6 digit telah dikirimkan ke ${res.email}.`);
        pushToast('success', 'Akun dibuat. Masukkan kode OTP verifikasi email.');
      } else if (res.token) {
        setParticipantToken(res.token);
        onAuthSuccess();
        pushToast('success', 'Akun ADMISSION DPBI berhasil dibuat dan aktif.');
        onNavigate('/daftar');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const emailToVerify = needsVerifyEmail || regEmail;
      const res = await apiFetch<{ ok: boolean; token: string; registrationNumber: string | null }>(
        '/api/public/auth/verify-email',
        {
          method: 'POST',
          body: JSON.stringify({ email: emailToVerify, otp: otpCode }),
        }
      );
      setParticipantToken(res.token);
      onAuthSuccess();
      pushToast('success', 'Email berhasil diverifikasi!');
      onNavigate(res.registrationNumber ? '/portal' : '/daftar');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kode OTP tidak valid.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async (targetEmail: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; previewOtp?: string }>('/api/public/auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      });
      setPreviewOtp(res.previewOtp || null);
      setInfoMsg(res.message);
      pushToast('info', res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim ulang OTP.');
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        token: string;
        hasRegistration: boolean;
      }>('/api/public/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password: loginPassword, rememberMe }),
      });
      setParticipantToken(res.token);
      onAuthSuccess();
      pushToast('success', 'Berhasil masuk ke Portal ADMISSION DPBI.');
      onNavigate(res.hasRegistration ? '/portal' : '/portal');
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk ke akun.';
      setError(msg);
      if (err?.status === 403 && msg.toLowerCase().includes('otp')) {
        setNeedsVerifyEmail(identifier.includes('@') ? identifier : null);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestForgotOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string; previewOtp?: string }>('/api/public/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail }),
      });
      setForgotOtpSent(true);
      setPreviewOtp(res.previewOtp || null);
      setInfoMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses permintaan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPasswordOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!strength.valid) {
      setError(strength.errors[0]);
      return;
    }
    if (forgotNewPw !== forgotConfirmPw) {
      setError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/public/auth/reset-password-otp', {
        method: 'POST',
        body: JSON.stringify({
          email: forgotEmail,
          otp: forgotOtpCode,
          newPassword: forgotNewPw,
          confirmPassword: forgotConfirmPw,
        }),
      });
      pushToast('success', res.message);
      onNavigate('/masuk');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengatur ulang kata sandi.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleIdentityReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!strength.valid) {
      setError(strength.errors[0]);
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; registrationNumber: string }>('/api/public/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          registrationNumber: recRegNo,
          verificationCode: recVerCode,
          email: recEmail,
          birthDate: recBirthDate,
          newPassword: forgotNewPw,
        }),
      });
      pushToast('success', `Kata sandi untuk ${res.registrationNumber} berhasil diperbarui.`);
      onNavigate('/masuk');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Data verifikasi tidak cocok.');
    } finally {
      setSubmitting(false);
    }
  };

  const renderStrengthMeter = (pw: string) => {
    if (!pw) return null;
    const barColors = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-emerald-500', 'bg-emerald-700'];
    return (
      <div className="mt-2 p-3 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[#4A4A5E] font-medium">Kekuatan Kata Sandi</span>
          <span className="font-bold text-[#1A1A24]">{strength.strengthLabel}</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5 h-1.5">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className={`rounded-full ${strength.score >= idx ? barColors[strength.score] : 'bg-[#E4E6EC]'}`}
            />
          ))}
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-[#4A4A5E]">
          <li className={strength.checks.minLength ? 'text-emerald-700 font-semibold' : ''}>
            {strength.checks.minLength ? '✓' : '○'} Minimal 12 karakter
          </li>
          <li className={strength.checks.hasUpper ? 'text-emerald-700 font-semibold' : ''}>
            {strength.checks.hasUpper ? '✓' : '○'} Mengandung huruf besar (A-Z)
          </li>
          <li className={strength.checks.hasLower ? 'text-emerald-700 font-semibold' : ''}>
            {strength.checks.hasLower ? '✓' : '○'} Mengandung huruf kecil (a-z)
          </li>
          <li className={strength.checks.hasDigit ? 'text-emerald-700 font-semibold' : ''}>
            {strength.checks.hasDigit ? '✓' : '○'} Mengandung angka (0-9)
          </li>
          <li className={strength.checks.notIdentityMatch ? 'text-emerald-700 font-semibold' : 'text-red-600'}>
            {strength.checks.notIdentityMatch ? '✓' : '✕'} Tidak memuat nama/email
          </li>
          <li className={strength.hasSymbol ? 'text-emerald-700 font-semibold' : ''}>
            {strength.hasSymbol ? '✓ Simbol khusus (bonus kuat)' : '○ Simbol khusus (opsional)'}
          </li>
        </ul>
      </div>
    );
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12 pb-24">
      <div className="glass-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-3">
          <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-10 h-10 object-contain" />
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B8860B]">ADMISSION DPBI</p>
            <h1 className="font-display text-2xl font-bold text-[#1A1A24] mt-0.5">
              {mode === 'register-account'
                ? otpStep
                  ? 'Verifikasi Email Akun'
                  : 'Buat Akun Peserta'
                : mode === 'forgot-password'
                  ? 'Atur Ulang Kata Sandi'
                  : needsVerifyEmail
                    ? 'Verifikasi Email OTP'
                    : 'Masuk Portal Peserta'}
            </h1>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-3.5 bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl text-xs text-[#6E4F2A] space-y-1">
            <p>{infoMsg}</p>
            {previewOtp && (
              <p className="font-mono-num font-bold text-[#1A1A24]">
                Kode OTP Simulasi Lokal (No SMTP): <span className="text-base tracking-widest">{previewOtp}</span>
              </p>
            )}
          </div>
        )}

        {/* 1. REGISTER ACCOUNT + OTP VERIFICATION */}
        {mode === 'register-account' && !otpStep && (
          <form onSubmit={handleRegisterAccount} className="space-y-4">
            <p className="text-xs text-[#4A4A5E] leading-relaxed">
              Buat akun peserta lebih awal agar draf pendaftaran, status 6 fase, dan Live Chat Bantuan tersimpan rapi pada akun Anda.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Nama Lengkap Sesuai Identitas *</label>
              <input
                type="text"
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Contoh: Ratih Prameswari"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Alamat Email Aktif *</label>
              <input
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="nama@email.com"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kata Sandi Kuat (Minimal 12 Karakter) *</label>
              <div className="relative">
                <input
                  type={showRegPw ? 'text' : 'password'}
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Kombinasi huruf besar, kecil, & angka"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                />
                <button
                  type="button"
                  aria-label="Tampilkan atau sembunyikan kata sandi"
                  onClick={() => setShowRegPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6B7F] hover:text-[#1A1A24] cursor-pointer"
                >
                  {showRegPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {renderStrengthMeter(regPassword)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Konfirmasi Kata Sandi *</label>
              <div className="relative">
                <input
                  type={showRegConfirm ? 'text' : 'password'}
                  required
                  value={regConfirm}
                  onChange={(e) => setRegConfirm(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                />
                <button
                  type="button"
                  aria-label="Tampilkan konfirmasi kata sandi"
                  onClick={() => setShowRegConfirm((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6B7F] hover:text-[#1A1A24] cursor-pointer"
                >
                  {showRegConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] border border-[#D4A017]/50 rounded-xl cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#D4A017]" />
              <span>{submitting ? 'Mendaftarkan Akun...' : 'Buat Akun & Kirim OTP'}</span>
            </button>
            <div className="pt-3 border-t border-[#E4E6EC] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A4A5E]">
              <span>Sudah punya akun?</span>
              <button type="button" onClick={() => onNavigate('/masuk')} className="font-bold text-[#1A1A24] underline decoration-[#D4A017] cursor-pointer">
                Masuk di sini
              </button>
            </div>
          </form>
        )}

        {/* OTP VERIFICATION STEP (from /daftar-akun OR unverified /masuk) */}
        {((mode === 'register-account' && otpStep) || (mode === 'login' && needsVerifyEmail)) && (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-xs text-[#4A4A5E] flex items-start gap-2.5">
              <MailCheck className="w-5 h-5 text-[#B8860B] shrink-0 mt-0.5" />
              <span>
                Masukkan kode OTP 6 digit yang dikirim ke <strong className="text-[#1A1A24]">{needsVerifyEmail || regEmail}</strong>.
              </span>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kode Verifikasi OTP (6 Digit) *</label>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="123456"
                className="w-full px-4 py-3 text-center text-lg font-mono-num tracking-[0.35em] bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{submitting ? 'Memverifikasi...' : 'Verifikasi & Aktifkan Akun'}</span>
            </button>
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => handleResendOtp(needsVerifyEmail || regEmail)}
                className="font-semibold text-[#B8860B] hover:underline cursor-pointer"
              >
                Kirim Ulang Kode OTP
              </button>
              <button
                type="button"
                onClick={() => {
                  setOtpStep(false);
                  setNeedsVerifyEmail(null);
                }}
                className="text-[#4A4A5E] hover:text-[#1A1A24] cursor-pointer"
              >
                Kembali
              </button>
            </div>
          </form>
        )}

        {/* 2. LOGIN FORM */}
        {mode === 'login' && !needsVerifyEmail && (
          <form onSubmit={handleLogin} className="space-y-4">
            <p className="text-xs text-[#4A4A5E] leading-relaxed">
              Masuk menggunakan Email terdaftar atau Nomor Registrasi Anda untuk mengakses Portal Peserta, Kartu Peserta, dan Live Chat Bantuan.
            </p>
            <div>
              <label htmlFor="authLoginId" className="block text-xs font-semibold text-[#1A1A24] mb-1">
                Email atau Nomor Registrasi
              </label>
              <input
                id="authLoginId"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="nama@email.com atau DPBI-2027-00001"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="authLoginPw" className="block text-xs font-semibold text-[#1A1A24]">
                  Kata Sandi
                </label>
                <button
                  type="button"
                  onClick={() => onNavigate('/lupa-kata-sandi')}
                  className="text-[11px] font-semibold text-[#B8860B] hover:underline cursor-pointer"
                >
                  Lupa kata sandi?
                </button>
              </div>
              <div className="relative">
                <input
                  id="authLoginPw"
                  type={showLoginPw ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                />
                <button
                  type="button"
                  aria-label="Tampilkan kata sandi"
                  onClick={() => setShowLoginPw((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6B7F] hover:text-[#1A1A24] cursor-pointer"
                >
                  {showLoginPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-[#4A4A5E] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="accent-[#1A1A24]"
              />
              <span>Ingat saya di perangkat ini (30 hari)</span>
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              <span>{submitting ? 'Memeriksa...' : 'Masuk Portal Peserta'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="pt-4 border-t border-[#E4E6EC] flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A4A5E]">
              <button
                type="button"
                onClick={() => onNavigate('/daftar-akun')}
                className="font-bold text-[#1A1A24] underline decoration-[#D4A017] cursor-pointer"
              >
                Buat Akun Peserta
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/daftar')}
                className="font-semibold text-[#6E4F2A] hover:underline cursor-pointer"
              >
                Atau Isi Formulir Langsung →
              </button>
            </div>
          </form>
        )}

        {/* 3. FORGOT PASSWORD */}
        {mode === 'forgot-password' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 p-1 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setForgotTab('otp')}
                className={`py-2 rounded-lg cursor-pointer ${forgotTab === 'otp' ? 'bg-[#1A1A24] text-white' : 'text-[#4A4A5E]'}`}
              >
                Via Email OTP
              </button>
              <button
                type="button"
                onClick={() => setForgotTab('identity')}
                className={`py-2 rounded-lg cursor-pointer ${forgotTab === 'identity' ? 'bg-[#1A1A24] text-white' : 'text-[#4A4A5E]'}`}
              >
                Via Identitas Pendaftaran
              </button>
            </div>

            {forgotTab === 'otp' ? (
              !forgotOtpSent ? (
                <form onSubmit={handleRequestForgotOtp} className="space-y-4">
                  <p className="text-xs text-[#4A4A5E]">
                    Masukkan email akun Anda. Kode OTP 6 digit satu kali pakai akan dikirimkan untuk mengatur ulang kata sandi.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Email Akun Terdaftar *</label>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 text-sm font-bold text-white bg-[#1A1A24] rounded-xl cursor-pointer"
                  >
                    {submitting ? 'Memproses...' : 'Kirim Kode OTP Reset'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPasswordOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kode OTP 6 Digit *</label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={forgotOtpCode}
                      onChange={(e) => setForgotOtpCode(e.target.value.replace(/[^0-9]/g, ''))}
                      className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kata Sandi Baru (min. 12 karakter) *</label>
                    <div className="relative">
                      <input
                        type={showForgotPw ? 'text' : 'password'}
                        required
                        value={forgotNewPw}
                        onChange={(e) => setForgotNewPw(e.target.value)}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                      />
                      <button
                        type="button"
                        onClick={() => setShowForgotPw((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6B7F] cursor-pointer"
                      >
                        {showForgotPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    {renderStrengthMeter(forgotNewPw)}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Konfirmasi Kata Sandi Baru *</label>
                    <input
                      type="password"
                      required
                      value={forgotConfirmPw}
                      onChange={(e) => setForgotConfirmPw(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                  >
                    {submitting ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
                  </button>
                </form>
              )
            ) : (
              <form onSubmit={handleIdentityReset} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">No. Registrasi *</label>
                    <input
                      type="text"
                      required
                      value={recRegNo}
                      onChange={(e) => setRecRegNo(e.target.value)}
                      placeholder="DPBI-2027-00001"
                      className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kode Verifikasi *</label>
                    <input
                      type="text"
                      required
                      value={recVerCode}
                      onChange={(e) => setRecVerCode(e.target.value)}
                      placeholder="VER-XXXX"
                      className="w-full px-3 py-2 text-sm font-mono-num bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Email *</label>
                    <input
                      type="email"
                      required
                      value={recEmail}
                      onChange={(e) => setRecEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Tanggal Lahir *</label>
                    <input
                      type="date"
                      required
                      value={recBirthDate}
                      onChange={(e) => setRecBirthDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Kata Sandi Baru (min. 12 karakter) *</label>
                  <input
                    type="password"
                    required
                    value={forgotNewPw}
                    onChange={(e) => setForgotNewPw(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                  />
                  {renderStrengthMeter(forgotNewPw)}
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{submitting ? 'Memverifikasi...' : 'Atur Ulang Kata Sandi'}</span>
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={() => onNavigate('/masuk')}
              className="w-full text-center text-xs font-semibold text-[#4A4A5E] hover:text-[#1A1A24] pt-2 cursor-pointer"
            >
              ← Kembali ke Halaman Masuk
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
