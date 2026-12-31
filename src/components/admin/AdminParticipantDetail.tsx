import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  MessageSquare,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, getStaffToken } from '../../api/client';
import type { DuplicateWarning } from '../../types';

const REVISION_TEMPLATES = [
  'Mohon unggah ulang berkas dengan resolusi jelas, tidak terpotong, dan mudah dibaca.',
  'Format atau jenis dokumen tidak sesuai dengan ketentuan persyaratan.',
  'Tanda tangan/pengesahan pada surat izin atau surat pernyataan belum terlihat.',
  'Pas foto belum memenuhi ketentuan latar belakang atau posisi wajah formal.',
];

interface AdminParticipantDetailProps {
  detail: {
    registration: any;
    answers: Array<{ field_key: string; answer_value: string }>;
    docs: any[];
    docRequirements: any[];
    documentVersions: any[];
    cbt: any;
    video: any;
    finalResult: any;
    auditHistory: any[];
    changeRequests: any[];
    supportConversations: any[];
    duplicateWarnings: DuplicateWarning[];
  };
  canReviewDocs: boolean;
  canManageReg: boolean;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onAction: (msg: string) => void;
  onOpenSupportChat?: (convId: number) => void;
}

export function AdminParticipantDetail({
  detail,
  canReviewDocs,
  canManageReg,
  onBack,
  onRefresh,
  onAction,
  onOpenSupportChat,
}: AdminParticipantDetailProps) {
  const reg = detail.registration;
  const [verifyDecision, setVerifyDecision] = useState<'lolos' | 'perlu_perbaikan' | 'tidak_lolos'>(
    reg.admin_status === 'tidak_lolos' ? 'tidak_lolos' : reg.admin_status === 'perlu_perbaikan' ? 'perlu_perbaikan' : 'lolos'
  );
  const [verifyNote, setVerifyNote] = useState(reg.admin_note || '');
  const [revisionDeadline, setRevisionDeadline] = useState(reg.revision_deadline || '');
  const [savingDecision, setSavingDecision] = useState(false);

  // Built-in Document Preview State
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Per-doc Revision Note input
  const [docNotes, setDocNotes] = useState<Record<number, string>>({});
  const [crNotes, setCrNotes] = useState<Record<number, string>>({});

  useEffect(() => {
    setVerifyDecision(
      reg.admin_status === 'tidak_lolos' ? 'tidak_lolos' : reg.admin_status === 'perlu_perbaikan' ? 'perlu_perbaikan' : 'lolos'
    );
    setVerifyNote(reg.admin_note || '');
    setRevisionDeadline(reg.revision_deadline || '');
  }, [reg.id, reg.admin_status, reg.admin_note, reg.revision_deadline]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const loadInlinePreview = async (doc: any) => {
    setPreviewDoc(doc);
    setPreviewLoading(true);
    setPreviewError(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'DPBI-Portal' };
      const token = getStaffToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`/api/admin/documents/${doc.id}/view`, { headers, credentials: 'include' });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Gagal memuat pratinjau (${res.status})`);
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      setPreviewUrl(objUrl);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : 'Gagal menampilkan dokumen.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleReviewDoc = async (docId: number, status: 'approved' | 'needs_revision' | 'rejected') => {
    const note = (docNotes[docId] || '').trim();
    if (status === 'needs_revision' && !note) {
      setDocNotes((prev) => ({ ...prev, [docId]: REVISION_TEMPLATES[0] }));
    }
    await apiFetch(`/api/admin/documents/${docId}/review`, {
      method: 'POST',
      authScope: 'staff',
      body: JSON.stringify({
        status,
        revisionNote: status === 'approved' ? note || undefined : note || REVISION_TEMPLATES[0],
      }),
    });
    onAction(`Status dokumen diperbarui menjadi ${status}.`);
    await onRefresh();
  };

  const answerMap = Object.fromEntries((detail.answers || []).map((a) => [a.field_key, a.answer_value]));
  let featuredList: string[] = [];
  try {
    if (reg.featured_programs_json) featuredList = JSON.parse(reg.featured_programs_json);
    else if (answerMap.featuredPrograms) featuredList = JSON.parse(answerMap.featuredPrograms);
  } catch {
    if (answerMap.featuredPrograms) featuredList = [answerMap.featuredPrograms];
  }

  return (
    <div className="space-y-6">
      {/* Sticky Top Action Bar */}
      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#1A1A24] bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl hover:bg-[#FDF5E6] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Daftar
          </button>
          <div>
            <p className="font-mono-num text-xs font-bold text-[#B8860B]">
              {reg.registration_number} · Kode: {reg.verification_code}
            </p>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">{reg.full_name}</h2>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-xl bg-[#FDFBF7] border border-[#E4E6EC] font-semibold text-[#1A1A24]">
            Status Adm: <strong className="uppercase">{reg.admin_status}</strong>
          </span>
          <span
            className={`px-3 py-1.5 rounded-xl border font-semibold ${
              reg.account_active
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            {reg.account_active ? 'Peserta Aktif' : 'Belum Aktif'}
          </span>
        </div>
      </div>

      {/* Duplicate Warnings Banner */}
      {detail.duplicateWarnings && detail.duplicateWarnings.length > 0 && (
        <div role="alert" className="bg-amber-50 border border-amber-300 rounded-2xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600" />
            <span>Peringatan Potensi Pendaftaran Ganda ({detail.duplicateWarnings.length} indikasi)</span>
          </div>
          <ul className="list-disc pl-6 text-xs text-amber-900 space-y-1">
            {detail.duplicateWarnings.map((w, idx) => (
              <li key={idx}>
                <strong>{w.reason}</strong> ({w.otherFullName} — No. Reg{' '}
                <span className="font-mono-num">{w.otherRegistrationNumber}</span>)
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Biodata & Jawaban Formulir Lengkap */}
      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
        <h3 className="font-display text-lg font-bold text-[#1A1A24]">Ringkasan Biodata &amp; Jawaban Formulir</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs bg-[#FDFBF7] p-4 rounded-xl border border-[#E4E6EC]">
          <div>
            <p className="text-[#636675]">Email &amp; WhatsApp</p>
            <p className="font-semibold text-[#1A1A24]">{reg.email}</p>
            <p className="font-mono-num text-[#1A1A24]">{reg.whatsapp}</p>
          </div>
          <div>
            <p className="text-[#636675]">NISN &amp; Tempat/Tgl Lahir</p>
            <p className="font-mono-num font-semibold text-[#1A1A24]">NISN: {reg.nisn || '-'}</p>
            <p className="text-[#1A1A24]">
              {reg.birth_place}, {reg.birth_date} ({reg.gender === 'L' ? 'Laki-laki' : reg.gender === 'P' ? 'Perempuan' : reg.gender})
            </p>
          </div>
          <div>
            <p className="text-[#636675]">Asal Provinsi &amp; Kota/Kabupaten</p>
            <p className="font-semibold text-[#1A1A24]">{reg.province}</p>
            <p className="text-[#1A1A24]">
              {reg.city}
              {reg.district ? `, Kec. ${reg.district}` : ''}
            </p>
          </div>
          <div className="md:col-span-2">
            <p className="text-[#636675]">Alamat Domisili</p>
            <p className="text-[#1A1A24]">{reg.address}</p>
          </div>
          <div>
            <p className="text-[#636675]">Sekolah / Kampus &amp; Jenjang</p>
            <p className="font-semibold text-[#1A1A24]">{reg.school_or_institution}</p>
            <p className="text-[#1A1A24]">
              {reg.education_level}
              {reg.school_grade ? ` · Kelas/Smt ${reg.school_grade}` : ''}
              {reg.school_major ? ` · ${reg.school_major}` : ''}
              {reg.education_year ? ` · Angkatan ${reg.education_year}` : ''}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-[#E4E6EC] space-y-2">
            <p className="font-bold text-[#1A1A24]">Ketertarikan Program Budaya &amp; Pengetahuan DPBI</p>
            <p className="text-[#4B4E5C]">
              <strong>Program Pilihan:</strong> {featuredList.length > 0 ? featuredList.join(', ') : '-'}
            </p>
            {answerMap.dpbiKnowledge && (
              <p className="text-[#4B4E5C]">
                <strong>Pemahaman DPBI:</strong> {answerMap.dpbiKnowledge}
              </p>
            )}
            <p className="text-[#4B4E5C]">
              <strong>Kesiapan Seleksi &amp; Karantina:</strong> {reg.availability_status || answerMap.availabilityStatus || '-'}
            </p>
            <p className="text-[#4B4E5C]">
              <strong>Persetujuan Orang Tua/Wali (&lt;18 th):</strong>{' '}
              {reg.guardian_consent_required
                ? `${reg.guardian_name || '-'} (${reg.guardian_phone || '-'}) — ${reg.guardian_consent_accepted ? 'Disetujui' : 'Belum lengkap'}`
                : 'Tidak wajib (>=18 tahun)'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-[#E4E6EC] space-y-2">
            <p className="font-bold text-[#1A1A24]">Pengalaman, Prestasi, Bakat &amp; Rencana Kontribusi</p>
            <p className="text-[#4B4E5C]">
              <strong>Organisasi:</strong> {reg.org_experience || '-'}{' '}
              {answerMap.orgDetails ? `— ${answerMap.orgDetails}` : ''}
            </p>
            <p className="text-[#4B4E5C]">
              <strong>Prestasi:</strong> {reg.achievements || '-'}{' '}
              {answerMap.achievementDetails ? `— ${answerMap.achievementDetails}` : ''}
            </p>
            <p className="text-[#4B4E5C]">
              <strong>Minat &amp; Bakat:</strong> {reg.talents || '-'}
            </p>
            <p className="text-[#4B4E5C]">
              <strong>Rencana Kontribusi:</strong> {reg.contribution_plan || '-'}
            </p>
            <p className="text-[#4B4E5C]">
              <strong>Motivasi Utama:</strong> {reg.motivation}
            </p>
          </div>
        </div>
      </div>

      {/* Document Verification + Built-in Inline Previewer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
          <div>
            <h3 className="font-display text-lg font-bold text-[#1A1A24]">Pemeriksaan Berkas &amp; Riwayat Versi</h3>
            <p className="text-xs text-[#636675]">
              Periksa setiap berkas persyaratan. Menandai "Minta Revisi" hanya membuka kunci unggah ulang untuk berkas terkait.
            </p>
          </div>

          <div className="space-y-3">
            {detail.docRequirements.map((reqItem: any) => {
              const doc = detail.docs.find((d: any) => d.requirement_id === reqItem.id);
              const versions = (detail.documentVersions || []).filter(
                (v: any) => (v.requirement_id ?? v.requirementId) === reqItem.id
              );
              return (
                <div key={reqItem.id} className="border border-[#E4E6EC] rounded-xl p-4 bg-[#FDFBF7] space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#1A1A24]">
                        {reqItem.name}{' '}
                        <span className="text-[11px] font-normal text-[#636675]">
                          ({reqItem.is_required ? 'Wajib' : 'Opsional'})
                        </span>
                      </p>
                      {doc ? (
                        <p className="text-[#4B4E5C] mt-0.5">
                          <span className="font-mono-num">{doc.original_filename}</span> ·{' '}
                          {Math.round((doc.file_size_bytes || 0) / 1024)} KB · Status:{' '}
                          <strong
                            className={
                              doc.verification_status === 'approved'
                                ? 'text-emerald-700'
                                : doc.verification_status === 'needs_revision'
                                  ? 'text-amber-700'
                                  : doc.verification_status === 'rejected'
                                    ? 'text-red-700'
                                    : 'text-[#1A1A24]'
                            }
                          >
                            {doc.verification_status}
                          </strong>
                        </p>
                      ) : (
                        <p className="text-amber-700 font-semibold mt-0.5">Belum diunggah oleh peserta.</p>
                      )}
                    </div>

                    {doc && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => loadInlinePreview(doc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-lg hover:bg-[#FDF5E6] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Pratinjau
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadWithAuth(`/api/admin/documents/${doc.id}/view`, doc.original_filename, 'staff')
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-lg cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Unduh
                        </button>
                      </div>
                    )}
                  </div>

                  {doc && canReviewDocs && (
                    <div className="pt-2 border-t border-[#E4E6EC] space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        <select
                          aria-label={`Template catatan ${reqItem.name}`}
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              setDocNotes((prev) => ({ ...prev, [doc.id]: e.target.value }));
                            }
                          }}
                          className="px-2.5 py-1.5 text-[11px] bg-white border border-[#E4E6EC] rounded-lg max-w-full"
                        >
                          <option value="">-- Pilih Template Alasan Revisi --</option>
                          {REVISION_TEMPLATES.map((tpl, i) => (
                            <option key={i} value={tpl}>
                              {tpl}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder={doc.revision_note || 'Catatan verifikator (wajib diisi jika meminta revisi)...'}
                          value={docNotes[doc.id] ?? doc.revision_note ?? ''}
                          onChange={(e) => setDocNotes((prev) => ({ ...prev, [doc.id]: e.target.value }))}
                          className="flex-1 min-w-[200px] px-3 py-1.5 bg-white border border-[#E4E6EC] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => handleReviewDoc(doc.id, 'approved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Sah
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewDoc(doc.id, 'needs_revision')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-amber-600 text-white font-semibold rounded-lg cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Revisi
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewDoc(doc.id, 'rejected')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-700 text-white font-semibold rounded-lg cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Tolak
                        </button>
                      </div>
                    </div>
                  )}

                  {versions.length > 0 && (
                    <div className="pt-1.5 text-[11px] text-[#636675] space-y-0.5">
                      <p className="font-semibold flex items-center gap-1">
                        <History className="w-3 h-3" /> Riwayat Unggahan ({versions.length} versi):
                      </p>
                      {versions.slice(0, 3).map((v: any) => (
                        <p key={v.id}>
                          v{v.version_number ?? v.versionNumber} · {v.original_filename ?? v.originalFilename} (
                          {v.verification_status ?? v.verificationStatus}) ·{' '}
                          {String(v.uploaded_at ?? v.uploadedAt ?? '').slice(0, 16)}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Built-in Inline Previewer Pane */}
        <div className="lg:col-span-5 bg-white border border-[#E4E6EC] rounded-2xl p-5 space-y-3 shadow-sm flex flex-col">
          <div className="flex items-center justify-between border-b border-[#E4E6EC] pb-3">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#B8860B]" />
              <h3 className="font-display text-base font-bold text-[#1A1A24]">Pratinjau Dokumen Bawaan</h3>
            </div>
            {previewDoc && (
              <span className="font-mono-num text-[11px] text-[#636675] truncate max-w-[180px]">
                {previewDoc.original_filename}
              </span>
            )}
          </div>

          {!previewDoc ? (
            <div className="flex-1 min-h-[340px] flex flex-col items-center justify-center text-center p-6 bg-[#FDFBF7] border border-dashed border-[#E4E6EC] rounded-xl text-xs text-[#636675]">
              <Eye className="w-8 h-8 text-[#D4A017] mb-2" />
              <p className="font-semibold text-[#1A1A24]">Pilih tombol "Pratinjau" pada dokumen di sebelah kiri</p>
              <p className="mt-1">Gambar JPG/PNG/WEBP dan dokumen PDF dapat dilihat langsung tanpa berpindah tab.</p>
            </div>
          ) : previewLoading ? (
            <div className="flex-1 min-h-[340px] flex items-center justify-center text-xs text-[#636675]">
              Memuat berkas aman dari brankas dokumen...
            </div>
          ) : previewError ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">{previewError}</div>
          ) : previewUrl ? (
            <div className="flex-1 flex flex-col space-y-2">
              {String(previewDoc.mime_type || '').startsWith('image/') ? (
                <div className="bg-[#1A1A24] rounded-xl overflow-hidden flex items-center justify-center p-2 max-h-[460px]">
                  <img src={previewUrl} alt={previewDoc.original_filename} className="max-h-[440px] object-contain rounded" />
                </div>
              ) : (
                <iframe
                  title={`Pratinjau ${previewDoc.original_filename}`}
                  src={previewUrl}
                  className="w-full h-[460px] rounded-xl border border-[#E4E6EC] bg-white"
                />
              )}
              <button
                type="button"
                onClick={() => downloadWithAuth(`/api/admin/documents/${previewDoc.id}/view`, previewDoc.original_filename, 'staff')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1A1A24] bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh Salinan Berkas
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* Administrative Final Decision */}
      {canReviewDocs && (
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[#B8860B]" />
            <h3 className="font-display text-lg font-bold text-[#1A1A24]">Keputusan Akhir Tahap Administrasi</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <select
              aria-label="Keputusan Administrasi"
              value={verifyDecision}
              onChange={(e) => setVerifyDecision(e.target.value as any)}
              className="px-3 py-2.5 border border-[#E4E6EC] rounded-xl bg-white font-semibold"
            >
              <option value="lolos">1. Disetujui (Lolos &amp; Aktifkan Akun)</option>
              <option value="perlu_perbaikan">2. Perlu Perbaikan Berkas</option>
              <option value="tidak_lolos">3. Tidak Memenuhi Persyaratan</option>
            </select>
            <input
              type="text"
              placeholder="Catatan resmi verifikator untuk peserta..."
              value={verifyNote}
              onChange={(e) => setVerifyNote(e.target.value)}
              className="sm:col-span-2 px-3 py-2.5 border border-[#E4E6EC] rounded-xl"
            />
          </div>
          {verifyDecision === 'perlu_perbaikan' && (
            <div className="max-w-xs text-xs">
              <label className="block font-semibold text-[#1A1A24] mb-1">Tenggat Batas Perbaikan</label>
              <input
                type="date"
                value={revisionDeadline}
                onChange={(e) => setRevisionDeadline(e.target.value)}
                className="w-full px-3 py-2 border border-[#E4E6EC] rounded-xl"
              />
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={savingDecision}
              onClick={async () => {
                setSavingDecision(true);
                try {
                  await apiFetch(`/api/admin/registrations/${reg.id}/verify-admin`, {
                    method: 'POST',
                    authScope: 'staff',
                    body: JSON.stringify({
                      decision: verifyDecision,
                      note: verifyNote,
                      revisionDeadline,
                    }),
                  });
                  onAction(`Keputusan administrasi (${verifyDecision}) disimpan & notifikasi peserta diproses.`);
                  await onRefresh();
                } finally {
                  setSavingDecision(false);
                }
              }}
              className="px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer transition-colors"
            >
              {savingDecision ? 'Menyimpan...' : 'Simpan Keputusan Verifikasi'}
            </button>
          </div>
        </div>
      )}

      {/* Change Requests & Quick Link to Support Chat */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 shadow-sm">
          <h3 className="font-display text-lg font-bold text-[#1A1A24]">
            Permohonan Koreksi Data ({detail.changeRequests?.length || 0})
          </h3>
          {(!detail.changeRequests || detail.changeRequests.length === 0) ? (
            <p className="text-xs text-[#636675]">Tidak ada permohonan koreksi data dari peserta ini.</p>
          ) : (
            <div className="space-y-3 text-xs">
              {detail.changeRequests.map((cr: any) => (
                <div key={cr.id} className="p-3.5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1A1A24]">Kolom: {cr.field_key}</span>
                    <span className="uppercase font-bold text-[#B8860B]">{cr.status}</span>
                  </div>
                  <p className="text-[#4B4E5C]">
                    Lama: <span className="line-through">{cr.current_value || '-'}</span> → Baru:{' '}
                    <strong className="text-[#1A1A24]">{cr.requested_value}</strong>
                  </p>
                  <p className="text-[#636675]">Alasan: {cr.reason}</p>
                  {cr.status === 'menunggu' && canManageReg && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder="Catatan panitia (opsional)"
                        value={crNotes[cr.id] || ''}
                        onChange={(e) => setCrNotes((p) => ({ ...p, [cr.id]: e.target.value }))}
                        className="flex-1 px-2.5 py-1.5 bg-white border border-[#E4E6EC] rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/change-requests/${cr.id}/resolve`, {
                            method: 'POST',
                            authScope: 'staff',
                            body: JSON.stringify({ status: 'disetujui', adminNote: crNotes[cr.id] || '' }),
                          });
                          onAction('Permohonan koreksi data disetujui & biodata diperbarui.');
                          await onRefresh();
                        }}
                        className="px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
                      >
                        Setujui
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/change-requests/${cr.id}/resolve`, {
                            method: 'POST',
                            authScope: 'staff',
                            body: JSON.stringify({ status: 'ditolak', adminNote: crNotes[cr.id] || 'Data tidak sesuai dokumen.' }),
                          });
                          onAction('Permohonan koreksi data ditolak.');
                          await onRefresh();
                        }}
                        className="px-3 py-1.5 bg-red-700 text-white font-semibold rounded-lg cursor-pointer"
                      >
                        Tolak
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 shadow-sm">
          <h3 className="font-display text-lg font-bold text-[#1A1A24]">
            Riwayat Audit &amp; Percakapan Bantuan
          </h3>
          {detail.supportConversations && detail.supportConversations.length > 0 && (
            <div className="space-y-2 pb-2 border-b border-[#E4E6EC]">
              {detail.supportConversations.map((c: any) => (
                <div key={c.id} className="p-3 bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#1A1A24]">{c.subject}</p>
                    <p className="text-[#6E4F2A]">
                      {c.category} · Status: {c.status}
                    </p>
                  </div>
                  {onOpenSupportChat && (
                    <button
                      type="button"
                      onClick={() => onOpenSupportChat(c.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#1A1A24] text-white font-semibold rounded-lg cursor-pointer shrink-0"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Buka Chat
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="divide-y divide-[#E4E6EC] max-h-56 overflow-y-auto text-xs">
            {(detail.auditHistory || []).map((a: any) => (
              <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[#1A1A24]">{a.action}</span>
                  <span className="text-[#636675] ml-1.5">oleh {a.actor_name}</span>
                </div>
                <span className="font-mono-num text-[#636675] shrink-0 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {String(a.created_at || '').slice(0, 16)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
