import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  EyeOff,
  FileCheck2,
  HelpCircle,
  History,
  Lock,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, setParticipantToken } from '../api/client';
import { INDONESIA_PROVINCES, REGENCIES_BY_PROVINCE } from '../lib/indonesiaRegions';
import {
  calculateAgeOnDate,
  isConditionMet,
  requiresGuardianConsent,
  validateNisn,
  validatePasswordStrength,
} from '../lib/selectionEngine';
import type { DocumentRequirement, DocumentVersionItem, FeaturedProgramItem, FormFieldConfig, ProgramItem } from '../types';
import type { AppRoute } from './Navbar';
import { useToast } from './ToastContext';

interface RegistrationFlowProps {
  programSlug: string;
  initialPhase?: 'form' | 'documents';
  onNavigate: (route: AppRoute) => void;
  onAuthChanged?: () => void;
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
  4: 'Pengalaman & Program',
  5: 'Persetujuan & Akun',
  6: 'Review Ringkasan',
};

const DEFAULT_FEATURED_PROGRAM_TITLES = [
  'Behind The Culture',
  'Sedapnya Warisanku',
  'Budaya Masuk Sekolah',
];

const QUICK_FAQS = [
  {
    q: 'Apakah saya bisa menyimpan formulir sebagai draf terlebih dahulu?',
    a: 'Ya. Sistem menyimpan progres secara otomatis setiap beberapa detik dan Anda dapat menekan tombol Simpan Draf kapan saja.',
  },
  {
    q: 'Bagaimana format NISN yang diterima?',
    a: 'NISN wajib terdiri dari tepat 10 digit angka sesuai data Dapodik / kartu pelajar Anda.',
  },
  {
    q: 'Mengapa sertifikat prestasi menjadi wajib?',
    a: 'Apabila Anda memilih memiliki prestasi pada Langkah 4, daftar kelengkapan berkas akan menandai Sertifikat Pendukung sebagai dokumen wajib.',
  },
];

