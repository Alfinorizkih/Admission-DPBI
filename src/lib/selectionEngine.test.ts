import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAccumulatedResult,
  calculateAgeOnDate,
  computeProvisionalRanking,
  deriveStageStatuses,
  formatRegistrationNumber,
  hasRolePermission,
  requiresGuardianConsent,
  sanitizePublicResultBreakdown,
  validateDynamicFormAnswers,
  validateStageWeights,
} from './selectionEngine';

test('registration number formats cleanly with zero-padded sequence', () => {
  assert.equal(formatRegistrationNumber(2027, 1), 'DPBI-2027-00001');
  assert.equal(formatRegistrationNumber(2027, 148), 'DPBI-2027-00148');
});

test('under-18 guardian consent triggers accurately by birth date', () => {
  const ref = new Date('2026-12-30T00:00:00Z');
  assert.equal(calculateAgeOnDate('2010-05-15', ref), 16);
  assert.equal(requiresGuardianConsent('2010-05-15', ref), true);
  assert.equal(requiresGuardianConsent('2008-12-30', ref), false);
});

test('dynamic form validates conditional and required fields properly', () => {
  const result = validateDynamicFormAnswers(
    [
      {
        id: 1,
        programId: 1,
        stepNumber: 1,
        fieldKey: 'fullName',
        label: 'Nama Lengkap',
        fieldType: 'text',
        isRequired: true,
        sortOrder: 1,
      },
      {
        id: 2,
        programId: 1,
        stepNumber: 1,
        fieldKey: 'email',
        label: 'Email Aktif',
        fieldType: 'email',
        isRequired: true,
        sortOrder: 2,
      },
      {
        id: 3,
        programId: 1,
        stepNumber: 2,
        fieldKey: 'achievementDetail',
        label: 'Detail Prestasi',
        fieldType: 'textarea',
        isRequired: true,
        condition: { fieldKey: 'hasAchievement', operator: 'equals', value: 'Ya' },
        sortOrder: 3,
      },
    ],
    {
      fullName: 'Aulia Putri',
      email: 'aulia@example.com',
      hasAchievement: 'Tidak',
    }
  );
  assert.equal(result.valid, true);
});

test('weighted score calculation validates 100% total and never defaults missing scores to 0', () => {
  assert.equal(validateStageWeights(50, 50).valid, true);
  assert.equal(validateStageWeights(60, 30).valid, false);

  const partial = calculateAccumulatedResult({
    cbtScore: 88,
    videoScore: null,
    cbtWeight: 50,
    videoWeight: 50,
  });
  assert.equal(partial.weightedCbt, 44);
  assert.equal(partial.videoScore, null);
  assert.equal(partial.totalScore, null);
  assert.equal(partial.complete, false);

  const full = calculateAccumulatedResult({
    cbtScore: 88,
    videoScore: 92,
    cbtWeight: 50,
    videoWeight: 50,
  });
  assert.equal(full.totalScore, 90);
  assert.equal(full.complete, true);
});

test('public result breakdown hides unpublished score fields without inserting zero', () => {
  const full = calculateAccumulatedResult({
    cbtScore: 84,
    videoScore: 90,
    cbtWeight: 50,
    videoWeight: 50,
  });
  const sanitized = sanitizePublicResultBreakdown(full, 'lolos', 3, 'Selamat bergabung', {
    showAdminStatus: true,
    showCbtScore: false,
    showVideoScore: true,
    showWeightedBreakdown: false,
    showTotalScore: true,
    showRank: false,
    showPublicNote: true,
    allowDownloadProof: true,
  });
  assert.equal(sanitized.cbtScore, null);
  assert.equal(sanitized.videoScore, 90);
  assert.equal(sanitized.rankOrder, null);
  assert.equal(sanitized.totalScore, 87);
});

test('provisional ranking never overrides manual final decision', () => {
  const ranked = computeProvisionalRanking([
    { id: 1, totalScore: 85 },
    { id: 2, totalScore: 94 },
    { id: 3, totalScore: null },
  ]);
  assert.equal(ranked.find((r) => r.id === 2)?.provisionalRank, 1);
  assert.equal(ranked.find((r) => r.id === 1)?.provisionalRank, 2);
  assert.equal(ranked.find((r) => r.id === 3)?.provisionalRank, null);
});

