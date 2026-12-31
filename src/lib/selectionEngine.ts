import type {
  AdminRoleKey,
  AdminStageStatus,
  CbtParticipationStatus,
  FinalDecision,
  FormCondition,
  FormFieldConfig,
  PermissionKey,
  ResultVisibilityPolicy,
  VideoSubmissionStatus,
} from '../types';

export const ADMIN_ROLE_LABELS: Record<AdminRoleKey, string> = {
  super_admin: 'Super Admin',
  admin_program: 'Admin Program',
  admin_pendaftaran: 'Admin Pendaftaran',
  verifikator_administrasi: 'Verifikator Administrasi',
  tim_cbt: 'Tim CBT',
  penilai_video: 'Penilai Video Profil',
  tim_finalisasi: 'Tim Finalisasi Hasil',
  pengelola_pengumuman: 'Pengelola Pengumuman',
  admin_konten: 'Admin Konten & Media',
  viewer: 'Viewer / Monitoring',
};

export const ROLE_PERMISSIONS: Record<AdminRoleKey, PermissionKey[]> = {
  super_admin: [
    'overview',
    'programs_manage',
    'form_builder',
    'documents_config',
    'participants_read',
    'registration_manage',
    'documents_review',
    'cbt_manage',
    'video_review',
    'video_score',
    'scores_finalize',
    'announcements_manage',
    'result_publication',
    'whatsapp_manage',
    'cms_manage',
    'media_manage',
    'gallery_manage',
    'aspirations_manage',
    'notifications_manage',
    'export_reports',
    'staff_manage',
    'audit_read',
    'integrations_manage',
    'personalia_sync',
    'backup_manage',
  ],
  admin_program: [
    'overview',
    'programs_manage',
    'form_builder',
    'documents_config',
    'participants_read',
    'whatsapp_manage',
    'cms_manage',
    'media_manage',
    'gallery_manage',
    'export_reports',
  ],
  admin_pendaftaran: [
    'overview',
    'participants_read',
    'registration_manage',
    'documents_review',
    'aspirations_manage',
    'notifications_manage',
    'export_reports',
  ],
  verifikator_administrasi: [
    'overview',
    'participants_read',
    'documents_review',
    'export_reports',
  ],
  tim_cbt: [
    'overview',
    'participants_read',
    'cbt_manage',
    'export_reports',
  ],
  penilai_video: [
    'overview',
    'participants_read',
    'video_review',
    'video_score',
    'export_reports',
  ],
  tim_finalisasi: [
    'overview',
    'participants_read',
    'scores_finalize',
    'export_reports',
    'personalia_sync',
  ],
  pengelola_pengumuman: [
    'overview',
    'participants_read',
    'announcements_manage',
    'result_publication',
    'whatsapp_manage',
    'cms_manage',
    'media_manage',
    'gallery_manage',
    'notifications_manage',
  ],
  admin_konten: [
    'overview',
    'cms_manage',
    'media_manage',
    'gallery_manage',
    'announcements_manage',
    'aspirations_manage',
  ],
  viewer: [
    'overview',
    'participants_read',
    'audit_read',
  ],
};

export function hasRolePermission(role: AdminRoleKey, permission: PermissionKey): boolean {
  const perms = ROLE_PERMISSIONS[role];
  return Array.isArray(perms) ? perms.includes(permission) : false;
}

export function formatRegistrationNumber(year: number, sequenceNumber: number): string {
  const padded = String(Math.max(1, Math.floor(sequenceNumber))).padStart(5, '0');
  return `DPBI-${year}-${padded}`;
}