export function RegistrationFlow({ programSlug, initialPhase = 'form', onNavigate, onAuthChanged }: RegistrationFlowProps) {
  const { pushToast } = useToast();
  const [phase, setPhase] = useState<'form' | 'documents' | 'submitted'>(initialPhase);
  const [program, setProgram] = useState<ProgramItem | null>(null);
  const [fields, setFields] = useState<FormFieldConfig[]>([]);
  const [docRequirements, setDocRequirements] = useState<DocumentRequirement[]>([]);
  const [featuredProgramsList, setFeaturedProgramsList] = useState<string[]>(DEFAULT_FEATURED_PROGRAM_TITLES);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [faqDrawerOpen, setFaqDrawerOpen] = useState(false);

  // Authenticated pre-existing account (if registered via /daftar-akun or logged in)
  const [loggedInUser, setLoggedInUser] = useState<{ fullName: string; email: string } | null>(null);

  // Phase A State
  const [step, setStep] = useState(1);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [selectedFeaturedPrograms, setSelectedFeaturedPrograms] = useState<string[]>([]);
  const [dpbiKnowledge, setDpbiKnowledge] = useState('Ya, pernah mengenal DPBI');
  const [orgDetails, setOrgDetails] = useState({ hasOrg: 'Tidak', orgName: '', orgRole: '', orgPeriod: '' });
  const [achievementDetails, setAchievementDetails] = useState({
    hasAchievement: 'Tidak',
    title: '',
    level: 'Nasional',
    year: '2026',
    organizer: '',
  });
  const [availabilityStatus, setAvailabilityStatus] = useState<'Siap dan Sanggup' | 'Belum Tentu' | 'Tidak Siap'>(
    'Siap dan Sanggup'
  );
  const [customCityMode, setCustomCityMode] = useState(false);

  const [portalPassword, setPortalPassword] = useState('');
  const [portalPasswordConfirm, setPortalPasswordConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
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
  const [draftUpdatedAt, setDraftUpdatedAt] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftConflictMsg, setDraftConflictMsg] = useState<string | null>(null);
  const [restoredDraftNotice, setRestoredDraftNotice] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const skipNextAutosave = useRef(true);

  // Phase B State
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
  const [documentVersions, setDocumentVersions] = useState<DocumentVersionItem[]>([]);
  const [openHistoryReqId, setOpenHistoryReqId] = useState<number | null>(null);
  const [uploadingReqId, setUploadingReqId] = useState<number | null>(null);
  const [showSummaryModal, setShowSummaryModal] = useState(false);
  const [submittingFinal, setSubmittingFinal] = useState(false);
  const [copiedReg, setCopiedReg] = useState(false);

  useEffect(() => {
    setPhase(initialPhase);
  }, [initialPhase]);

  useEffect(() => {
    if (!isDirty || phase !== 'form') return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty, phase]);

  const refreshParticipantDocs = async () => {
    const me = await apiFetch<any>('/api/participant/me', { authScope: 'participant' });
    if (!me.participant) {
      setLoggedInUser(me.user || null);
      if (me.user) {
        setAnswers((prev) => ({
          ...prev,
          fullName: prev.fullName || me.user.fullName || '',
          email: prev.email || me.user.email || '',
        }));
      }
      setPhase('form');
      return;
    }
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
    setUploadedDocs(me.uploadedDocs || []);
    setDocumentVersions(me.documentVersions || []);
    if (me.participant.isLocked && me.participant.adminStatus !== 'perlu_perbaikan') {
      setPhase('submitted');
    } else {
      setPhase('documents');
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        if (initialPhase === 'documents') {
          await refreshParticipantDocs();
        } else {
          const [progData, overviewData, meData] = await Promise.all([
            apiFetch<{ program: ProgramItem; fields: FormFieldConfig[]; docRequirements: DocumentRequirement[] }>(
              `/api/public/programs/${encodeURIComponent(programSlug)}`
            ),
            apiFetch<{ featuredPrograms?: FeaturedProgramItem[] }>('/api/public/overview').catch(() => ({ featuredPrograms: [] })),
            apiFetch<any>('/api/participant/me', { authScope: 'participant' }).catch(() => null),
          ]);
          if (!active) return;

          setProgram(progData.program);
          setFields(progData.fields);
          setDocRequirements(progData.docRequirements);
          if (overviewData?.featuredPrograms?.length) {
            setFeaturedProgramsList(overviewData.featuredPrograms.map((fp) => fp.title));
          }

          if (meData?.participant) {
            // User already registered this batch — route seamlessly to documents/portal
            await refreshParticipantDocs();
            return;
          }
          if (meData?.user) {
            setLoggedInUser({ fullName: meData.user.fullName, email: meData.user.email });
            setAnswers((prev) => ({
              ...prev,
              fullName: prev.fullName || meData.user.fullName || '',
              email: prev.email || meData.user.email || '',
            }));
          }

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
                setAnswers((prev) => ({
                  ...draft.answers,
                  ...(meData?.user ? { fullName: draft.answers.fullName || meData.user.fullName, email: meData.user.email } : {}),
                }));
                setStep(Math.max(1, Math.min(6, Number(draft.stepNumber || 1))));
                setGuardianName(draft.guardianName || '');
                setGuardianPhone(draft.guardianPhone || '');
                setGuardianConsentAccepted(Boolean(draft.guardianConsentAccepted));
                setDraftToken(draft.draftToken);
                setDraftUpdatedAt(draft.updatedAt);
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

  const saveDraftNow = async (manual = false) => {
    setDraftSaving(true);
    try {
      const mergedAnswers = {
        ...answers,
        featuredPrograms: selectedFeaturedPrograms.join(', '),
        dpbiKnowledge,
        availabilityStatus,
      };
      const res = await apiFetch<{ ok: boolean; draftToken: string; updatedAt: string; savedAt: string }>('/api/public/register/draft', {
        method: 'POST',
        body: JSON.stringify({
          draftToken,
          programSlug,
          stepNumber: step,
          answers: mergedAnswers,
          guardianName,
          guardianPhone,
          guardianConsentAccepted,
          expectedUpdatedAt: manual ? undefined : draftUpdatedAt || undefined,
        }),
      });
      if (res.draftToken) {
        setDraftToken(res.draftToken);
        localStorage.setItem(draftStorageKey, res.draftToken);
        setDraftUpdatedAt(res.updatedAt);
        setDraftSavedAt(res.savedAt);
        setDraftConflictMsg(null);
      }
      if (manual) {
        setIsDirty(false);
        pushToast('success', 'Draf formulir berhasil disimpan ke server.');
      }
    } catch (err: any) {
      if (err?.status === 409) {
        setDraftConflictMsg('Draf diperbarui di tab/perangkat lain. Muat ulang draf terbaru atau lanjutkan menimpa dengan Simpan Draf.');
      }
    } finally {
      setDraftSaving(false);
    }
  };

  useEffect(() => {
    if (phase !== 'form' || loading || skipNextAutosave.current) return;
    const hasContent =
      Object.values(answers).some((v) => String(v || '').trim().length > 0) ||
      Boolean(guardianName.trim()) ||
      Boolean(guardianPhone.trim());
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      saveDraftNow(false);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [answers, step, guardianName, guardianPhone, guardianConsentAccepted, selectedFeaturedPrograms, dpbiKnowledge, availabilityStatus]);

  const handleResetDraft = () => {
    try {
      localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    setDraftToken(null);
    setDraftUpdatedAt(null);
    setDraftSavedAt(null);
    setRestoredDraftNotice(false);
    setDraftConflictMsg(null);
    setAnswers(loggedInUser ? { fullName: loggedInUser.fullName, email: loggedInUser.email } : {});
    setSelectedFeaturedPrograms([]);
    setGuardianName('');
    setGuardianPhone('');
    setGuardianConsentAccepted(false);
    setPortalPassword('');
    setPortalPasswordConfirm('');
    setFieldErrors({});
    setStep(1);
  };

  const formStepsCount = Math.max(5, ...fields.map((f) => f.stepNumber));
  const reviewStepNumber = formStepsCount + 1;
  const totalSteps = reviewStepNumber;
  const stepFields = fields.filter((f) => f.stepNumber === step && isConditionMet(f.condition, answers));
  const computedAge = calculateAgeOnDate(answers.birthDate || '');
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
    if (targetStep === 3) {
      const nisnVal = answers.nisn || '';
      if (nisnVal) {
        const nisnRes = validateNisn(nisnVal);
        if (!nisnRes.valid) errs.nisn = nisnRes.message || 'NISN harus 10 digit angka.';
      }
    }
    if (targetStep === 4) {
      if (selectedFeaturedPrograms.length === 0) {
        errs._featuredPrograms = 'Pilih minimal 1 program budaya unggulan yang Anda minati.';
      }
      if (orgDetails.hasOrg === 'Ya' && !orgDetails.orgName.trim()) {
        errs._orgName = 'Tuliskan nama organisasi / ekstrakurikuler Anda.';
      }
      if (achievementDetails.hasAchievement === 'Ya' && !achievementDetails.title.trim()) {
        errs._achTitle = 'Tuliskan judul prestasi yang pernah diraih.';
      }
    }
    if (targetStep === formStepsCount) {
      if (!loggedInUser) {
        const pwStrength = validatePasswordStrength(portalPassword, {
          email: answers.email,
          fullName: answers.fullName,
        });
        if (!pwStrength.valid) {
          errs._portalPassword = pwStrength.errors[0];
        }
        if (portalPassword !== portalPasswordConfirm) {
          errs._portalPasswordConfirm = 'Konfirmasi kata sandi tidak cocok.';
        }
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
      const orgSummary =
        orgDetails.hasOrg === 'Ya'
          ? `${orgDetails.orgName} — ${orgDetails.orgRole || 'Anggota'} (${orgDetails.orgPeriod || '-'})`
          : answers.orgExperience || 'Belum ada';
      const achSummary =
        achievementDetails.hasAchievement === 'Ya'
          ? `${achievementDetails.title} (${achievementDetails.level}, ${achievementDetails.year}) — ${achievementDetails.organizer}`
          : answers.achievements || '';

      const res = await apiFetch<{
        token: string;
        registrationNumber: string;
        verificationCode: string;
      }>('/api/public/register', {
        method: 'POST',
        authScope: loggedInUser ? 'participant' : 'none',
        body: JSON.stringify({
          programSlug: program.slug,
          answers: {
            ...answers,
            orgExperience: orgSummary,
            achievements: achSummary,
            featuredPrograms: selectedFeaturedPrograms.join(', '),
            dpbiKnowledge,
            hasAchievement: achievementDetails.hasAchievement,
            availabilityStatus,
          },
          nisn: answers.nisn || '',
          featuredPrograms: selectedFeaturedPrograms,
          dpbiKnowledge,
          orgDetails,
          achievementDetails,
          availabilityStatus,
          portalPassword: loggedInUser ? undefined : portalPassword,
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
      setIsDirty(false);
      setParticipantToken(res.token);
      onAuthChanged?.();
      pushToast('success', `Formulir terkirim! Nomor Registrasi Anda: ${res.registrationNumber}`);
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
      const res = await apiFetch<{ ok: boolean; versionNumber: number }>(`/api/participant/documents/${reqId}`, {
        method: 'POST',
        authScope: 'participant',
        body: formData,
      });
      pushToast('success', `Berkas diunggah (Versi #${res.versionNumber}).`);
      await refreshParticipantDocs();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengunggah dokumen.';
      setError(msg);
      pushToast('error', msg);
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
      pushToast('info', 'Berkas dihapus dari daftar kelengkapan.');
      await refreshParticipantDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus dokumen.');
    }
  };

  const handleFinalSubmitDocuments = async () => {
    setSubmittingFinal(true);
    setError(null);
    try {
      await apiFetch('/api/participant/submit-documents', {
        method: 'POST',
        authScope: 'participant',
      });
      setShowSummaryModal(false);
      pushToast('success', 'Seluruh berkas telah dikirim untuk verifikasi panitia.');
      await refreshParticipantDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim berkas untuk verifikasi.');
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

  // PHASE C / LOCKED CONFIRMATION
  if (phase === 'submitted' && registrationInfo) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 pb-24">
        <div className="glass-card rounded-2xl p-6 sm:p-10 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-[#B8860B]">Berkas Terkunci &amp; Diterima</p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-1">
              Menunggu Verifikasi Administrasi
            </h1>
            <p className="text-sm text-[#4A4A5E] mt-2 max-w-xl mx-auto leading-relaxed">
              Biodata dan seluruh berkas persyaratan Anda telah masuk ke antrean Tim Verifikator ADMISSION DPBI. Anda dapat mengunduh Kartu Peserta Digital dan memantau lini masa 6 fase di Portal Peserta.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-5">
            <div>
              <p className="text-xs text-[#6B6B7F]">Nomor Registrasi Resmi</p>
              <p className="font-mono-num text-lg font-bold text-[#1A1A24] mt-0.5">{registrationInfo.registrationNumber}</p>
            </div>
            <div>
              <p className="text-xs text-[#6B6B7F]">Kode Verifikasi Hasil Seleksi</p>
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
              className="px-5 py-3 text-sm font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-xl hover:bg-[#FDFBF7] cursor-pointer"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </div>
    );
  }

  // PHASE B: SEPARATE DOCUMENT UPLOAD CHECKLIST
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
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6 pb-24">
        <div className="bg-[#1A1A24] text-white rounded-2xl p-6 sm:p-8 border-b-4 border-[#D4A017] shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#F5D98F]">
                Tahap Pelengkapan Berkas · Terpisah dari Formulir
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1">Unggah &amp; Kelengkapan Berkas</h1>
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

        {registrationInfo.adminStatus === 'perlu_perbaikan' && (
          <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-950 space-y-1">
            <p className="font-bold">Mode Perbaikan Terbatas Aktif</p>
            <p>Hanya dokumen yang ditandai <strong>Perlu Perbaikan</strong> oleh panitia yang dibuka untuk diunggah ulang. Dokumen lain yang telah disetujui tetap terkunci aman.</p>
          </div>
        )}

        {error && (
          <div role="alert" className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {docRequirements.map((req) => {
            const uploaded = reqMap.get(req.id);
            const versions = documentVersions.filter((v) => v.requirementId === req.id);
            const isUploading = uploadingReqId === req.id;
            const canModify =
              !registrationInfo.isLocked ||
              (registrationInfo.adminStatus === 'perlu_perbaikan' &&
                (!uploaded || uploaded.verification_status === 'needs_revision' || uploaded.verification_status === 'rejected'));

            return (
              <div key={req.id} className="glass-card rounded-2xl p-5 sm:p-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={req.isRequired ? 'font-bold text-red-700' : 'font-semibold text-[#6B6B7F]'}>
                        {req.isRequired ? 'Wajib' : 'Opsional'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num text-[#6B6B7F]">
                        Format: {req.allowedFormats.join(', ').toUpperCase()} · Maks {req.maxSizeMb} MB
                      </span>
                      {versions.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => setOpenHistoryReqId(openHistoryReqId === req.id ? null : req.id)}
                            className="inline-flex items-center gap-1 font-semibold text-[#B8860B] hover:underline cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            Riwayat Versi ({versions.length})
                          </button>
                        </>
                      )}
                    </div>
                    <h2 className="text-base font-bold text-[#1A1A24]">{req.name}</h2>
                    <p className="text-xs sm:text-sm text-[#4A4A5E]">{req.description}</p>
                    {req.instructions && <p className="text-xs text-[#6B6B7F] leading-relaxed">Petunjuk: {req.instructions}</p>}
                  </div>

                  <div className="flex flex-col items-stretch sm:items-end gap-2 shrink-0">
                    {uploaded ? (
                      <div className="text-xs text-left sm:text-right space-y-1.5">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <FileCheck2 className="w-4 h-4" />
                          <span className="max-w-[210px] truncate">{uploaded.original_filename}</span>
                        </div>
                        <p className="text-[11px] text-[#6B6B7F] font-mono-num">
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-lg hover:bg-[#FDFBF7] cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Lihat
                          </button>
                          {canModify ? (
                            <>
                              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-lg hover:bg-[#FDFBF7] cursor-pointer">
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
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Hapus
                              </button>
                            </>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#6B6B7F]">
                              <Lock className="w-3 h-3" /> Terkunci
                            </span>
                          )}
                        </div>
                      </div>
                    ) : canModify ? (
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
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-[#6B6B7F]">
                        <Lock className="w-3.5 h-3.5" /> Terkunci
                      </span>
                    )}
                  </div>
                </div>

                {openHistoryReqId === req.id && versions.length > 0 && (
                  <div className="pt-3 border-t border-[#E4E6EC] text-xs space-y-1.5">
                    <p className="font-bold text-[#1A1A24]">Riwayat Versi Unggahan:</p>
                    {versions.map((v) => (
                      <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 bg-[#FDFBF7] px-3 py-2 rounded-lg border border-[#E4E6EC]">
                        <span>
                          <strong className="font-mono-num">v{v.versionNumber}</strong> · {v.originalFilename}
                        </span>
                        <span className="text-[#6B6B7F] font-mono-num">
                          {v.verificationStatus} · {v.uploadedAt?.slice(0, 16)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="glass-card rounded-2xl p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs sm:text-sm text-[#4A4A5E]">
            Progres dokumen tersimpan otomatis. Pastikan seluruh berkas wajib telah terunggah sebelum mengirim untuk verifikasi.
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/portal')}
              className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-xl hover:bg-[#FDFBF7] cursor-pointer"
            >
              Simpan &amp; ke Portal
            </button>
            <button
              type="button"
              disabled={!allRequiredReady}
              onClick={() => setShowSummaryModal(true)}
              className="px-5 py-2.5 text-xs sm:text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white disabled:opacity-45 rounded-xl transition-colors cursor-pointer"
            >
              Kirim Berkas untuk Verifikasi
            </button>
          </div>
        </div>

        {showSummaryModal && (
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 border border-[#E4E6EC] shadow-xl">
              <div className="flex items-center gap-2 text-[#1A1A24]">
                <Lock className="w-5 h-5 text-[#D4A017]" />
                <h2 className="font-display text-xl font-bold">Konfirmasi Pengiriman Berkas</h2>
              </div>
              <p className="text-xs text-[#4A4A5E] leading-relaxed">
                Setelah dikirim, biodata dan berkas akan dikunci dari perubahan biasa dan masuk ke antrean pemeriksaan Tim Verifikator DPBI.
              </p>
              <div className="bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4 text-xs space-y-1.5">
                <p><span className="font-semibold">Nama:</span> {registrationInfo.fullName}</p>
                <p><span className="font-semibold">No. Registrasi:</span> {registrationInfo.registrationNumber}</p>
                <p><span className="font-semibold">Provinsi:</span> {registrationInfo.province}</p>
                <p><span className="font-semibold">Berkas Terunggah:</span> {uploadedDocs.length} dokumen</p>
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSummaryModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#4A4A5E] border border-[#E4E6EC] rounded-xl cursor-pointer"
                >
                  Periksa Kembali
                </button>
                <button
                  type="button"
                  disabled={submittingFinal}
                  onClick={handleFinalSubmitDocuments}
                  className="px-5 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
                >
                  {submittingFinal ? 'Mengirim...' : 'Konfirmasi & Kirim Berkas'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // PHASE A: 6-STEP MULTI-STEP REGISTRATION WIZARD
  const stepsArray = Array.from({ length: totalSteps }, (_, idx) => idx + 1);
  const selectedProv = answers.province || '';
  const cityOptions = REGENCIES_BY_PROVINCE[selectedProv] || [];

  const updateAnswer = (key: string, value: string) => {
    setIsDirty(true);
    setAnswers((prev) => ({ ...prev, [key]: value }));
  };

  const incompleteStepsCount = Array.from({ length: formStepsCount }, (_, i) => i + 1).filter(
    (s) => Object.keys(validateFieldsForStep(s)).length > 0
  ).length;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6 pb-24">
      <div className="glass-card rounded-2xl p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-10 h-10 object-contain" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B8860B]">
                {loggedInUser ? `Akun Terhubung: ${loggedInUser.email}` : 'Pendaftaran Langsung · Tanpa Pra-Registrasi Akun'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1A24] mt-0.5">
                {program?.name || 'Formulir Pendaftaran DPBI'}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setFaqDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/40 rounded-lg cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              FAQ Cepat
            </button>
            <div className="text-xs text-[#6B6B7F] flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5 text-[#B8860B]" />
              <span>
                {draftSaving
                  ? 'Menyimpan...'
                  : draftSavedAt
                    ? `Tersimpan (${draftSavedAt.slice(11, 16)})`
                    : 'Autosave aktif'}
              </span>
            </div>
          </div>
        </div>

        {faqDrawerOpen && (
          <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#1A1A24]">Bantuan Cepat Pengisian Formulir</span>
              <button type="button" onClick={() => setFaqDrawerOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {QUICK_FAQS.map((fq, idx) => (
              <div key={idx}>
                <p className="font-semibold text-[#6E4F2A]">{fq.q}</p>
                <p className="text-[#4A4A5E] mt-0.5">{fq.a}</p>
              </div>
            ))}
          </div>
        )}

        {draftConflictMsg && (
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
            <span>{draftConflictMsg}</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-bold underline cursor-pointer"
            >
              Muat Versi Terbaru
            </button>
          </div>
        )}

        {restoredDraftNotice && (
          <div className="p-3.5 bg-[#FDF5E6] border border-[#D4A017]/35 rounded-xl flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E4F2A]">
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
        <div className="pt-2 grid grid-cols-3 sm:grid-cols-6 gap-2">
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
              <p className={`text-[11px] mt-1.5 leading-tight ${step === s ? 'text-[#1A1A24] font-bold' : 'text-[#6B6B7F]'}`}>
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

      <form onSubmit={handleSubmitInitialForm} className="glass-card rounded-2xl p-6 sm:p-8 space-y-5">
        {step < reviewStepNumber ? (
          <>
            {stepFields.map((field) => {
              const val = answers[field.fieldKey] || '';
              const errMsg = fieldErrors[field.fieldKey];

              // Special Field: Province Dropdown (38 Official Provinces)
              if (field.fieldKey === 'province') {
                return (
                  <div key={field.id}>
                    <label htmlFor={`field-${field.fieldKey}`} className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                      {field.label} {field.isRequired && <span className="text-red-600">*</span>}
                    </label>
                    <select
                      id={`field-${field.fieldKey}`}
                      value={val}
                      onChange={(e) => {
                        updateAnswer('province', e.target.value);
                        updateAnswer('city', '');
                        setCustomCityMode(false);
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                    >
                      <option value="">-- Pilih Provinsi (38 Provinsi Resmi) --</option>
                      {INDONESIA_PROVINCES.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </select>
                    {errMsg && <p className="text-xs text-red-600 mt-1">{errMsg}</p>}
                  </div>
                );
              }

              // Special Field: Cascading City / Kabupaten
              if (field.fieldKey === 'city') {
                return (
                  <div key={field.id}>
                    <label htmlFor={`field-${field.fieldKey}`} className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                      {field.label} {field.isRequired && <span className="text-red-600">*</span>}
                    </label>
                    {cityOptions.length > 0 && !customCityMode ? (
                      <div className="space-y-2">
                        <select
                          id={`field-${field.fieldKey}`}
                          value={val}
                          onChange={(e) => {
                            if (e.target.value === '__CUSTOM__') {
                              setCustomCityMode(true);
                              updateAnswer('city', '');
                            } else {
                              updateAnswer('city', e.target.value);
                            }
                          }}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                        >
                          <option value="">-- Pilih Kabupaten / Kota --</option>
                          {cityOptions.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                          <option value="__CUSTOM__">Kabupaten/Kota lainnya (ketik manual)</option>
                        </select>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <input
                          id={`field-${field.fieldKey}`}
                          type="text"
                          value={val}
                          placeholder={selectedProv ? `Ketik Kabupaten/Kota di ${selectedProv}` : 'Pilih Provinsi terlebih dahulu'}
                          onChange={(e) => updateAnswer('city', e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                        />
                        {cityOptions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setCustomCityMode(false)}
                            className="text-xs font-semibold text-[#B8860B] hover:underline cursor-pointer"
                          >
                            Pilih dari daftar {selectedProv}
                          </button>
                        )}
                      </div>
                    )}
                    {errMsg && <p className="text-xs text-red-600 mt-1">{errMsg}</p>}
                  </div>
                );
              }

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
                      onChange={(e) => updateAnswer(field.fieldKey, e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                    />
                  ) : field.fieldType === 'select' ? (
                    <select
                      id={`field-${field.fieldKey}`}
                      value={val}
                      onChange={(e) => updateAnswer(field.fieldKey, e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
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
                            onChange={(e) => updateAnswer(field.fieldKey, e.target.value)}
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
                        onChange={(e) => updateAnswer(field.fieldKey, e.target.checked ? 'true' : '')}
                        className="mt-1 accent-[#1A1A24]"
                      />
                      <span className="text-sm text-[#1A1A24] leading-relaxed">{field.label}</span>
                    </label>
                  ) : (
                    <input
                      id={`field-${field.fieldKey}`}
                      type={field.fieldType === 'phone' ? 'tel' : field.fieldType}
                      value={val}
                      readOnly={Boolean(loggedInUser && field.fieldKey === 'email')}
                      placeholder={field.placeholder}
                      onChange={(e) => updateAnswer(field.fieldKey, e.target.value)}
                      className={`w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017] ${
                        loggedInUser && field.fieldKey === 'email' ? 'bg-[#FDFBF7] text-[#4A4A5E]' : 'bg-white'
                      }`}
                    />
                  )}

                  {field.fieldKey === 'birthDate' && computedAge !== null && (
                    <p className="text-xs font-semibold text-[#6E4F2A] mt-1 font-mono-num">
                      Usia terhitung otomatis: {computedAge} tahun {under18 ? '(Di bawah 18 tahun — wajib persetujuan wali di Langkah 5)' : ''}
                    </p>
                  )}

                  {field.helpText && <p className="text-xs text-[#6B6B7F] mt-1">{field.helpText}</p>}
                  {errMsg && <p className="text-xs text-red-600 mt-1">{errMsg}</p>}
                </div>
              );
            })}

            {/* Step 3 Extra: 10-digit NISN Validation */}
            {step === 3 && (
              <div className="pt-2 border-t border-[#E4E6EC]">
                <label htmlFor="field-nisn" className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                  NISN (Nomor Induk Siswa Nasional — 10 Digit)
                </label>
                <input
                  id="field-nisn"
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={answers.nisn || ''}
                  onChange={(e) => updateAnswer('nisn', e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="Contoh: 0081234567 (kosongkan jika mahasiswa tanpa NISN)"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-num bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                />
                {fieldErrors.nisn && <p className="text-xs text-red-600 mt-1">{fieldErrors.nisn}</p>}
              </div>
            )}

            {/* Step 4 Extra: Cultural Featured Programs, DPBI Familiarity, Conditional Org & Achievement, Availability */}
            {step === 4 && (
              <div className="pt-4 border-t border-[#E4E6EC] space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-[#1A1A24] mb-2">
                    Minat Program Budaya Unggulan DPBI <span className="text-red-600">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {featuredProgramsList.map((progTitle) => {
                      const checked = selectedFeaturedPrograms.includes(progTitle);
                      return (
                        <label
                          key={progTitle}
                          className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                            checked ? 'bg-[#FDF5E6] border-[#D4A017] text-[#6E4F2A]' : 'bg-white border-[#E4E6EC] text-[#1A1A24]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setIsDirty(true);
                              setSelectedFeaturedPrograms((prev) =>
                                e.target.checked ? [...prev, progTitle] : prev.filter((x) => x !== progTitle)
                              );
                            }}
                            className="accent-[#1A1A24]"
                          />
                          <span>{progTitle}</span>
                        </label>
                      );
                    })}
                  </div>
                  {fieldErrors._featuredPrograms && <p className="text-xs text-red-600 mt-1">{fieldErrors._featuredPrograms}</p>}
                </div>

                <div>
                  <label className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                    Apakah Anda pernah mengenal DPBI sebelumnya?
                  </label>
                  <select
                    value={dpbiKnowledge}
                    onChange={(e) => setDpbiKnowledge(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                  >
                    <option value="Ya, pernah mengenal DPBI">Ya, pernah mengenal melalui media sosial / sekolah</option>
                    <option value="Pernah mendengar dari alumni atau rekan">Pernah mendengar dari alumni atau rekan</option>
                    <option value="Baru pertama kali mengetahui DPBI">Baru pertama kali mengetahui DPBI</option>
                  </select>
                </div>

                {/* Conditional Organization */}
                <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1A1A24]">Apakah memiliki pengalaman organisasi / ekstrakurikuler?</span>
                    <div className="flex gap-3 text-xs">
                      {['Ya', 'Tidak'].map((opt) => (
                        <label key={opt} className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                          <input
                            type="radio"
                            name="hasOrg"
                            checked={orgDetails.hasOrg === opt}
                            onChange={() => setOrgDetails((o) => ({ ...o, hasOrg: opt }))}
                            className="accent-[#1A1A24]"
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  </div>
                  {orgDetails.hasOrg === 'Ya' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        placeholder="Nama Organisasi *"
                        value={orgDetails.orgName}
                        onChange={(e) => setOrgDetails((o) => ({ ...o, orgName: e.target.value }))}
                        className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="Jabatan / Peran"
                        value={orgDetails.orgRole}
                        onChange={(e) => setOrgDetails((o) => ({ ...o, orgRole: e.target.value }))}
                        className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="Periode (cth: 2025-2026)"
                        value={orgDetails.orgPeriod}
                        onChange={(e) => setOrgDetails((o) => ({ ...o, orgPeriod: e.target.value }))}
                        className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-lg"
                      />
                      {fieldErrors._orgName && <p className="text-xs text-red-600 sm:col-span-3">{fieldErrors._orgName}</p>}
                    </div>
                  )}
                </div>

                {/* Conditional Achievement */}
                <div className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#1A1A24]">Apakah memiliki prestasi / penghargaan akademik atau budaya?</span>
                    <div className="flex gap-3 text-xs">
                      {['Ya', 'Tidak'].map((opt) => (
                        <label key={opt} className="inline-flex items-center gap-1.5 cursor-pointer font-semibold">
                          <input
                            type="radio"
                            name="hasAch"
                            checked={achievementDetails.hasAchievement === opt}
                            onChange={() => setAchievementDetails((a) => ({ ...a, hasAchievement: opt }))}
                            className="accent-[#1A1A24]"
                          />
                          {opt}
                        </label>
                      ))}
                    </div>
                  </div>
                  {achievementDetails.hasAchievement === 'Ya' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        placeholder="Nama Kejuaraan / Penghargaan *"
                        value={achievementDetails.title}
                        onChange={(e) => setAchievementDetails((a) => ({ ...a, title: e.target.value }))}
                        className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-lg"
                      />
                      <select
                        value={achievementDetails.level}
                        onChange={(e) => setAchievementDetails((a) => ({ ...a, level: e.target.value }))}
                        className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-lg"
                      >
                        <option value="Kabupaten/Kota">Tingkat Kabupaten/Kota</option>
                        <option value="Provinsi">Tingkat Provinsi</option>
                        <option value="Nasional">Tingkat Nasional</option>
                        <option value="Internasional">Tingkat Internasional</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Tahun (cth: 2026)"
                        value={achievementDetails.year}
                        onChange={(e) => setAchievementDetails((a) => ({ ...a, year: e.target.value }))}
                        className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-lg"
                      />
                      <input
                        type="text"
                        placeholder="Penyelenggara"
                        value={achievementDetails.organizer}
                        onChange={(e) => setAchievementDetails((a) => ({ ...a, organizer: e.target.value }))}
                        className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-lg"
                      />
                      <p className="text-[11px] text-[#6E4F2A] sm:col-span-2">
                        Catatan: Sertifikat Pendukung akan ditandai wajib pada tahap Kelengkapan Berkas setelah formulir dikirim.
                      </p>
                      {fieldErrors._achTitle && <p className="text-xs text-red-600 sm:col-span-2">{fieldErrors._achTitle}</p>}
                    </div>
                  )}
                </div>

                {/* Availability Commitment */}
                <div>
                  <label className="block text-sm font-semibold text-[#1A1A24] mb-2">
                    Kesiapan mengikuti rangkaian seleksi &amp; masa tugas delegasi
                  </label>
                  <div className="flex flex-wrap gap-3">
                    {(['Siap dan Sanggup', 'Belum Tentu', 'Tidak Siap'] as const).map((opt) => (
                      <label
                        key={opt}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                          availabilityStatus === opt ? 'bg-[#FDF5E6] border-[#D4A017] text-[#6E4F2A]' : 'bg-white border-[#E4E6EC]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="availabilityStatus"
                          className="mr-2 accent-[#1A1A24]"
                          checked={availabilityStatus === opt}
                          onChange={() => setAvailabilityStatus(opt)}
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                  {availabilityStatus !== 'Siap dan Sanggup' && (
                    <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Seluruh tahapan pembinaan dan tugas keprotokolan membutuhkan komitmen kehadiran peserta terpilih. Pastikan ketersediaan jadwal Anda sebelum melanjutkan.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Step 5 Extra: Guardian Consent (<18) & Account Password (12-char) */}
            {step === formStepsCount && (
              <div className="pt-4 border-t border-[#E4E6EC] space-y-5">
                {under18 && (
                  <div className="p-4 bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-[#6E4F2A]">
                        Perlindungan Peserta di Bawah 18 Tahun — Persetujuan Orang Tua / Wali
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigate('/persetujuan-orang-tua')}
                        className="text-[11px] font-bold text-[#B8860B] underline cursor-pointer"
                      >
                        Baca Pedoman Wali
                      </button>
                    </div>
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

                {loggedInUser ? (
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900">
                    Pendaftaran akan otomatis terhubung dengan akun aktif Anda (<strong>{loggedInUser.email}</strong>). Anda tidak perlu membuat kata sandi baru.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="portalPassword" className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                        Buat Kata Sandi Portal (Min. 12 Karakter) <span className="text-red-600">*</span>
                      </label>
                      <div className="relative">
                        <input
                          id="portalPassword"
                          type={showPw ? 'text' : 'password'}
                          value={portalPassword}
                          onChange={(e) => setPortalPassword(e.target.value)}
                          placeholder="Min. 12 huruf besar, kecil & angka"
                          className="w-full pl-3.5 pr-10 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPw((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6B6B7F] cursor-pointer"
                        >
                          {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {fieldErrors._portalPassword && <p className="text-xs text-red-600 mt-1">{fieldErrors._portalPassword}</p>}
                    </div>
                    <div>
                      <label htmlFor="portalPasswordConfirm" className="block text-sm font-semibold text-[#1A1A24] mb-1.5">
                        Ulangi Kata Sandi Portal <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="portalPasswordConfirm"
                        type={showPw ? 'text' : 'password'}
                        value={portalPasswordConfirm}
                        onChange={(e) => setPortalPasswordConfirm(e.target.value)}
                        placeholder="Ketik ulang kata sandi"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#E4E6EC] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#D4A017]"
                      />
                      {fieldErrors._portalPasswordConfirm && (
                        <p className="text-xs text-red-600 mt-1">{fieldErrors._portalPasswordConfirm}</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* STEP 6: REVIEW RINGKASAN DATA SEBELUM KIRIM */
          <div className="space-y-5">
            <div className="flex items-start gap-3 p-4 bg-[#FDF5E6] border border-[#D4A017]/35 rounded-xl">
              <ClipboardCheck className="w-5 h-5 text-[#B8860B] shrink-0 mt-0.5" />
              <div className="text-xs text-[#6E4F2A] leading-relaxed">
                <p className="font-bold text-[#1A1A24]">Periksa Ringkasan Data Pendaftaran Anda</p>
                <p>Pastikan seluruh biodata, NISN, domisili, dan pilihan program budaya sudah akurat sebelum melanjutkan ke checklist unggah berkas.</p>
              </div>
            </div>

            {incompleteStepsCount > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 font-semibold">
                Perhatian: Terdapat {incompleteStepsCount} bagian yang masih memiliki kolom wajib belum terisi atau perlu perbaikan.
              </div>
            )}

            {Array.from({ length: formStepsCount }, (_, i) => i + 1).map((sNum) => {
              const sFields = fields.filter((f) => f.stepNumber === sNum && isConditionMet(f.condition, answers));
              return (
                <div key={sNum} className="border border-[#E4E6EC] rounded-xl overflow-hidden bg-white">
                  <div className="bg-[#FDFBF7] px-4 py-2.5 border-b border-[#E4E6EC] flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1A1A24]">
                      Bagian {sNum}: {STEP_LABELS[sNum]}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStep(sNum)}
                      className="text-xs font-bold text-[#B8860B] hover:underline cursor-pointer"
                    >
                      Ubah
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
                          <span className="text-[#6B6B7F] font-medium sm:max-w-[45%]">{f.label}</span>
                          <span className="text-[#1A1A24] font-semibold sm:text-right break-words sm:max-w-[52%]">{displayVal}</span>
                        </div>
                      );
                    })}
                    {sNum === 3 && (
                      <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                        <span className="text-[#6B6B7F] font-medium">NISN (10 Digit)</span>
                        <span className="text-[#1A1A24] font-mono-num font-semibold">{answers.nisn || '-'}</span>
                      </div>
                    )}
                    {sNum === 4 && (
                      <>
                        <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                          <span className="text-[#6B6B7F] font-medium">Program Budaya Unggulan</span>
                          <span className="text-[#1A1A24] font-semibold sm:text-right">{selectedFeaturedPrograms.join(', ') || '-'}</span>
                        </div>
                        <div className="py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1">
                          <span className="text-[#6B6B7F] font-medium">Kesiapan Mengikuti Seleksi</span>
                          <span className="text-[#1A1A24] font-semibold sm:text-right">{availabilityStatus}</span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {under18 && (
              <div className="border border-[#E4E6EC] rounded-xl p-4 bg-[#FDFBF7] text-xs space-y-1">
                <p className="font-bold text-[#1A1A24]">Persetujuan Orang Tua / Wali (Peserta &lt;18 Tahun)</p>
                <p className="text-[#4A4A5E]">
                  Wali: <strong>{guardianName || '-'}</strong> ({guardianPhone || '-'}) · Status:{' '}
                  {guardianConsentAccepted ? 'Disetujui' : 'Belum'}
                </p>
              </div>
            )}
          </div>
        )}

        <div className="pt-4 border-t border-[#E4E6EC] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {step > 1 && (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-xl hover:bg-[#FDFBF7] cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Kembali
              </button>
            )}
            <button
              type="button"
              onClick={() => saveDraftNow(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#6E4F2A] bg-[#FDF5E6] border border-[#D4A017]/40 rounded-xl hover:bg-[#F5E7C4] cursor-pointer"
            >
              <Save className="w-4 h-4" />
              Simpan Draf
            </button>
          </div>

          {step < totalSteps ? (
            <button
              key="btn-step-next"
              type="button"
              onClick={() => {
                if (validateCurrentStep()) {
                  setError(null);
                  setStep((s) => s + 1);
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              <span>{step === formStepsCount ? 'Tinjau Ringkasan' : 'Lanjutkan'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              key="btn-step-submit"
              type="submit"
              disabled={submittingForm}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-white bg-[#1A1A24] hover:bg-[#2D2D3D] border border-[#D4A017]/50 rounded-xl transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-[#D4A017]" />
              <span>{submittingForm ? 'Mengirim Formulir...' : 'Kirim Formulir & Lanjut Berkas'}</span>
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