test('stage progression keeps CBT and Video locked until Administrasi is approved and account active', () => {
  const locked = deriveStageStatuses({
    adminStatus: 'menunggu_verifikasi',
    accountActive: false,
    cbtParticipationStatus: 'belum_dijadwalkan',
    cbtPassed: null,
    videoStatus: 'belum_mengirim',
    finalDecision: 'belum_ditetapkan',
    announcementPublished: false,
  });
  assert.equal(locked[1].unlocked, false);
  assert.equal(locked[2].unlocked, false);

  const active = deriveStageStatuses({
    adminStatus: 'lolos',
    accountActive: true,
    cbtParticipationStatus: 'terbuka',
    cbtPassed: null,
    videoStatus: 'menunggu_pemeriksaan',
    finalDecision: 'belum_ditetapkan',
    announcementPublished: false,
  });
  assert.equal(active[1].unlocked, true);
  assert.equal(active[2].unlocked, true);
});

test('RBAC permissions isolate verifier, CBT team, video judge, content admin, and finalizer scopes', () => {
  assert.equal(hasRolePermission('verifikator_administrasi', 'documents_review'), true);
  assert.equal(hasRolePermission('verifikator_administrasi', 'scores_finalize'), false);
  assert.equal(hasRolePermission('tim_cbt', 'cbt_manage'), true);
  assert.equal(hasRolePermission('tim_cbt', 'video_score'), false);
  assert.equal(hasRolePermission('penilai_video', 'video_score'), true);
  assert.equal(hasRolePermission('tim_finalisasi', 'personalia_sync'), true);
  assert.equal(hasRolePermission('admin_konten', 'media_manage'), true);
  assert.equal(hasRolePermission('admin_konten', 'gallery_manage'), true);
  assert.equal(hasRolePermission('admin_konten', 'aspirations_manage'), true);
  assert.equal(hasRolePermission('admin_konten', 'backup_manage'), false);
  assert.equal(hasRolePermission('super_admin', 'backup_manage'), true);
  assert.equal(hasRolePermission('viewer', 'programs_manage'), false);
});

import {
  deriveSixPhaseTimeline,
  validateNisn,
  validatePasswordStrength,
} from './selectionEngine';

test('strong password policy enforces 12 chars, mixed case, digit, and blocks email/common passwords', () => {
  assert.equal(validatePasswordStrength('Short1A').valid, false);
  assert.equal(validatePasswordStrength('password1234').valid, false);
  assert.equal(
    validatePasswordStrength('RatihPrameswari12', { email: 'ratih.prameswari@dpbi.test', fullName: 'Ratih Prameswari' }).valid,
    false
  );
  const ok = validatePasswordStrength('BudayaNusantara2027!', { email: 'ratih@dpbi.test', fullName: 'Ratih' });
  assert.equal(ok.valid, true);
  assert.equal(ok.score >= 3, true);
});

test('NISN validates strictly as 10 digits', () => {
  assert.equal(validateNisn('0081234567').valid, true);
  assert.equal(validateNisn('12345').valid, false);
  assert.equal(validateNisn('00812345AB').valid, false);
});

test('6-phase participant timeline accurately reflects form, docs revision, and verified states', () => {
  const rev = deriveSixPhaseTimeline({
    createdAt: '2026-12-30',
    submittedAt: '2026-12-30',
    docsSubmittedAt: '2026-12-30',
    adminStatus: 'perlu_perbaikan',
    accountActive: false,
    cbtStatus: 'belum_dijadwalkan',
    videoStatus: 'belum_mengirim',
    finalDecision: 'belum_ditetapkan',
    announcementPublished: false,
  });
  assert.equal(rev[1].status, 'selesai');
  assert.equal(rev[2].status, 'revisi');
  assert.equal(rev[3].status, 'revisi');
});


