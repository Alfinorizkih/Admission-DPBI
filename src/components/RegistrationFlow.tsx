import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileCheck2,
  Lock,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, setParticipantToken } from '../api/client';
import { isConditionMet, requiresGuardianConsent } from '../lib/selectionEngine';
import type { DocumentRequirement, FormFieldConfig, ProgramItem } from '../types';
import type { AppRoute } from './Navbar';

interface RegistrationFlowProps {
  programSlug: string;
  initialPhase?: 'form' | 'documents';
  onNavigate: (route: AppRoute) => void;
}

interface ParticipantDocUpload {
  id: number;
  requirement_id: number;
  original_filename: string;
  mime_type: string;
  file_size_bytes: number;
  verification_status: string;
  revision_note: string | null;
}

const STEP_LABELS: Record<number, string> = {
  1: 'Identitas Diri',
  2: 'Domisili',
  3: 'Pendidikan',
  4: 'Pengalaman & Gagasan',
  5: 'Persetujuan & Akun',
  6: 'Review Ringkasan',
};

export function RegistrationFlow({ programSlug, initialPhase = 'form', onNavigate }: RegistrationFlowProps) {
  const [phase, setPhase] = useState<'form' | 'documents' | 'submitted'>(initialPhase);
  const [program, setProgram] = useState<ProgramItem | null>(null);
  const [fields, setFields] = useState<FormFieldConfig[]>([]);
  const [docRequirements, setDocRequirements] = useState<DocumentRequirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Tahap A state + Draft autosave
  const [step, setStep] = useState(1);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [portalPassword, setPortalPassword] = useState('');
  const [portalPasswordConfirm, setPortalPasswordConfirm] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianConsentAccepted, setGuardianConsentAccepted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submittingForm, setSubmittingForm] = useState(false);

  const draftStorageKey = `dpbi_reg_draft_${programSlug}`;
  const [draftToken, setDraftToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(draftStorageKey);
    } catch {
      return null;
    }
  });
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draftSaving, setDraftSaving] = useState(false);
  const [restoredDraftNotice, setRestoredDraftNotice] = useState(false);
  const skipNextAutosave = useRef(true);

  // Tahap B state
  const [registrationInfo, setRegistrationInfo] = useState<{
    registrationNumber: string;
    verificationCode: string;
    fullName: string;
    email: string;
    province: string;
    schoolOrInstitution: string;
    guardianConsentRequired: boolean;
    adminStatus: string;
    isLocked: boolean;
  } | null>(null);
  const [uploadedDocs, setUploadedDocs] = useState<ParticipantDocUpload[]>([]);
  const [uploadingReqId, setUploadingReqId] = useState<number | null>(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [submittingFinal, setSubmittingFinal] = useState(false);
  const [copiedReg, setCopiedReg] = useState(false);

  useEffect(() => {
    setPhase(initialPhase);
  }, [initialPhase]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        if (initialPhase === 'documents') {
          await refreshParticipantDocs();
        } else {
          const data = await apiFetch<{
            program: ProgramItem;
            fields: FormFieldConfig[];
            docRequirements: DocumentRequirement[];
          }>(`/api/public/programs/${encodeURIComponent(programSlug)}`);
          if (!active) return;
          setProgram(data.program);
          setFields(data.fields);
          setDocRequirements(data.docRequirements);

          const savedToken = localStorage.getItem(draftStorageKey);
          if (savedToken) {
            try {
              const draft = await apiFetch<{
                draftToken: string;
                stepNumber: number;
                answers: Record<string, string>;
                guardianName: string;
                guardianPhone: string;
                guardianConsentAccepted: boolean;
                updatedAt: string;
              }>(`/api/public/register/draft/${encodeURIComponent(savedToken)}`);
              if (!active) return;
              if (draft && Object.keys(draft.answers || {}).length > 0) {
                setAnswers(draft.answers || {});
                setStep(Math.max(1, Math.min(6, Number(draft.stepNumber || 1))));
                setGuardianName(draft.guardianName || '');
                setGuardianPhone(draft.guardianPhone || '');
                setGuardianConsentAccepted(Boolean(draft.guardianConsentAccepted));
                setDraftToken(draft.draftToken);
                setDraftSavedAt(draft.updatedAt);
                setRestoredDraftNotice(true);
              }
            } catch {
              localStorage.removeItem(draftStorageKey);
              setDraftToken(null);
            }
          }
          skipNextAutosave.current = false;
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat formulir pendaftaran.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [programSlug, initialPhase]);

  // Debounced autosave draft when answers / step / guardian fields change
  useEffect(() => {
    if (phase !== 'form' || loading || skipNextAutosave.current) return;
    const hasContent =
      Object.values(answers).some((v) => String(v || '').trim().length > 0) ||
      Boolean(guardianName.trim()) ||
      Boolean(guardianPhone.trim());
    if (!hasContent) return;

    const timer = window.setTimeout(async () => {
      setDraftSaving(true);
      try {
        const res = await apiFetch<{ ok: boolean; draftToken: string; savedAt: string }>('/api/public/register/draft', {
          method: 'POST',
          body: JSON.stringify({
            draftToken,
            programSlug,
            stepNumber: step,
            answers,
            guardianName,
            guardianPhone,
            guardianConsentAccepted,
          }),
        });
        if (res.draftToken) {
          setDraftToken(res.draftToken);
          localStorage.setItem(draftStorageKey, res.draftToken);
          setDraftSavedAt(res.savedAt);
        }
      } catch {
        // Silent background draft save
      } finally {
        setDraftSaving(false);
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [answers, step, guardianName, guardianPhone, guardianConsentAccepted, phase, loading, programSlug, draftToken, draftStorageKey]);

  const handleResetDraft = () => {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    setDraftToken(null);
    setDraftSavedAt(null);
    setRestoredDraftNotice(false);
    setAnswers({});
    setGuardianName('');
    setGuardianPhone('');
    setGuardianConsentAccepted(false);
    setPortalPassword('');
    setPortalPasswordConfirm('');
    setFieldErrors({});
    setStep(1);
  };

  const refreshParticipantDocs = async () => {
    const me = await apiFetch<any>('/api/participant/me', { authScope: 'participant' });
    setRegistrationInfo({
      registrationNumber: me.participant.registrationNumber,
      verificationCode: me.participant.verificationCode,
      fullName: me.participant.fullName,
      email: me.participant.email,
      province: me.participant.province,
      schoolOrInstitution: me.participant.schoolOrInstitution,
      guardianConsentRequired: me.participant.guardianConsentRequired,
      adminStatus: me.participant.adminStatus,
      isLocked: me.participant.isLocked,
    });
    setProgram(me.program);
    setDocRequirements(me.docRequirements);
    setUploadedDocs(me.uploadedDocs);
    if (me.participant.isLocked && me.participant.adminStatus !== 'perlu_perbaikan') {
      setPhase('submitted');
    } else {
      setPhase('documents');
    }
  };

  const formStepsCount = Math.max(1, ...fields.map((f) => f.stepNumber));
  const reviewStepNumber = formStepsCount + 1;
  const totalSteps = reviewStepNumber;
  const stepFields = fields.filter((f) => f.stepNumber === step && isConditionMet(f.condition, answers));
  const under18 = requiresGuardianConsent(answers.birthDate || '');

  const validateFieldsForStep = (targetStep: number) => {
    const errs: Record<string, string> = {};
    const targetFields = fields.filter((f) => f.stepNumber === targetStep && isConditionMet(f.condition, answers));
    for (const f of targetFields) {
      const val = String(answers[f.fieldKey] ?? '').trim();
      if (f.isRequired) {
        if (f.fieldType === 'consent' || f.fieldType === 'checkbox') {
          if (val !== 'true') errs[f.fieldKey] = `${f.label} wajib disetujui.`;
        } else if (!val) {
          errs[f.fieldKey] = `${f.label} wajib diisi.`;
        }
      }
      if (val && f.fieldType === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        errs[f.fieldKey] = 'Format email tidak valid.';
      }
      if (val && f.fieldType === 'phone' && val.replace(/[^0-9+]/g, '').length < 9) {
        errs[f.fieldKey] = 'Nomor WhatsApp minimal 9 digit.';
      }
    }
    if (targetStep === formStepsCount) {
      if (portalPassword.trim().length < 8) {
        errs._portalPassword = 'Kata sandi akses portal minimal 8 karakter.';
      }
      if (portalPassword !== portalPasswordConfirm) {
        errs._portalPasswordConfirm = 'Konfirmasi kata sandi tidak cocok.';
      }
      if (under18) {
        if (!guardianName.trim()) errs._guardianName = 'Nama orang tua/wali wajib diisi.';
        if (!guardianPhone.trim()) errs._guardianPhone = 'Nomor kontak orang tua/wali wajib diisi.';
        if (!guardianConsentAccepted) errs._guardianConsent = 'Persetujuan orang tua/wali wajib dicentang.';
      }
    }
    return errs;
  };

  const validateCurrentStep = () => {
    if (step === reviewStepNumber) return true;
    const errs = validateFieldsForStep(step);
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmitInitialForm = async (e: FormEvent) => {
    e.preventDefault();
    if (!program) return;

    // Validate all form steps before submitting
    for (let s = 1; s <= formStepsCount; s++) {
      const errs = validateFieldsForStep(s);
      if (Object.keys(errs).length > 0) {
        setFieldErrors(errs);
        setStep(s);
        setError(`Periksa kembali kolom wajib pada Langkah ${s}.`);
        return;
      }
    }

    setSubmittingForm(true);
    setError(null);
    try {
      const res = await apiFetch<{
        token: string;
        registrationNumber: string;
        verificationCode: string;
      }>('/api/public/register', {
        method: 'POST',
        body: JSON.stringify({
          programSlug: program.slug,
          answers,
          portalPassword,
          guardianName,
          guardianPhone,
          guardianConsentAccepted,
          draftToken,
        }),
      });
      try {
        localStorage.removeItem(draftStorageKey);
      } catch {
        // ignore
      }
      setDraftToken(null);
      setParticipantToken(res.token);
      await refreshParticipantDocs();
    } catch (err: any) {
      if (err.fieldErrors) setFieldErrors(err.fieldErrors);
      setError(err instanceof Error ? err.message : 'Gagal mengirim formulir pendaftaran.');
    } finally {
      setSubmittingForm(false);
    }
  };

  const handleUploadDoc = async (reqId: number, file: File | null) => {
    if (!file) return;
    setUploadingReqId(reqId);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await apiFetch(`/api/participant/documents/${reqId}`, {
        method: 'POST',
        authScope: 'participant',
        body: formData,
      });
      await refreshParticipantDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah dokumen.');
    } finally {
      setUploadingReqId(null);
    }
  };

  const handleDeleteDoc = async (docId: number) => {
    setError(null);
    try {
      await apiFetch(`/api/participant/documents/${docId}`, {
        method: 'DELETE',
        authScope: 'participant',
      });
      await refreshParticipantDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus dokumen.');
    }
  };

  const handleFinalSubmitApplication = async () => {
    setSubmittingFinal(true);
    setError(null);
    try {
      await apiFetch('/api/participant/submit-application', {
        method: 'POST',
        authScope: 'participant',
      });
      setShowSummaryModal(false);
      await refreshParticipantDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim pengajuan pendaftaran.');
    } finally {
      setSubmittingFinal(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <div className="h-12 bg-[#E4E6EC] rounded-xl animate-pulse" />
        <div className="h-96 bg-[#E4E6EC] rounded-2xl animate-pulse" />
      </div>
    );
  }

  // PHASE C/LOCKED CONFIRMATION
  if (phase === 'submitted' && registrationInfo) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 sm:p-10 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">Pengajuan Terkunci &amp; Diterima</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-1">
              Menunggu Verifikasi Administrasi
            </h1>
            <p className="text-sm text-[#4B4E5C] mt-2 max-w-xl mx-auto leading-relaxed">
              Seluruh biodata dan berkas persyaratan Anda telah kami terima. Tim verifikator akan memeriksa kelengkapan Anda sebelum mengaktifkan akses Seleksi CBT, Video Profil, dan Grup WhatsApp Resmi.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-5">
            <div>
              <p className="text-xs text-[#636675]">Nomor Registrasi Resmi</p>
              <p className="font-mono-num text-lg font-bold text-[#1A1A24] mt-0.5">{registrationInfo.registrationNumber}</p>
            </div>
            <div>
              <p className="text-xs text-[#636675]">Kode Verifikasi Hasil Seleksi</p>
              <p className="font-mono-num text-lg font-bold text-[#B8860B] mt-0.5">{registrationInfo.verificationCode}</p>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/portal')}
              className="px-6 py-3 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              Masuk ke Dashboard Portal Peserta
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="px-5 py-3 text-sm font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl hover:bg-[#FDFBF7] cursor-pointer"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  // PHASE B: LENGKAPI BERKAS PENDAFTARANMU
  if (phase === 'documents' && registrationInfo) {
    const reqMap = new Map(uploadedDocs.map((d) => [d.requirement_id, d]));
    const requiredList = docRequirements.filter((r) => r.isRequired);
    const completedRequired = requiredList.filter((r) => {
      const up = reqMap.get(r.id);
      return up && up.verification_status !== 'needs_revision' && up.verification_status !== 'rejected';
    }).length;
    const allRequiredReady = completedRequired === requiredList.length;
    const progressPercent = requiredList.length > 0 ? Math.round((completedRequired / requiredList.length) * 100) : 100;

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="bg-[#1A1A24] text-white rounded-2xl p-6 sm:p-8 border-b-4 border-[#D4A017] shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#F5D98F]">Tahap B · Kelengkapan Dokumen</p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">Lengkapi Berkas Pendaftaranmu</h1>
              <p className="text-sm text-[#D8DAE3] mt-1">
                {registrationInfo.fullName} · {registrationInfo.province} · {registrationInfo.schoolOrInstitution}
              </p>
            </div>
            <div className="bg-white/10 border border-white/15 rounded-xl p-3.5 text-left sm:text-right shrink-0">
              <p className="text-[11px] uppercase tracking-wider text-[#D8DAE3]">Nomor Registrasi &amp; Kode Hasil</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="font-mono-num font-bold text-base text-[#F5D98F]">{registrationInfo.registrationNumber}</span>
                <span className="text-white/40">/</span>
                <span className="font-mono-num font-semibold text-sm text-white">{registrationInfo.verificationCode}</span>
                <button
                  type="button"
                  aria-label="Salin Nomor Registrasi"
                  onClick={() => {
                    navigator.clipboard?.writeText(
                      `${registrationInfo.registrationNumber} (Kode: ${registrationInfo.verificationCode})`
                    );
                    setCopiedReg(true);
                    setTimeout(() => setCopiedReg(false), 2000);
                  }}
                  className="p-1 text-white/80 hover:text-white cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
              {copiedReg && <p className="text-[11px] text-emerald-300 mt-0.5">Tersalin!</p>}
            </div>
          </div>

          <div className="mt-6">
            <div className="flex items-center justify-between text-xs text-[#D8DAE3] mb-1.5">
              <span>Progres Dokumen Wajib ({completedRequired} / {requiredList.length})</span>
              <span className="font-mono-num font-semibold">{progressPercent}%</span>
            </div>
            <div className="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
              <div className="h-full bg-[#D4A017] transition-all duration-300" style={{ width: `${progressPercent}%` }} />
            </div>
          </div>
        </div>

        {error && (
          <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {docRequirements.map((req) => {
            const uploaded = reqMap.get(req.id);
            const isUploading = uploadingReqId === req.id;
            const canModify =
              !registrationInfo.isLocked ||
              (registrationInfo.adminStatus === 'perlu_perbaikan' && uploaded?.verification_status !== 'approved');

            return (
              <div key={req.id} className="bg-white border border-[#E4E6EC] rounded-2xl p-5 sm:p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={req.isRequired ? 'font-bold text-red-700' : 'font-semibold text-[#636675]'}>
                        {req.isRequired ? 'Wajib' : 'Opsional'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-[#636675]">
                        Format: {req.allowedFormats.join(', ').toUpperCase()} · Maks {req.maxSizeMb} MB
                      </span>
                    </div>
                    <h2 className="text-base font-bold text-[#1A1A24]">{req.name}</h2>
                    <p className="text-xs sm:text-sm text-[#4B4E5C]">{req.description}</p>
                    {req.instructions && (
                      <p className="text-xs text-[#636675] leading-relaxed">Petunjuk: {req.instructions}</p>
                    )}
                  </div>

                  <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                    {uploaded ? (
                      <div className="text-xs text-left sm:text-right space-y-1.5">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <FileCheck2 className="w-4 h-4" />
                          <span className="max-w-[200px] truncate">{uploaded.original_filename}</span>
                        </div>
                        <p className="text-[11px] text-[#636675] font-mono-num">
                          {uploaded.file_size_bytes < 1024 * 1024
                            ? `${Math.max(1, Math.round(uploaded.file_size_bytes / 1024))} KB`
                            : `${(uploaded.file_size_bytes / 1024 / 1024).toFixed(2)} MB`}{' '}
                          ·{' '}
                          {uploaded.verification_status === 'approved'
                            ? 'Disetujui'
                            : uploaded.verification_status === 'needs_revision'
                              ? 'Perlu Perbaikan'
                              : uploaded.verification_status === 'rejected'
                                ? 'Ditolak'
                                : 'Terunggah'}
                        </p>
                        {uploaded.revision_note && (
                          <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                            Catatan revisi: {uploaded.revision_note}
                          </p>
                        )}
                        <div className="flex flex-wrap sm:justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              downloadWithAuth(
                                `/api/participant/documents/${uploaded.id}/view`,
                                uploaded.original_filename,
                                'participant'
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-lg hover:bg-[#FDFBF7] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat
                          </button>
                          {canModify && (
                            <>
                              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-lg hover:bg-[#FDFBF7] cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                Ganti
                                <input
                                  type="file"
                                  className="sr-only"
                                  accept={req.allowedFormats.map((f) => `.${f}`).join(',')}
                                  onChange={(e) => handleUploadDoc(req.id, e.target.files?.[0] || null)}
                                />
                              </label>
                              <button
                                type="button"
                                onClick={() => handleDeleteDoc(uploaded.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Hapus
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <label className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer">
                        <Upload className="w-4 h-4" />
                        <span>{isUploading ? 'Mengunggah...' : 'Unggah Berkas'}</span>
                        <input
                          type="file"
                          disabled={isUploading}
                          className="sr-only"
                          accept={req.allowedFormats.map((f) => `.${f}`).join(',')}
                          onChange={(e) => handleUploadDoc(req.id, e.target.files?.[0] || null)}
                        />
                      </label>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
          <div className="text-xs sm:text-sm text-[#4B4E5C]">
            Progres tersimpan otomatis sebagai draft. Pastikan seluruh dokumen wajib telah diunggah sebelum mengirim pengajuan final.
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/portal')}
              className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl hover:bg-[#FDFBF7] cursor-pointer"
            >
              Simpan Progres &amp; ke Portal
            </button>
            <button
              type="button"
              disabled={!allRequiredReady}
              onClick={() => setShowSummaryModal(true)}
              className="px-5 py-2.5 text-xs sm:text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white disabled:opacity-45 rounded-xl transition-colors cursor-pointer"
            >
              KIRIM PENGAJUAN PENDAFTARAN
            </button>
          </div>
        </div>

        {/* Summary Confirmation Modal */}
        {showSummaryModal && (
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 border border-[#E4E6EC] shadow-xl">
              <div className="flex items-center gap-2 text-[#1A1A24]">
                <Lock className="w-5 h-5 text-[#D4A017]" />
                <h2 className="font-display text-xl font-bold">Konfirmasi Pengajuan Pendaftaran</h2>
              </div>
              <p className="text-xs text-[#4B4E5C] leading-relaxed">
                Setelah dikirim, biodata dan berkas akan dikunci dari perubahan biasa dan masuk ke antrean pemeriksaan panitia.
              </p>
              <div className="bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs space-y-1.5">
                <p><span className="font-semibold">Nama:</span> {registrationInfo.fullName}</p>
                <p><span className="font-semibold">No. Registrasi:</span> {registrationInfo.registrationNumber}</p>
                <p><span className="font-semibold">Provinsi:</span> {registrationInfo.province}</p>
                <p><span className="font-semibold">Dokumen Terunggah:</span> {uploadedDocs.length} berkas</p>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSummaryModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#4B4E5C] border border-[#E4E6EC] rounded-xl cursor-pointer"
                >
                  Periksa Kembali
                </button>
                <button
                  type="button"
                  disabled={submittingFinal}
                  onClick={handleFinalSubmitApplication}
                  className="px-5 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                >
                  {submittingFinal ? 'Mengirim...' : 'Konfirmasi & Kirim Pengajuan'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // PHASE A: MULTI-STEP REGISTRATION FORM WITH AUTOSAVE DRAFT & STEP 6 REVIEW
  const stepsArray = Array.from({ length: totalSteps }, (_, idx) => idx + 1);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-10 h-10 object-contain" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B8860B]">
                Pendaftaran Langsung · Tanpa Pra-Registrasi Akun
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-0.5">
                {program?.name || 'Formulir Pendaftaran DPBI'}
              </h1>
            </div>
          </div>
          <div className="text-xs text-[#636675] flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5 text-[#B8860B]" />
            <span>
              {draftSaving
                ? 'Menyimpan draft...'
                : draftSavedAt
                  ? `Draft tersimpan (${draftSavedAt.slice(11, 16)})`
                  : 'Autosave aktif'}
            </span>
          </div>
        </div>

        <p className="text-sm text-[#4B4E5C] mt-2">
          {program?.batchName} · Nomor Registrasi &amp; akses Portal Peserta dibuat otomatis setelah formulir dikirim.
        </p>

        {restoredDraftNotice && (
          <div className="mt-4 p-3.5 bg-[#FDF5E6] border border-[#D4A017]/35 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E4F2A]">
            <span>Draft formulir sebelumnya dipulihkan secara otomatis agar pengisian Anda dapat dilanjutkan.</span>
            <button
              type="button"
              onClick={handleResetDraft}
              className="inline-flex items-center gap-1 font-bold text-[#1A1A24] hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Mulai Ulang Formulir
            </button>
          </div>
        )}

        {/* Dynamic 6-Step Progress Bar */}
        <div className="mt-6 grid grid-cols-3 sm:grid-cols-6 gap-2">
          {stepsArray.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                if (s < step) setStep(s);
              }}
              className={`text-left ${s < step ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div
                className={`h-2 rounded-full transition-colors ${
                  step > s ? 'bg-[#D4A017]' : step === s ? 'bg-[#1A1A24]' : 'bg-[#E4E6EC]'
                }`}
              />
              <p className={`text-[11px] mt-1.5 leading-tight ${step === s ? 'text-[#1A1A24] font-bold' : 'text-[#636675]'}`}>
                {s}. {STEP_LABELS[s] || `Langkah ${s}`}
              </p>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmitInitialForm} className="bg-white border border-[#E4E6EC] rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm">
        {step < reviewStepNumber ? (
          <>
            {stepFields.map((field) => {
              const val = answers[field.fieldKey] || '';
              const errMsg = fieldErrors[field.fieldKey];

              return (
                <div key={field.id}>
                  {field.fieldType !== 'consent' && (
                    <label htmlFor={`field-${field.fieldKey}`} className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                      {field.label} {field.isRequired && <span className="text-red-600">*</span>}
                    </label>
                  )}

                  {field.fieldType === 'textarea' ? (
                    <textarea
                      id={`field-${field.fieldKey}`}
                      rows={3}
                      value={val}
                      placeholder={field.placeholder}
                      onChange={(e) => setAnswers((p) => ({ ...p, [field.fieldKey]: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                    />
                  ) : field.fieldType === 'select' ? (
                    <select
                      id={`field-${field.fieldKey}`}
                      value={val}
                      onChange={(e) => setAnswers((p) => ({ ...p, [field.fieldKey]: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                    >
                      <option value="">-- Pilih {field.label} --</option>
                      {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : field.fieldType === 'radio' ? (
                    <div className="flex flex-wrap gap-4 pt-1">
                      {(field.options || []).map((opt) => (
                        <label key={opt} className="inline-flex items-center gap-2 text-sm text-[#1A1A24] cursor-pointer">
                          <input
                            type="radio"
                            name={field.fieldKey}
                            value={opt}
                            checked={val === opt}
                            onChange={(e) => setAnswers((p) => ({ ...p, [field.fieldKey]: e.target.value }))}
                            className="accent-[#1A1A24]"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  ) : field.fieldType === 'consent' ? (
                    <label className="flex items-start gap-3 p-3.5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl cursor-pointer">
                      <input
                        id={`field-${field.fieldKey}`}
                        type="checkbox"
                        checked={val === 'true'}
                        onChange={(e) => setAnswers((p) => ({ ...p, [field.fieldKey]: e.target.checked ? 'true' : '' }))}
                        className="mt-1 accent-[#1A1A24]"
                      />
                      <span className="text-sm text-[#1A1A24] leading-relaxed">{field.label}</span>
                    </label>
                  ) : (
                    <input
                      id={`field-${field.fieldKey}`}
                      type={field.fieldType === 'phone' ? 'tel' : field.fieldType}
                      value={val}
                      placeholder={field.placeholder}
                      onChange={(e) => setAnswers((p) => ({ ...p, [field.fieldKey]: e.target.value }))}
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                    />
                  )}

                  {field.helpText && <p className="text-xs text-[#636675] mt-1">{field.helpText}</p>}
                  {errMsg && <p className="text-xs text-red-600 mt-1">{errMsg}</p>}
                </div>
              );
            })}

            {step === formStepsCount && (
              <div className="pt-4 border-t border-[#E4E6EC] space-y-5">
                {under18 && (
                  <div className="p-4 bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl space-y-3">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#6E4F2A]">
                      Perlindungan Peserta di Bawah 18 Tahun — Persetujuan Orang Tua / Wali
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="guardianName" className="block text-xs font-semibold text-[#1A1A24] mb-1">
                          Nama Orang Tua / Wali *
                        </label>
                        <input
                          id="guardianName"
                          type="text"
                          value={guardianName}
                          onChange={(e) => setGuardianName(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-lg"
                        />
                        {fieldErrors._guardianName && <p className="text-xs text-red-600 mt-1">{fieldErrors._guardianName}</p>}
                      </div>
                      <div>
                        <label htmlFor="guardianPhone" className="block text-xs font-semibold text-[#1A1A24] mb-1">
                          Nomor Telepon Wali *
                        </label>
                        <input
                          id="guardianPhone"
                          type="tel"
                          value={guardianPhone}
                          onChange={(e) => setGuardianPhone(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-lg"
                        />
                        {fieldErrors._guardianPhone && <p className="text-xs text-red-600 mt-1">{fieldErrors._guardianPhone}</p>}
                      </div>
                    </div>
                    <label className="flex items-start gap-2.5 text-xs text-[#1A1A24] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={guardianConsentAccepted}
                        onChange={(e) => setGuardianConsentAccepted(e.target.checked)}
                        className="mt-0.5 accent-[#1A1A24]"
                      />
                      <span>Orang tua/wali telah mengetahui dan menyetujui keikutsertaan calon peserta pada seluruh tahapan DPBI.</span>
                    </label>
                    {fieldErrors._guardianConsent && <p className="text-xs text-red-600">{fieldErrors._guardianConsent}</p>}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="portalPassword" className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                      Buat Kata Sandi Portal Peserta <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="portalPassword"
                      type="password"
                      value={portalPassword}
                      onChange={(e) => setPortalPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                    />
                    {fieldErrors._portalPassword && <p className="text-xs text-red-600 mt-1">{fieldErrors._portalPassword}</p>}
                  </div>
                  <div>
                    <label htmlFor="portalPasswordConfirm" className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                      Ulangi Kata Sandi Portal <span className="text-red-600">*</span>
                    </label>
                    <input
                      id="portalPasswordConfirm"
                      type="password"
                      value={portalPasswordConfirm}
                      onChange={(e) => setPortalPasswordConfirm(e.target.value)}
                      placeholder="Ketik ulang kata sandi"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                    />
                    {fieldErrors._portalPasswordConfirm && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors._portalPasswordConfirm}</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        ) : (
          /* STEP 6: REVIEW RINGKASAN DATA SEBELUM KIRIM */
          <div className="space-y-5">
            <div className="flex items-start gap-3 p-4 bg-[#FDF5E6] border border-[#D4A017]/35 rounded-xl">
              <ClipboardCheck className="w-5 h-5 text-[#B8860B] shrink-0 mt-0.5" />
              <div className="text-xs text-[#6E4F2A] leading-relaxed">
                <p className="font-bold text-[#1A1A24]">Periksa Ringkasan Data Pendaftaran</p>
                <p>Pastikan nama lengkap, email, nomor WhatsApp, domisili, dan asal institusi sudah akurat sebelum melanjutkan ke tahap unggah dokumen.</p>
              </div>
            </div>

            {Array.from({ length: formStepsCount }, (_, i) => i + 1).map((sNum) => {
              const sFields = fields.filter((f) => f.stepNumber === sNum && isConditionMet(f.condition, answers));
              return (
                <div key={sNum} className="border border-[#E4E6EC] rounded-xl overflow-hidden">
                  <div className="bg-[#FDFBF7] px-4 py-2.5 border-b border-[#E4E6EC] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1A1A24]">
                      Bagian {sNum}: {STEP_LABELS[sNum]}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep(sNum)}
                      className="text-xs font-semibold text-[#B8860B] hover:underline cursor-pointer"
                    >
                      Ubah Bagian
                    </button>
                  </div>
                  <div className="divide-y divide-[#E4E6EC] px-4 text-xs">
                    {sFields.map((f) => {
                      const val = answers[f.fieldKey];
                      const displayVal =
                        f.fieldType === 'consent'
                          ? val === 'true'
                            ? 'Disetujui'
                            : 'Belum disetujui'
                          : val || '-';
                      return (
                        <div key={f.id} className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                          <span className="text-[#636675] font-medium sm:max-w-[45%]">{f.label}</span>
                          <span className="text-[#1A1A24] font-semibold sm:text-right break-words sm:max-w-[52%]">{displayVal}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {under18 && (
              <div className="border border-[#E4E6EC] rounded-xl p-4 bg-[#FDFBF7] text-xs space-y-1">
                <p className="font-bold text-[#1A1A24]">Persetujuan Orang Tua / Wali (Peserta &lt;18 Tahun)</p>
                <p className="text-[#4B4E5C]">
                  Wali: <strong>{guardianName}</strong> ({guardianPhone}) · Status: {guardianConsentAccepted ? 'Disetujui' : 'Belum'}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-[#E4E6EC] flex items-center justify-between gap-4">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl hover:bg-[#FDFBF7] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Sebelumnya
            </button>
          ) : (
            <div />
          )}

          {step < totalSteps ? (
            <button
              type="button"
              onClick={() => {
                if (validateCurrentStep()) {
                  setError(null);
                  setStep((s) => s + 1);
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              {step === formStepsCount ? 'Tinjau Ringkasan' : 'Lanjutkan'}
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={submittingForm}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
            >
              {submittingForm ? 'Menyimpan Pendaftaran...' : 'Kirim & Lengkapi Berkas'}
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