export function calculateAgeOnDate(birthDateIso: string, referenceDate: Date = new Date()): number | null {
  if (!birthDateIso) return null;
  const birth = new Date(`${birthDateIso}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  let age = referenceDate.getUTCFullYear() - birth.getUTCFullYear();
  const m = referenceDate.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && referenceDate.getUTCDate() < birth.getUTCDate())) {
    age -= 1;
  }
  return age;
}

export function requiresGuardianConsent(birthDateIso: string, referenceDate: Date = new Date()): boolean {
  const age = calculateAgeOnDate(birthDateIso, referenceDate);
  if (age === null) return false;
  return age < 18;
}

export function isConditionMet(
  condition: FormCondition | null | undefined,
  answers: Record<string, string>
): boolean {
  if (!condition || !condition.fieldKey) return true;
  const actual = String(answers[condition.fieldKey] ?? '').trim();
  const target = String(condition.value ?? '').trim();
  if (condition.operator === 'equals') return actual.toLowerCase() === target.toLowerCase();
  if (condition.operator === 'not_equals') return actual.toLowerCase() !== target.toLowerCase();
  if (condition.operator === 'contains') return actual.toLowerCase().includes(target.toLowerCase());
  return true;
}

export function validateDynamicFormAnswers(
  fields: FormFieldConfig[],
  answers: Record<string, string>
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  for (const field of fields) {
    if (!isConditionMet(field.condition, answers)) {
      continue;
    }
    const rawVal = String(answers[field.fieldKey] ?? '').trim();
    if (field.isRequired) {
      if (field.fieldType === 'consent' || field.fieldType === 'checkbox') {
        if (rawVal !== 'true' && rawVal !== '1' && rawVal.toLowerCase() !== 'ya') {
          errors[field.fieldKey] = `${field.label} wajib disetujui.`;
          continue;
        }
      } else if (!rawVal) {
        errors[field.fieldKey] = `${field.label} wajib diisi.`;
        continue;
      }
    }
    if (rawVal && field.fieldType === 'email') {
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawVal);
      if (!emailOk) {
        errors[field.fieldKey] = 'Format email tidak valid.';
      }
    }
    if (rawVal && field.fieldType === 'phone') {
      const digits = rawVal.replace(/[^0-9+]/g, '');
      if (digits.length < 9 || digits.length > 16) {
        errors[field.fieldKey] = 'Nomor WhatsApp harus terdiri dari 9–16 digit.';
      }
    }
    if (rawVal && field.validationRegex) {
      try {
        const re = new RegExp(field.validationRegex);
        if (!re.test(rawVal)) {
          errors[field.fieldKey] = `Format ${field.label} tidak sesuai ketentuan.`;
        }
      } catch {
        // Ignore invalid admin regex
      }
    }
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateStageWeights(cbtWeight: number, videoWeight: number): {
  valid: boolean;
  message?: string;
} {
  if (!Number.isFinite(cbtWeight) || !Number.isFinite(videoWeight)) {
    return { valid: false, message: 'Bobot nilai harus berupa angka.' };
  }
  if (cbtWeight < 0 || videoWeight < 0) {
    return { valid: false, message: 'Bobot tidak boleh bernilai negatif.' };
  }
  const sum = Math.round((cbtWeight + videoWeight) * 100) / 100;
  if (sum !== 100) {
    return { valid: false, message: `Total bobot harus tepat 100% (saat ini ${sum}%).` };
  }
  return { valid: true };
}

export interface AccumulatedScoreResult {
  cbtScore: number | null;
  videoScore: number | null;
  cbtWeight: number;
  videoWeight: number;
  weightedCbt: number | null;
  weightedVideo: number | null;
  totalScore: number | null;
  complete: boolean;
}

export function calculateAccumulatedResult(params: {
  cbtScore: number | null | undefined;
  videoScore: number | null | undefined;
  cbtWeight: number;
  videoWeight: number;
}): AccumulatedScoreResult {
  const cbtScore =
    params.cbtScore === null || params.cbtScore === undefined || Number.isNaN(Number(params.cbtScore))
      ? null
      : Math.round(Number(params.cbtScore) * 100) / 100;
  const videoScore =
    params.videoScore === null || params.videoScore === undefined || Number.isNaN(Number(params.videoScore))
      ? null
      : Math.round(Number(params.videoScore) * 100) / 100;

  const weightedCbt =
    cbtScore !== null ? Math.round(((cbtScore * params.cbtWeight) / 100) * 100) / 100 : null;
  const weightedVideo =
    videoScore !== null ? Math.round(((videoScore * params.videoWeight) / 100) * 100) / 100 : null;

  const complete = weightedCbt !== null && weightedVideo !== null;
  const totalScore = complete
    ? Math.round((weightedCbt + weightedVideo) * 100) / 100
    : null;

  return {
    cbtScore,
    videoScore,
    cbtWeight: params.cbtWeight,
    videoWeight: params.videoWeight,
    weightedCbt,
    weightedVideo,
    totalScore,
    complete,
  };
}

export function sanitizePublicResultBreakdown(
  accumulated: AccumulatedScoreResult,
  adminStatus: AdminStageStatus,
  rankOrder: number | null,
  publicNote: string | null,
  policy: ResultVisibilityPolicy
) {
  return {
    adminStatus: policy.showAdminStatus ? adminStatus : null,
    cbtScore: policy.showCbtScore ? accumulated.cbtScore : null,
    videoScore: policy.showVideoScore ? accumulated.videoScore : null,
    cbtWeight: policy.showWeightedBreakdown ? accumulated.cbtWeight : null,
    videoWeight: policy.showWeightedBreakdown ? accumulated.videoWeight : null,
    weightedCbt: policy.showWeightedBreakdown ? accumulated.weightedCbt : null,
    weightedVideo: policy.showWeightedBreakdown ? accumulated.weightedVideo : null,
    totalScore: policy.showTotalScore ? accumulated.totalScore : null,
    rankOrder: policy.showRank ? rankOrder : null,
    publicNote: policy.showPublicNote ? publicNote : null,
    allowDownloadProof: policy.allowDownloadProof,
  };
}

export function computeProvisionalRanking<T extends { id: number; totalScore: number | null }>(
  items: T[]
): Array<T & { provisionalRank: number | null }> {
  const scored = items
    .filter((i) => i.totalScore !== null)
    .slice()
    .sort((a, b) => (b.totalScore ?? 0) - (a.totalScore ?? 0));

  const rankMap = new Map<number, number>();
  scored.forEach((item, idx) => {
    rankMap.set(item.id, idx + 1);
  });

  return items.map((item) => ({
    ...item,
    provisionalRank: rankMap.get(item.id) ?? null,
  }));
}

export interface StageProgressNode {
  key: 'administrasi' | 'cbt' | 'video_profil' | 'kelulusan';
  label: string;
  statusCode: string;
  statusLabel: string;
  unlocked: boolean;
}

export function deriveStageStatuses(params: {
  adminStatus: AdminStageStatus;
  accountActive: boolean;
  cbtParticipationStatus: CbtParticipationStatus;
  cbtPassed: boolean | null;
  videoStatus: VideoSubmissionStatus;
  finalDecision: FinalDecision;
  announcementPublished: boolean;
}): StageProgressNode[] {
  const adminApproved = params.adminStatus === 'lolos' && params.accountActive;

  const adminLabels: Record<AdminStageStatus, string> = {
    draft: 'Melengkapi Berkas',
    menunggu_verifikasi: 'Menunggu Verifikasi',
    perlu_perbaikan: 'Perlu Perbaikan',
    lolos: 'Lolos Administrasi',
    tidak_lolos: 'Tidak Lolos',
  };

  let cbtStatusCode = 'belum_mulai';
  let cbtLabel = 'Belum Dimulai';
  if (!adminApproved) {
    cbtStatusCode = params.adminStatus === 'tidak_lolos' ? 'tidak_lolos' : 'terkunci';
    cbtLabel = params.adminStatus === 'tidak_lolos' ? 'Tidak Dapat Mengikuti' : 'Menunggu Lolos Administrasi';
  } else if (params.cbtParticipationStatus === 'selesai_dinilai') {
    if (params.cbtPassed === true) {
      cbtStatusCode = 'lolos';
      cbtLabel = 'Selesai · Memenuhi Syarat';
    } else if (params.cbtPassed === false) {
      cbtStatusCode = 'tidak_lolos';
      cbtLabel = 'Selesai · Tidak Memenuhi';
    } else {
      cbtStatusCode = 'selesai';
      cbtLabel = 'Nilai Tercatat';
    }
  } else if (params.cbtParticipationStatus === 'tidak_hadir') {
    cbtStatusCode = 'tidak_lolos';
    cbtLabel = 'Tidak Mengikuti Ujian';
  } else {
    cbtStatusCode = 'sedang_berlangsung';
    cbtLabel = 'Tahap Aktif';
  }

  let videoStatusCode = 'belum_mulai';
  let videoLabel = 'Belum Dimulai';
  if (!adminApproved) {
    videoStatusCode = params.adminStatus === 'tidak_lolos' ? 'tidak_lolos' : 'terkunci';
    videoLabel = params.adminStatus === 'tidak_lolos' ? 'Tidak Dapat Mengikuti' : 'Menunggu Lolos Administrasi';
  } else {
    const videoLabels: Record<VideoSubmissionStatus, string> = {
      belum_mengirim: 'Sedang Berlangsung · Belum Mengirim',
      sudah_mengirim: 'Sudah Mengirim',
      menunggu_pemeriksaan: 'Menunggu Pemeriksaan',
      perlu_perbaikan: 'Perlu Perbaikan',
      diterima: 'Diterima & Dinilai',
      tidak_memenuhi_ketentuan: 'Tidak Memenuhi Ketentuan',
    };
    videoStatusCode = params.videoStatus === 'diterima'
      ? 'lolos'
      : params.videoStatus === 'tidak_memenuhi_ketentuan'
        ? 'tidak_lolos'
        : params.videoStatus;
    videoLabel = videoLabels[params.videoStatus];
  }

  let finalCode = 'belum_mulai';
  let finalLabel = 'Belum Diumumkan';
  if (params.announcementPublished && params.finalDecision !== 'belum_ditetapkan') {
    finalCode = params.finalDecision;
    finalLabel = params.finalDecision === 'lulus' ? 'Lulus Seleksi' : 'Tidak Lulus';
  } else if (adminApproved && params.finalDecision !== 'belum_ditetapkan') {
    finalCode = 'menunggu_publikasi';
    finalLabel = 'Menunggu Jadwal Pengumuman';
  }

  return [
    {
      key: 'administrasi',
      label: 'Seleksi Administrasi',
      statusCode: params.adminStatus,
      statusLabel: adminLabels[params.adminStatus],
      unlocked: true,
    },
    {
      key: 'cbt',
      label: 'Seleksi CBT Eksternal',
      statusCode: cbtStatusCode,
      statusLabel: cbtLabel,
      unlocked: adminApproved,
    },
    {
      key: 'video_profil',
      label: 'Seleksi Video Profil',
      statusCode: videoStatusCode,
      statusLabel: videoLabel,
      unlocked: adminApproved,
    },
    {
      key: 'kelulusan',
      label: 'Pengumuman Kelulusan',
      statusCode: finalCode,
      statusLabel: finalLabel,
      unlocked: params.announcementPublished && params.finalDecision !== 'belum_ditetapkan',
    },
  ];
}

const COMMON_WEAK_PASSWORDS = new Set([
  'password1234',
  '123456789012',
  'qwertyuiop12',
  'admin1234567',
  'dpbi20271234',
  'indonesia123',
  'katasandi123',
]);

export interface PasswordValidationResult {
  valid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  strengthLabel: 'Sangat Lemah' | 'Lemah' | 'Cukup' | 'Kuat' | 'Sangat Kuat';
  hasSymbol: boolean;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasDigit: boolean;
    notCommon: boolean;
    notIdentityMatch: boolean;
  };
  errors: string[];
}

export function validatePasswordStrength(
  password: string,
  identity?: { email?: string; fullName?: string }
): PasswordValidationResult {
  const pw = String(password || '');
  const lowerPw = pw.toLowerCase();
  const minLength = pw.length >= 12;
  const hasUpper = /[A-Z]/.test(pw);
  const hasLower = /[a-z]/.test(pw);
  const hasDigit = /[0-9]/.test(pw);
  const hasSymbol = /[^A-Za-z0-9]/.test(pw);
  const notCommon = !COMMON_WEAK_PASSWORDS.has(lowerPw) && !/^(.)\1+$/.test(pw);

  let notIdentityMatch = true;
  if (identity?.email) {
    const emailLocal = identity.email.split('@')[0]?.trim().toLowerCase() || '';
    if (emailLocal.length >= 4 && lowerPw.includes(emailLocal)) {
      notIdentityMatch = false;
    }
    if (lowerPw === identity.email.trim().toLowerCase()) {
      notIdentityMatch = false;
    }
  }
  if (identity?.fullName) {
    const nameTokens = identity.fullName
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    if (nameTokens.some((tok) => lowerPw.includes(tok))) {
      notIdentityMatch = false;
    }
  }

  const errors: string[] = [];
  if (!minLength) errors.push('Kata sandi minimal harus 12 karakter.');
  if (!hasUpper) errors.push('Tambahkan minimal 1 huruf besar (A-Z).');
  if (!hasLower) errors.push('Tambahkan minimal 1 huruf kecil (a-z).');
  if (!hasDigit) errors.push('Tambahkan minimal 1 angka (0-9).');
  if (!notCommon) errors.push('Kata sandi terlalu umum. Pilih kombinasi yang lebih unik.');
  if (!notIdentityMatch) errors.push('Kata sandi tidak boleh mengandung nama atau email Anda.');

  let scoreCount = 0;
  if (minLength) scoreCount += 1;
  if (hasUpper && hasLower) scoreCount += 1;
  if (hasDigit) scoreCount += 1;
  if (hasSymbol || pw.length >= 16) scoreCount += 1;
  const valid = errors.length === 0;
  const score = (valid ? Math.max(3, scoreCount) : Math.min(2, scoreCount)) as 0 | 1 | 2 | 3 | 4;
  const labels: Array<'Sangat Lemah' | 'Lemah' | 'Cukup' | 'Kuat' | 'Sangat Kuat'> = [
    'Sangat Lemah',
    'Lemah',
    'Cukup',
    'Kuat',
    'Sangat Kuat',
  ];

  return {
    valid,
    score,
    strengthLabel: labels[score],
    hasSymbol,
    checks: { minLength, hasUpper, hasLower, hasDigit, notCommon, notIdentityMatch },
    errors,
  };
}

export function validateNisn(nisn: string): { valid: boolean; cleaned: string; message?: string } {
  const cleaned = String(nisn || '').replace(/\s+/g, '').trim();
  if (!cleaned) return { valid: false, cleaned, message: 'NISN wajib diisi.' };
  if (!/^\d{10}$/.test(cleaned)) {
    return { valid: false, cleaned, message: 'NISN harus terdiri dari tepat 10 digit angka.' };
  }
  return { valid: true, cleaned };
}

export interface SixPhaseNode {
  key: 'draf' | 'formulir' | 'berkas' | 'verifikasi' | 'seleksi' | 'pengumuman';
  label: string;
  status: 'selesai' | 'berlangsung' | 'revisi' | 'menunggu';
  updatedAt: string | null;
  description: string;
}

export function deriveSixPhaseTimeline(params: {
  createdAt: string | null;
  submittedAt: string | null;
  docsSubmittedAt: string | null;
  adminStatus: AdminStageStatus;
  accountActive: boolean;
  cbtStatus: CbtParticipationStatus;
  videoStatus: VideoSubmissionStatus;
  finalDecision: FinalDecision;
  announcementPublished: boolean;
  updatedAt?: string | null;
}): SixPhaseNode[] {
  const formSubmitted = Boolean(params.submittedAt);
  const docsSubmitted = Boolean(params.docsSubmittedAt) || (params.adminStatus !== 'draft' && formSubmitted);
  const verifiedDone = params.adminStatus === 'lolos' && params.accountActive;
  const revisionNeeded = params.adminStatus === 'perlu_perbaikan';
  const selectionDone = params.cbtStatus === 'selesai_dinilai' && params.videoStatus === 'diterima';
  const announced = params.announcementPublished && params.finalDecision !== 'belum_ditetapkan';

  return [
    {
      key: 'draf',
      label: 'Draf',
      status: 'selesai',
      updatedAt: params.createdAt,
      description: 'Akun & draf pendaftaran tercatat di ADMISSION DPBI.',
    },
    {
      key: 'formulir',
      label: 'Formulir Terkirim',
      status: formSubmitted ? 'selesai' : 'berlangsung',
      updatedAt: params.submittedAt,
      description: formSubmitted ? 'Biodata utama telah dikirim dan mendapat Nomor Registrasi.' : 'Lengkapi 5 langkah formulir utama.',
    },
    {
      key: 'berkas',
      label: 'Pelengkapan Berkas',
      status: revisionNeeded ? 'revisi' : docsSubmitted ? 'selesai' : formSubmitted ? 'berlangsung' : 'menunggu',
      updatedAt: params.docsSubmittedAt,
      description: revisionNeeded
        ? 'Ada dokumen yang perlu diperbaiki sesuai catatan panitia.'
        : docsSubmitted
          ? 'Seluruh berkas persyaratan telah dikirim untuk diperiksa.'
          : 'Unggah dokumen persyaratan melalui daftar checklist.',
    },
    {
      key: 'verifikasi',
      label: 'Verifikasi',
      status: verifiedDone
        ? 'selesai'
        : revisionNeeded
          ? 'revisi'
          : params.adminStatus === 'tidak_lolos'
            ? 'revisi'
            : docsSubmitted
              ? 'berlangsung'
              : 'menunggu',
      updatedAt: params.updatedAt || null,
      description: verifiedDone
        ? 'Seluruh dokumenmu telah diverifikasi dan dinyatakan valid.'
        : revisionNeeded
          ? 'Menunggu unggah ulang dokumen yang ditandai revisi.'
          : 'Tim Verifikator sedang memeriksa kelengkapan dan keabsahan dokumen.',
    },
    {
      key: 'seleksi',
      label: 'Seleksi',
      status: selectionDone ? 'selesai' : verifiedDone ? 'berlangsung' : 'menunggu',
      updatedAt: params.updatedAt || null,
      description: verifiedDone
        ? 'Tahap CBT dan Video Profil terbuka untuk dikerjakan.'
        : 'Terbuka otomatis setelah verifikasi administrasi disetujui.',
    },
    {
      key: 'pengumuman',
      label: 'Pengumuman',
      status: announced ? 'selesai' : 'menunggu',
      updatedAt: announced ? params.updatedAt || null : null,
      description: announced
        ? 'Keputusan resmi seleksi telah diterbitkan oleh panitia.'
        : 'Pantau jadwal pengumuman resmi melalui dashboard atau /hasil-seleksi.',
    },
  ];
}

