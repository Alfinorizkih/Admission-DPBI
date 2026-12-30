import { useRef, useState, type FormEvent } from 'react';
import { Award, CheckCircle2, Copy, Download, FileText, Lock, Printer, ShieldCheck } from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../api/client';
import type { AppRoute } from './Navbar';

interface CheckResultResponse {
  verified: boolean;
  programName: string;
  programSlug: string;
  batchName: string;
  announcementDateAt: string;
  participant: {
    fullName: string;
    registrationNumber: string;
    province: string;
    schoolOrInstitution: string;
  };
  finalDecision: 'lulus' | 'tidak_lulus';
  certificateCode: string | null;
  finalizedAt: string | null;
  breakdown: {
    adminStatus: string | null;
    cbtScore: number | null;
    videoScore: number | null;
    cbtWeight: number | null;
    videoWeight: number | null;
    weightedCbt: number | null;
    weightedVideo: number | null;
    totalScore: number | null;
    rankOrder: number | null;
    publicNote: string | null;
    allowDownloadProof: boolean;
  };
}

interface GraduationPageProps {
  onNavigate: (route: AppRoute) => void;
  activeProgramName?: string;
  activeBatchName?: string;
  announcementDateAt?: string;
  logoUrl?: string;
}

export function GraduationPage({
  onNavigate,
  activeProgramName = 'Pemilihan Duta Pelajar Berbudaya Indonesia 2027',
  activeBatchName = 'Batch Nasional V · 2027',
  announcementDateAt = '2027-04-10',
  logoUrl = '/assets/dpbi/dpbi-logo.png',
}: GraduationPageProps) {
  const [regNumber, setRegNumber] = useState('');
  const [verCode, setVerCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [revealing, setRevealing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResultResponse | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const resultRef = useRef<HTMLDivElement | null>(null);

  const handleCheck = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const data = await apiFetch<CheckResultResponse>('/api/public/check-result', {
        method: 'POST',
        body: JSON.stringify({
          registrationNumber: regNumber.trim(),
          verificationCode: verCode.trim(),
        }),
      });
      setRevealing(true);
      setTimeout(() => {
        setRevealing(false);
        setResult(data);
        setTimeout(() => {
          resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      }, 420);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memverifikasi hasil seleksi.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadProof = async () => {
    if (!result) return;
    setDownloading(true);
    try {
      const url = `/api/public/result-proof.pdf?registrationNumber=${encodeURIComponent(
        result.participant.registrationNumber
      )}&verificationCode=${encodeURIComponent(verCode.trim().toUpperCase())}`;
      await downloadWithAuth(url, `Bukti-Hasil-${result.participant.registrationNumber}.pdf`, 'none');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunduh PDF bukti hasil.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyShareLink = () => {
    if (!result) return;
    const shareUrl = `${window.location.origin}/hasil-seleksi`;
    navigator.clipboard?.writeText(
      `Pengumuman Resmi Hasil Seleksi ${result.programName} (${result.participant.registrationNumber}) dapat diverifikasi melalui ${shareUrl}`
    );
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#FDFBF7]">
      {/* Ceremonial Hero Section */}
      <section className="relative bg-[#14141E] text-white overflow-hidden no-print">
        <div
          className="absolute inset-0 opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 20%, rgba(212, 160, 23, 0.35), transparent 55%), radial-gradient(circle at 80% 80%, rgba(212, 160, 23, 0.2), transparent 50%)',
          }}
        />
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 md:py-20 text-center">
          <div className="flex justify-center mb-6">
            <img
              src={logoUrl}
              alt="Logo Resmi DPBI"
              className="w-24 h-24 rounded-full object-contain bg-white p-1.5 border-2 border-[#D4A017] shadow-lg animate-dpbi-crest"
            />
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F5D98F] mb-3">
            {activeProgramName} · {activeBatchName}
          </p>
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight mb-4">
            PENGUMUMAN HASIL SELEKSI DPBI
          </h1>
          <p className="text-base sm:text-lg text-white/80 max-w-2xl mx-auto leading-relaxed">
            Saatnya mengetahui hasil perjalananmu dalam proses Seleksi Duta Pelajar Berbudaya Indonesia.
          </p>
          <p className="mt-4 text-xs text-white/70 font-mono-num">
            Jadwal Pengumuman Resmi · {announcementDateAt.slice(0, 10)} · Data Terlindungi Verifikasi Privat
          </p>
        </div>
        <div className="h-1 bg-gradient-to-r from-[#14141E] via-[#D4A017] to-[#14141E]" />
      </section>

      {/* Main Verification Card & Result Presentation */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10 md:py-14">
        {/* Verification Form Card */}
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 sm:p-8 shadow-sm no-print">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#E4E6EC]">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#B8860B]">Verifikasi Identitas Peserta</p>
              <h2 className="text-2xl font-bold text-[#1A1A24] mt-1">CEK KELULUSANMU SEKARANG</h2>
            </div>
            <div className="flex items-center gap-2 text-xs text-[#6B6B7F]">
              <Lock className="w-4 h-4 text-[#B8860B]" />
              <span>Akses Privat · Tanpa Pencarian Nama Publik</span>
            </div>
          </div>

          <form onSubmit={handleCheck} className="mt-6 grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
            <div className="sm:col-span-5">
              <label htmlFor="regNumberInput" className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                Nomor Registrasi
              </label>
              <input
                id="regNumberInput"
                type="text"
                required
                value={regNumber}
                onChange={(e) => setRegNumber(e.target.value)}
                placeholder="Contoh: DPBI-2027-00001"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="verCodeInput" className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                Kode Verifikasi Khusus
              </label>
              <input
                id="verCodeInput"
                type="text"
                required
                value={verCode}
                onChange={(e) => setVerCode(e.target.value)}
                placeholder="Contoh: VER-2701"
                className="w-full px-3.5 py-2.5 text-sm font-mono-num border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
              />
            </div>

            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={loading || revealing}
                className="w-full py-2.5 px-5 text-sm font-semibold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] border border-[#D4A017]/50 disabled:opacity-60 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
              >
                {loading || revealing ? 'Memverifikasi...' : 'Lihat Hasil Seleksi'}
              </button>
            </div>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B6B7F]">
            <span>Kode verifikasi tertera pada bukti pendaftaran &amp; dashboard Portal Peserta Anda.</span>
            <button
              type="button"
              onClick={() => onNavigate('/portal')}
              className="font-semibold text-[#1A1A24] underline decoration-[#D4A017] underline-offset-4 cursor-pointer"
            >
              Masuk ke Portal Peserta
            </button>
          </div>

          {error && (
            <div role="alert" className="mt-5 p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
              {error}
            </div>
          )}
        </div>

        {/* Transition Indicator */}
        {revealing && (
          <div className="mt-8 p-10 bg-white border border-[#E4E6EC] rounded-2xl text-center">
            <ShieldCheck className="w-10 h-10 text-[#D4A017] mx-auto mb-3" />
            <p className="text-sm font-semibold text-[#1A1A24]">Membuka berkas penetapan resmi panitia...</p>
          </div>
        )}

        {/* Result Reveal Panel */}
        {result && !revealing && (
          <div ref={resultRef} className="mt-8 space-y-6 animate-dpbi-reveal">
            {result.finalDecision === 'lulus' ? (
              <div className="bg-[#14141E] text-white rounded-2xl border-2 border-[#D4A017] overflow-hidden shadow-md">
                <div className="bg-gradient-to-r from-[#B8860B] via-[#D4A017] to-[#B8860B] px-6 py-3 flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-widest text-[#14141E]">
                    Penetapan Resmi Panitia Seleksi Nasional
                  </span>
                  {result.certificateCode && (
                    <span className="text-xs font-mono-num font-bold text-[#14141E]">{result.certificateCode}</span>
                  )}
                </div>

                <div className="p-6 sm:p-10 text-center">
                  <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#D4A017]/20 border border-[#D4A017] mb-5">
                    <Award className="w-7 h-7 text-[#F5D98F]" />
                  </div>
                  <p className="text-sm font-bold tracking-[0.2em] uppercase text-[#F5D98F] mb-2">SELAMAT!</p>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-white leading-snug max-w-2xl mx-auto">
                    KAMU DINYATAKAN LULUS SEBAGAI PESERTA TERPILIH DUTA PELAJAR BERBUDAYA INDONESIA.
                  </h3>
                  <p className="mt-4 text-sm text-white/75">
                    {result.programName} · {result.batchName}
                  </p>

                  <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 text-left bg-white/5 border border-white/15 rounded-xl p-5">
                    <div>
                      <p className="text-xs text-[#D8DAE3]">Nama Peserta Terpilih</p>
                      <p className="text-base font-semibold text-white mt-0.5">{result.participant.fullName}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#D8DAE3]">Nomor Registrasi</p>
                      <p className="text-base font-mono-num font-semibold text-[#F5D98F] mt-0.5">
                        {result.participant.registrationNumber}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#D8DAE3]">Provinsi &amp; Institusi</p>
                      <p className="text-sm font-medium text-white mt-0.5">
                        {result.participant.province} · {result.participant.schoolOrInstitution}
                      </p>
                    </div>
                  </div>

                  {result.breakdown.rankOrder !== null && (
                    <p className="mt-5 text-sm text-[#F5D98F] font-semibold font-mono-num">
                      Peringkat Penetapan Nasional: #{result.breakdown.rankOrder}
                    </p>
                  )}

                  <div className="mt-6 p-4 bg-white/10 rounded-xl text-left text-sm text-white/90 leading-relaxed">
                    <p className="font-semibold text-[#F5D98F] mb-1">Informasi Tindak Lanjut Peserta Terpilih</p>
                    <p>
                      {result.breakdown.publicNote ||
                        'Segera masuk ke Portal Peserta untuk mengonfirmasi aktivasi delegasi terpilih, mengunduh panduan orientasi nasional, dan bergabung ke kanal koordinasi resmi.'}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[#E4E6EC] rounded-2xl overflow-hidden shadow-sm">
                <div className="h-2 bg-[#1A1A24]" />
                <div className="p-6 sm:p-10 text-center">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#636675] mb-2">
                    {result.programName} · {result.batchName}
                  </p>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24] max-w-2xl mx-auto">
                    TERIMA KASIH TELAH BERPROSES BERSAMA DPBI
                  </h3>
                  <p className="mt-3 text-sm sm:text-base text-[#4B4E5C] max-w-xl mx-auto leading-relaxed">
                    Kami mengapresiasi partisipasi, gagasan, dan usaha terbaik yang telah kamu berikan dalam seluruh rangkaian seleksi Duta Pelajar Berbudaya Indonesia.
                  </p>

                  <div className="mt-7 grid grid-cols-1 sm:grid-cols-3 gap-4 text-left bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-5">
                    <div>
                      <p className="text-xs text-[#636675]">Nama Peserta</p>
                      <p className="text-sm font-semibold text-[#1A1A24] mt-0.5">{result.participant.fullName}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#636675]">Nomor Registrasi</p>
                      <p className="text-sm font-mono-num font-semibold text-[#1A1A24] mt-0.5">
                        {result.participant.registrationNumber}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#636675]">Status Penetapan</p>
                      <p className="text-sm font-semibold text-[#4B4E5C] mt-0.5">Belum Terpilih pada Periode Ini</p>
                    </div>
                  </div>

                  {result.breakdown.publicNote && (
                    <div className="mt-5 p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl text-left text-sm text-[#4B4E5C]">
                      <span className="font-semibold text-[#1A1A24]">Catatan Resmi Panitia: </span>
                      {result.breakdown.publicNote}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* RINCIAN HASIL SELEKSI */}
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 sm:p-8 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#E4E6EC]">
                <div>
                  <h4 className="font-display text-xl font-bold text-[#1A1A24]">RINCIAN HASIL SELEKSI</h4>
                  <p className="text-xs text-[#636675] mt-0.5">
                    Transparansi nilai sesuai kebijakan publikasi panitia · Tanggal pengumuman {result.announcementDateAt.slice(0, 10)}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1A1A24]">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Terverifikasi Sistem
                </span>
              </div>

              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E4E6EC] text-left text-xs uppercase tracking-wider text-[#636675]">
                      <th className="py-2.5 pr-4">Komponen Seleksi</th>
                      <th className="py-2.5 px-4 text-right">Nilai</th>
                      <th className="py-2.5 px-4 text-right">Bobot</th>
                      <th className="py-2.5 pl-4 text-right">Nilai Berbobot</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6EC]">
                    {result.breakdown.adminStatus !== null && (
                      <tr>
                        <td className="py-3 pr-4 font-medium text-[#1A1A24]">Tahap 1 · Seleksi Administrasi</td>
                        <td className="py-3 px-4 text-right font-semibold text-emerald-700">Memenuhi Persyaratan</td>
                        <td className="py-3 px-4 text-right text-[#636675]">Kelayakan</td>
                        <td className="py-3 pl-4 text-right text-[#636675]">Lolos</td>
                      </tr>
                    )}
                    {result.breakdown.cbtScore !== null && (
                      <tr>
                        <td className="py-3 pr-4 font-medium text-[#1A1A24]">Tahap 2 · Computer Based Test (CBT)</td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#1A1A24]">
                          {result.breakdown.cbtScore} / 100
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#4B4E5C]">
                          {result.breakdown.cbtWeight !== null ? `${result.breakdown.cbtWeight}%` : 'Sesuai kebijakan'}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono-num font-semibold text-[#1A1A24]">
                          {result.breakdown.weightedCbt !== null ? result.breakdown.weightedCbt : 'Tidak ditampilkan'}
                        </td>
                      </tr>
                    )}
                    {result.breakdown.videoScore !== null && (
                      <tr>
                        <td className="py-3 pr-4 font-medium text-[#1A1A24]">Tahap 3 · Video Profil &amp; Gagasan</td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#1A1A24]">
                          {result.breakdown.videoScore} / 100
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#4B4E5C]">
                          {result.breakdown.videoWeight !== null ? `${result.breakdown.videoWeight}%` : 'Sesuai kebijakan'}
                        </td>
                        <td className="py-3 pl-4 text-right font-mono-num font-semibold text-[#1A1A24]">
                          {result.breakdown.weightedVideo !== null ? result.breakdown.weightedVideo : 'Tidak ditampilkan'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  {result.breakdown.totalScore !== null && (
                    <tfoot>
                      <tr className="border-t-2 border-[#1A1A24]/20 bg-[#FDFBF7]">
                        <td colSpan={3} className="py-3.5 px-4 font-bold text-[#1A1A24]">
                          Total Akumulasi Nilai
                        </td>
                        <td className="py-3.5 pl-4 pr-2 text-right font-mono-num text-lg font-bold text-[#1A1A24]">
                          {result.breakdown.totalScore}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Action Toolbar */}
              <div className="mt-6 pt-5 border-t border-[#E4E6EC] flex flex-wrap items-center gap-3 no-print">
                {result.breakdown.allowDownloadProof && (
                  <button
                    type="button"
                    onClick={handleDownloadProof}
                    disabled={downloading}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    {downloading ? 'Menyiapkan PDF...' : 'Unduh Bukti Hasil (PDF)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] hover:bg-[#FDFBF7] rounded-xl cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Hasil
                </button>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] hover:bg-[#FDFBF7] rounded-xl cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  {copiedLink ? 'Tautan Disalin' : 'Bagikan Tautan Verifikasi'}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/portal')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#B8860B] hover:underline cursor-pointer ml-auto"
                >
                  <FileText className="w-4 h-4" />
                  {result.finalDecision === 'lulus' ? 'Lanjut ke Portal Aktivasi' : 'Buka Portal Peserta'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
