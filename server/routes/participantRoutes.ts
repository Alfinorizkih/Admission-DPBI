import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { PRIVATE_VAULT_DIR, db, hashPasswordSync, purgeExpiredSupportMessages, verifyPasswordSync } from '../db';
import { type AuthenticatedRequest, requireParticipant, setSessionCookie, signSessionToken, writeAuditLog } from '../auth';
import { fetchPrivateDocumentStream, storePrivateDocument } from '../satuAdapter';
import {
  calculateAccumulatedResult,
  deriveSixPhaseTimeline,
  deriveStageStatuses,
  sanitizePublicResultBreakdown,
  validatePasswordStrength,
} from '../../src/lib/selectionEngine';
import { triggerParticipantNotification } from '../notifications';
import { buildParticipantCardPdf } from '../pdfGenerator';
import type { ResultVisibilityPolicy } from '../../src/types';

export const participantRouter = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 55 * 1024 * 1024 },
});

const chatUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
});

participantRouter.use(requireParticipant);

function getParticipantContext(registrationId?: number) {
  if (!registrationId) return null;
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(registrationId) as any;
  if (!reg) return null;
  const prog = db.prepare('SELECT * FROM programs WHERE id = ?').get(reg.program_id) as any;
  return { reg, prog };
}

participantRouter.get('/me', (req: AuthenticatedRequest, res) => {
  purgeExpiredSupportMessages();
  const userRow = db
    .prepare('SELECT id, email, full_name, email_verified_at, token_version, notification_prefs_json, created_at FROM users WHERE id = ?')
    .get(req.auth!.userId) as any;
  if (!userRow) return res.status(401).json({ error: 'Akun peserta tidak ditemukan.' });

  const notificationPrefs = JSON.parse(userRow.notification_prefs_json || '{"email":true,"inApp":true,"announcements":true}');
  const notifications = db
    .prepare("SELECT id, title, message, template_key, is_read, created_at FROM notifications WHERE user_id = ? AND channel = 'in_app' ORDER BY created_at DESC LIMIT 40")
    .all(userRow.id) as any[];
  const unreadNotificationsCount = notifications.filter((n) => !n.is_read).length;

  const supportUnreadRow = db
    .prepare(`
      SELECT COUNT(*) as cnt
      FROM support_messages sm
      JOIN support_conversations sc ON sc.id = sm.conversation_id
      WHERE sc.user_id = ? AND sm.sender_type = 'admin' AND sm.is_read = 0
    `)
    .get(userRow.id) as { cnt: number };

  const ctx = getParticipantContext(req.auth!.registrationId);
  if (!ctx) {
    const activeProg = db.prepare("SELECT id, slug, name, batch_name, theme, status, schedules_json, registration_close_at FROM programs WHERE status = 'dibuka' ORDER BY id DESC LIMIT 1").get() as any;
    return res.json({
      user: {
        id: userRow.id,
        fullName: userRow.full_name,
        email: userRow.email,
        emailVerifiedAt: userRow.email_verified_at,
        createdAt: userRow.created_at,
      },
      participant: null,
      program: activeProg
        ? {
            id: activeProg.id,
            slug: activeProg.slug,
            name: activeProg.name,
            batchName: activeProg.batch_name,
            theme: activeProg.theme,
            status: activeProg.status,
            schedulesSummary: JSON.parse(activeProg.schedules_json || '[]'),
          }
        : null,
      answers: {},
      docRequirements: [],
      uploadedDocs: [],
      documentVersions: [],
      stages: [],
      progressTracker: [],
      sixPhaseTimeline: deriveSixPhaseTimeline({
        createdAt: userRow.created_at,
        submittedAt: null,
        docsSubmittedAt: null,
        adminStatus: 'draft',
        accountActive: false,
        cbtStatus: 'belum_dijadwalkan',
        videoStatus: 'belum_mengirim',
        finalDecision: 'belum_ditetapkan',
        announcementPublished: false,
      }),
      cbt: null,
      videoSubmission: null,
      whatsappGroups: [],
      announcements: [],
      notifications,
      unreadNotificationsCount,
      supportUnreadCount: supportUnreadRow?.cnt || 0,
      notificationPrefs,
      history: [],
      aspirations: [],
      changeRequests: [],
      publishedResult: null,
    });
  }

  const { reg, prog } = ctx;

  const answersRows = db
    .prepare('SELECT field_key, answer_value FROM form_answers WHERE registration_id = ?')
    .all(reg.id) as Array<{ field_key: string; answer_value: string }>;
  const answers: Record<string, string> = {};
  for (const r of answersRows) answers[r.field_key] = r.answer_value;

  const achDetails = JSON.parse(reg.achievement_details_json || '{}');
  const hasAchievementClaim =
    achDetails?.hasAchievement === 'Ya' ||
    Boolean(String(reg.achievements || '').trim()) ||
    answers.hasAchievement === 'Ya';

  const docReqs = (
    db.prepare('SELECT * FROM document_requirements WHERE program_id = ? ORDER BY sort_order ASC, id ASC').all(prog.id) as any[]
  ).map((d) => ({
    id: d.id,
    programId: d.program_id,
    docKey: d.doc_key,
    name: d.name,
    description: d.description,
    instructions: d.instructions,
    isRequired:
      Boolean(d.is_required) ||
      (d.doc_key === 'surat_izin_wali' && Boolean(reg.guardian_consent_required)) ||
      (d.doc_key === 'sertifikat_pendukung' && hasAchievementClaim),
    allowedFormats: JSON.parse(d.allowed_formats_json || '[]') as string[],
    maxSizeMb: d.max_size_mb,
    templateUrl: d.template_url,
    allowRevision: Boolean(d.allow_revision),
    deadlineAt: d.deadline_at,
    sortOrder: d.sort_order,
  }));

  const uploadedDocs = db
    .prepare('SELECT id, requirement_id, original_filename, mime_type, file_size_bytes, verification_status, revision_note, uploaded_at, verified_at FROM participant_documents WHERE registration_id = ?')
    .all(reg.id) as any[];

  const documentVersions = (
    db
      .prepare('SELECT id, registration_id, requirement_id, version_number, original_filename, mime_type, file_size_bytes, verification_status, revision_note, uploaded_at FROM document_versions WHERE registration_id = ? ORDER BY version_number DESC, id DESC')
      .all(reg.id) as any[]
  ).map((v) => ({
    id: v.id,
    registrationId: v.registration_id,
    requirementId: v.requirement_id,
    versionNumber: v.version_number,
    originalFilename: v.original_filename,
    mimeType: v.mime_type,
    fileSizeBytes: v.file_size_bytes,
    verificationStatus: v.verification_status,
    revisionNote: v.revision_note,
    uploadedAt: v.uploaded_at,
  }));

  const cbtRecord = db.prepare('SELECT * FROM cbt_records WHERE registration_id = ?').get(reg.id) as any;
  const videoSub = db.prepare('SELECT * FROM video_submissions WHERE registration_id = ?').get(reg.id) as any;
  const finalRow = db.prepare('SELECT * FROM final_results WHERE registration_id = ?').get(reg.id) as any;

  const stages = (
    db.prepare('SELECT * FROM selection_stages WHERE program_id = ?').all(prog.id) as any[]
  ).map((s) => ({
    id: s.id,
    stageKey: s.stage_key,
    title: s.title,
    description: s.description,
    scheduleStart: s.schedule_start,
    scheduleEnd: s.schedule_end,
    instructions: s.instructions,
    scoringMode: s.scoring_mode,
    weightPercent: s.weight_percent,
    externalUrl: reg.admin_status === 'lolos' && reg.account_active ? s.external_url : null,
    externalAccessNotes: reg.admin_status === 'lolos' && reg.account_active ? s.external_access_notes : null,
    videoRulesJson: s.video_rules_json ? JSON.parse(s.video_rules_json) : null,
  }));

  const progressTracker = deriveStageStatuses({
    adminStatus: reg.admin_status,
    accountActive: Boolean(reg.account_active),
    cbtParticipationStatus: cbtRecord?.participation_status || 'belum_dijadwalkan',
    cbtPassed: cbtRecord?.passed === 1 ? true : cbtRecord?.passed === 0 ? false : null,
    videoStatus: videoSub?.submission_status || 'belum_mengirim',
    finalDecision: finalRow?.final_decision || 'belum_ditetapkan',
    announcementPublished: Boolean(prog.announcement_published),
  });

  const sixPhaseTimeline = deriveSixPhaseTimeline({
    createdAt: reg.created_at,
    submittedAt: reg.submitted_at,
    docsSubmittedAt: reg.docs_submitted_at || null,
    adminStatus: reg.admin_status,
    accountActive: Boolean(reg.account_active),
    cbtStatus: cbtRecord?.participation_status || 'belum_dijadwalkan',
    videoStatus: videoSub?.submission_status || 'belum_mengirim',
    finalDecision: finalRow?.final_decision || 'belum_ditetapkan',
    announcementPublished: Boolean(prog.announcement_published),
    updatedAt: reg.updated_at,
  });

  const isEligibleActive = reg.admin_status === 'lolos' && Boolean(reg.account_active);

  const whatsappGroups = isEligibleActive
    ? db
        .prepare('SELECT id, title, batch_label, invite_url, instructions FROM whatsapp_groups WHERE program_id = ? AND is_active = 1')
        .all(prog.id)
    : [];

  const announcements = db
    .prepare(
      isEligibleActive
        ? "SELECT id, title, category, summary, content, audience, published_at FROM announcements WHERE is_published = 1 AND (program_id IS NULL OR program_id = ?) AND audience IN ('publik', 'peserta_aktif') ORDER BY published_at DESC"
        : "SELECT id, title, category, summary, content, audience, published_at FROM announcements WHERE is_published = 1 AND (program_id IS NULL OR program_id = ?) AND audience = 'publik' ORDER BY published_at DESC"
    )
    .all(prog.id);

  const history = db
    .prepare("SELECT action, actor_name, actor_role, created_at FROM audit_logs WHERE entity_type = 'registration' AND entity_id = ? ORDER BY id DESC LIMIT 30")
    .all(String(reg.id));

  let publishedResult = null;
  if (prog.announcement_published && finalRow && finalRow.final_decision !== 'belum_ditetapkan') {
    const policy: ResultVisibilityPolicy = JSON.parse(prog.publish_scores_json || '{}');
    const acc = calculateAccumulatedResult({
      cbtScore: finalRow.cbt_score,
      videoScore: finalRow.video_score,
      cbtWeight: prog.cbt_weight,
      videoWeight: prog.video_weight,
    });
    publishedResult = {
      finalDecision: finalRow.final_decision,
      certificateCode: finalRow.final_decision === 'lulus' ? finalRow.certificate_code : null,
      finalizedAt: finalRow.finalized_at,
      breakdown: sanitizePublicResultBreakdown(acc, reg.admin_status, finalRow.rank_order, finalRow.public_note, policy),
    };
  }

  const aspirations = db
    .prepare('SELECT id, category, subject, message, status, admin_reply, replied_at, created_at FROM aspirations WHERE registration_id = ? ORDER BY id DESC')
    .all(reg.id);

  const changeRequests = (
    db
      .prepare('SELECT * FROM change_requests WHERE registration_id = ? ORDER BY id DESC')
      .all(reg.id) as any[]
  ).map((c) => ({
    id: c.id,
    registrationId: c.registration_id,
    fieldKey: c.field_key,
    currentValue: c.current_value,
    requestedValue: c.requested_value,
    reason: c.reason,
    status: c.status,
    adminNote: c.admin_note,
    reviewedBy: c.reviewed_by,
    reviewedAt: c.reviewed_at,
    createdAt: c.created_at,
  }));

  return res.json({
    user: {
      id: userRow.id,
      fullName: userRow.full_name,
      email: userRow.email,
      emailVerifiedAt: userRow.email_verified_at,
      createdAt: userRow.created_at,
    },
    participant: {
      id: reg.id,
      userId: reg.user_id,
      programId: reg.program_id,
      registrationNumber: reg.registration_number,
      verificationCode: reg.verification_code,
      fullName: reg.full_name,
      email: reg.email,
      whatsapp: reg.whatsapp,
      birthPlace: reg.birth_place,
      birthDate: reg.birth_date,
      gender: reg.gender,
      province: reg.province,
      city: reg.city,
      district: reg.district || '',
      address: reg.address,
      schoolOrInstitution: reg.school_or_institution,
      educationLevel: reg.education_level,
      schoolGrade: reg.school_grade || '',
      schoolMajor: reg.school_major || '',
      educationYear: reg.education_year || '',
      orgExperience: reg.org_experience || '',
      achievements: reg.achievements || '',
      talents: reg.talents || '',
      contributionPlan: reg.contribution_plan || '',
      motivation: reg.motivation,
      nisn: reg.nisn || '',
      featuredPrograms: JSON.parse(reg.featured_programs_json || '[]'),
      dpbiKnowledge: reg.dpbi_knowledge || '',
      orgDetails: JSON.parse(reg.org_details_json || '{}'),
      achievementDetails: achDetails,
      availabilityStatus: reg.availability_status || 'Siap dan Sanggup',
      docsSubmittedAt: reg.docs_submitted_at || null,
      guardianConsentRequired: Boolean(reg.guardian_consent_required),
      guardianName: reg.guardian_name,
      guardianPhone: reg.guardian_phone,
      guardianConsentAccepted: Boolean(reg.guardian_consent_accepted),
      accountActive: Boolean(reg.account_active),
      isLocked: Boolean(reg.is_locked),
      adminStatus: reg.admin_status,
      adminNote: reg.admin_note,
      revisionDeadline: reg.revision_deadline,
      submittedAt: reg.submitted_at,
      createdAt: reg.created_at,
    },
    program: {
      id: prog.id,
      slug: prog.slug,
      name: prog.name,
      batchName: prog.batch_name,
      theme: prog.theme,
      status: prog.status,
      announcementDateAt: prog.announcement_date_at,
      announcementPublished: Boolean(prog.announcement_published),
      schedulesSummary: JSON.parse(prog.schedules_json || '[]'),
    },
    answers,
    docRequirements: docReqs,
    uploadedDocs,
    documentVersions,
    stages,
    progressTracker,
    sixPhaseTimeline,
    cbt: isEligibleActive
      ? {
          participationStatus: cbtRecord?.participation_status || 'belum_dijadwalkan',
          score: cbtRecord?.score ?? null,
          passed: cbtRecord?.passed === 1 ? true : cbtRecord?.passed === 0 ? false : null,
          officialNote: cbtRecord?.official_note || null,
        }
      : null,
    videoSubmission: isEligibleActive
      ? {
          portalFilename: videoSub?.portal_filename || null,
          externalVideoUrl: videoSub?.external_video_url || null,
          instagramPostUrl: videoSub?.instagram_post_url || null,
          collabAccountClaimed: Boolean(videoSub?.collab_account_claimed),
          collabProofFilename: videoSub?.collab_proof_filename || null,
          submissionStatus: videoSub?.submission_status || 'belum_mengirim',
          reviewerNote: videoSub?.reviewer_note || null,
          submittedAt: videoSub?.submitted_at || null,
        }
      : null,
    whatsappGroups,
    announcements,
    notifications,
    unreadNotificationsCount,
    supportUnreadCount: supportUnreadRow?.cnt || 0,
    notificationPrefs,
    history,
    aspirations,
    changeRequests,
    publishedResult,
  });
});

// Digital Participant Card PDF download (omits NIK, DOB, full address)
participantRouter.get('/card-pdf', async (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId);
  if (!ctx) return res.status(404).json({ error: 'Kartu peserta hanya tersedia setelah mengisi formulir pendaftaran.' });
  const { reg, prog } = ctx;

  let photoBuffer: Buffer | null = null;
  const photoRow = db
    .prepare(`
      SELECT d.*
      FROM participant_documents d
      JOIN document_requirements dr ON dr.id = d.requirement_id
      WHERE d.registration_id = ? AND dr.doc_key = 'foto_diri'
      LIMIT 1
    `)
    .get(reg.id) as any;

  if (photoRow && ['image/jpeg', 'image/png', 'image/jpg'].includes(String(photoRow.mime_type).toLowerCase())) {
    try {
      const f = await fetchPrivateDocumentStream({
        provider: photoRow.storage_provider,
        objectId: photoRow.storage_object_id,
        storagePath: photoRow.storage_path,
      });
      photoBuffer = f.buffer;
    } catch {
      photoBuffer = null;
    }
  }

  const statusMap: Record<string, string> = {
    draft: 'Draf / Lengkapi Berkas',
    menunggu_verifikasi: 'Menunggu Verifikasi',
    perlu_perbaikan: 'Perlu Perbaikan',
    lolos: 'Terverifikasi / Aktif',
    tidak_lolos: 'Tidak Memenuhi Syarat',
  };

  const pdfBuffer = await buildParticipantCardPdf({
    fullName: reg.full_name,
    registrationNumber: reg.registration_number,
    batchName: prog.batch_name,
    programName: prog.name,
    province: reg.province,
    schoolOrInstitution: reg.school_or_institution,
    statusLabel: statusMap[reg.admin_status] || reg.admin_status,
    photoBuffer,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Kartu-Peserta-${reg.registration_number}.pdf"`);
  return res.send(pdfBuffer);
});

participantRouter.put('/profile', (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId!);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
  const { reg } = ctx;

  if (reg.is_locked && reg.admin_status !== 'perlu_perbaikan') {
    return res.status(403).json({ error: 'Pengajuan sudah dikunci untuk verifikasi dan tidak dapat diubah.' });
  }

  const {
    fullName,
    whatsapp,
    city,
    district,
    address,
    schoolOrInstitution,
    educationLevel,
    schoolGrade,
    schoolMajor,
    educationYear,
    orgExperience,
    achievements,
    talents,
    contributionPlan,
    motivation,
  } = req.body || {};
  db.prepare(`
    UPDATE registrations
    SET full_name = COALESCE(NULLIF(?, ''), full_name),
        whatsapp = COALESCE(NULLIF(?, ''), whatsapp),
        city = COALESCE(NULLIF(?, ''), city),
        district = COALESCE(NULLIF(?, ''), district),
        address = COALESCE(NULLIF(?, ''), address),
        school_or_institution = COALESCE(NULLIF(?, ''), school_or_institution),
        education_level = COALESCE(NULLIF(?, ''), education_level),
        school_grade = COALESCE(NULLIF(?, ''), school_grade),
        school_major = COALESCE(?, school_major),
        education_year = COALESCE(NULLIF(?, ''), education_year),
        org_experience = COALESCE(?, org_experience),
        achievements = COALESCE(?, achievements),
        talents = COALESCE(?, talents),
        contribution_plan = COALESCE(NULLIF(?, ''), contribution_plan),
        motivation = COALESCE(NULLIF(?, ''), motivation),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    String(fullName || '').trim(),
    String(whatsapp || '').trim(),
    String(city || '').trim(),
    String(district || '').trim(),
    String(address || '').trim(),
    String(schoolOrInstitution || '').trim(),
    String(educationLevel || '').trim(),
    String(schoolGrade || '').trim(),
    schoolMajor !== undefined ? String(schoolMajor).trim() : null,
    String(educationYear || '').trim(),
    orgExperience !== undefined ? String(orgExperience).trim() : null,
    achievements !== undefined ? String(achievements).trim() : null,
    talents !== undefined ? String(talents).trim() : null,
    String(contributionPlan || '').trim(),
    String(motivation || '').trim(),
    reg.id
  );

  writeAuditLog({
    actorId: req.auth!.userId,
    actorName: reg.full_name,
    actorRole: 'participant',
    action: 'PARTICIPANT_PROFILE_UPDATED',
    entityType: 'registration',
    entityId: reg.id,
    req,
  });

  return res.json({ ok: true });
});

participantRouter.post('/change-password', (req: AuthenticatedRequest, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const user = db.prepare('SELECT id, email, password_hash, full_name, token_version FROM users WHERE id = ?').get(req.auth!.userId) as any;
  if (!user || !verifyPasswordSync(String(currentPassword || ''), user.password_hash)) {
    return res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
  }
  const nextPass = String(newPassword || '').trim();
  const strength = validatePasswordStrength(nextPass, { email: user.email, fullName: user.full_name });
  if (!strength.valid) {
    return res.status(400).json({ error: strength.errors[0] });
  }
  const nextVersion = Number(user.token_version || 1) + 1;
  db.prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?').run(hashPasswordSync(nextPass), nextVersion, user.id);

  // Issue fresh token for current session while invalidating older tokens on other devices
  const token = signSessionToken({
    userId: user.id,
    userType: 'participant',
    registrationId: req.auth!.registrationId,
    tokenVersion: nextVersion,
  });
  setSessionCookie(req, res, token, 'participant');

  writeAuditLog({
    actorId: user.id,
    actorName: user.full_name,
    actorRole: 'participant',
    action: 'PARTICIPANT_PASSWORD_CHANGED',
    entityType: 'registration',
    entityId: req.auth!.registrationId || user.id,
    req,
  });
  return res.json({ ok: true, token });
});

participantRouter.post('/aspirations', (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId!);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
  const { category, subject, message } = req.body || {};
  if (!String(subject || '').trim() || !String(message || '').trim()) {
    return res.status(400).json({ error: 'Subjek dan isi pertanyaan/aspirasi wajib diisi.' });
  }
  const ins = db
    .prepare('INSERT INTO aspirations (registration_id, sender_name, sender_email, category, subject, message, status) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      ctx.reg.id,
      ctx.reg.full_name,
      ctx.reg.email,
      String(category || 'Pertanyaan Seleksi').trim(),
      String(subject).trim(),
      String(message).trim(),
      'baru'
    );
  return res.status(201).json({ id: Number(ins.lastInsertRowid), ok: true });
});

participantRouter.post('/documents/:reqId', upload.single('file'), async (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
  const { reg } = ctx;

  const reqId = Number(req.params.reqId);
  const docReq = db
    .prepare('SELECT * FROM document_requirements WHERE id = ? AND program_id = ?')
    .get(reqId, reg.program_id) as any;
  if (!docReq) {
    return res.status(404).json({ error: 'Jenis dokumen persyaratan tidak ditemukan.' });
  }

  const existing = db
    .prepare('SELECT * FROM participant_documents WHERE registration_id = ? AND requirement_id = ?')
    .get(reg.id, reqId) as any;

  if (reg.is_locked) {
    if (reg.admin_status !== 'perlu_perbaikan') {
      return res.status(403).json({ error: 'Berkas telah dikunci setelah pengajuan dikirim.' });
    }
    if (existing && existing.verification_status === 'approved') {
      return res.status(403).json({ error: 'Dokumen yang sudah disetujui tidak dapat diubah.' });
    }
    if (existing && existing.verification_status === 'uploaded') {
      return res.status(403).json({ error: 'Dokumen ini tidak ditandai perlu revisi dan tetap terkunci.' });
    }
    if (!docReq.allow_revision) {
      return res.status(403).json({ error: 'Jenis dokumen ini tidak mengizinkan revisi.' });
    }
  }

  if (!req.file) {
    return res.status(400).json({ error: 'Pilih file dokumen terlebih dahulu.' });
  }

  const ext = (req.file.originalname.split('.').pop() || '').toLowerCase();
  const allowedFormats: string[] = JSON.parse(docReq.allowed_formats_json || '["pdf","jpg","jpeg","png"]');
  if (!allowedFormats.includes(ext)) {
    return res.status(400).json({
      error: `Format file .${ext} tidak diizinkan. Format yang diterima: ${allowedFormats.join(', ').toUpperCase()}.`,
    });
  }

  const maxBytes = Number(docReq.max_size_mb || 5) * 1024 * 1024;
  if (req.file.size > maxBytes) {
    return res.status(400).json({
      error: `Ukuran file melebihi batas maksimum ${docReq.max_size_mb} MB.`,
    });
  }

  try {
    const stored = await storePrivateDocument({
      programId: reg.program_id,
      registrationNumber: reg.registration_number,
      folder: `docs/${docReq.doc_key}`,
      fileBuffer: req.file.buffer,
      originalFilename: req.file.originalname,
      mimeType: req.file.mimetype,
    });

    const maxVerRow = db
      .prepare('SELECT COALESCE(MAX(version_number), 0) as maxv FROM document_versions WHERE registration_id = ? AND requirement_id = ?')
      .get(reg.id, reqId) as { maxv: number };
    const nextVersion = Number(maxVerRow?.maxv || 0) + 1;

    db.prepare(`
      INSERT INTO participant_documents (
        registration_id, requirement_id, storage_provider, storage_object_id, storage_path,
        original_filename, mime_type, file_size_bytes, verification_status, revision_note, uploaded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'uploaded', NULL, datetime('now'))
      ON CONFLICT(registration_id, requirement_id) DO UPDATE SET
        storage_provider = excluded.storage_provider,
        storage_object_id = excluded.storage_object_id,
        storage_path = excluded.storage_path,
        original_filename = excluded.original_filename,
        mime_type = excluded.mime_type,
        file_size_bytes = excluded.file_size_bytes,
        verification_status = 'uploaded',
        revision_note = NULL,
        uploaded_at = datetime('now')
    `).run(
      reg.id,
      reqId,
      stored.provider,
      stored.objectId,
      stored.storagePath,
      req.file.originalname,
      req.file.mimetype,
      req.file.size
    );

    db.prepare(`
      INSERT INTO document_versions (
        registration_id, requirement_id, version_number, storage_provider, storage_object_id,
        storage_path, original_filename, mime_type, file_size_bytes, verification_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'uploaded')
    `).run(
      reg.id,
      reqId,
      nextVersion,
      stored.provider,
      stored.objectId,
      stored.storagePath,
      req.file.originalname,
      req.file.mimetype,
      req.file.size
    );

    writeAuditLog({
      actorId: req.auth!.userId,
      actorName: reg.full_name,
      actorRole: 'participant',
      action: 'DOCUMENT_UPLOADED',
      entityType: 'registration',
      entityId: reg.id,
      after: { requirement: docReq.name, filename: req.file.originalname, version: nextVersion, provider: stored.provider },
      req,
    });

    return res.status(201).json({
      ok: true,
      filename: req.file.originalname,
      versionNumber: nextVersion,
      provider: stored.provider,
    });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal menyimpan berkas ke storage privat.',
    });
  }
});

participantRouter.get('/documents/:reqId/versions', (req: AuthenticatedRequest, res) => {
  const versions = db
    .prepare('SELECT id, version_number, original_filename, mime_type, file_size_bytes, verification_status, revision_note, uploaded_at FROM document_versions WHERE registration_id = ? AND requirement_id = ? ORDER BY version_number DESC')
    .all(req.auth!.registrationId || 0, Number(req.params.reqId));
  res.json({ versions });
});

participantRouter.delete('/documents/:docId', (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId!);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
  const { reg } = ctx;

  if (reg.is_locked && reg.admin_status !== 'perlu_perbaikan') {
    return res.status(403).json({ error: 'Pengajuan sudah dikunci dan berkas tidak dapat dihapus.' });
  }

  const doc = db
    .prepare('SELECT * FROM participant_documents WHERE id = ? AND registration_id = ?')
    .get(Number(req.params.docId), reg.id) as any;
  if (!doc) {
    return res.status(404).json({ error: 'Berkas tidak ditemukan.' });
  }
  if (doc.verification_status === 'approved') {
    return res.status(403).json({ error: 'Dokumen yang telah disetujui panitia tidak dapat dihapus.' });
  }

  db.prepare('DELETE FROM participant_documents WHERE id = ? AND registration_id = ?').run(doc.id, reg.id);

  writeAuditLog({
    actorId: req.auth!.userId,
    actorName: reg.full_name,
    actorRole: 'participant',
    action: 'DOCUMENT_REMOVED',
    entityType: 'registration',
    entityId: reg.id,
    before: { filename: doc.original_filename },
    req,
  });

  return res.json({ ok: true });
});

participantRouter.get('/documents/:docId/view', async (req: AuthenticatedRequest, res) => {
  const doc = db
    .prepare('SELECT * FROM participant_documents WHERE id = ? AND registration_id = ?')
    .get(Number(req.params.docId), req.auth!.registrationId!) as any;
  if (!doc) {
    return res.status(404).json({ error: 'Berkas tidak ditemukan.' });
  }
  try {
    const file = await fetchPrivateDocumentStream({
      provider: doc.storage_provider,
      objectId: doc.storage_object_id,
      storagePath: doc.storage_path,
    });
    res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${doc.original_filename.replace(/"/g, '')}"`);
    return res.send(file.buffer);
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuka berkas.' });
  }
});

async function handleSubmitDocumentsForVerification(req: AuthenticatedRequest, res: express.Response) {
  const ctx = getParticipantContext(req.auth!.registrationId);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
  const { reg, prog } = ctx;

  if (reg.is_locked && reg.admin_status !== 'perlu_perbaikan') {
    return res.status(400).json({ error: 'Pengajuan Anda sudah dikirim dan dikunci untuk pemeriksaan.' });
  }

  const achDetails = JSON.parse(reg.achievement_details_json || '{}');
  const hasAchievementClaim =
    achDetails?.hasAchievement === 'Ya' || Boolean(String(reg.achievements || '').trim());

  const reqs = db
    .prepare('SELECT * FROM document_requirements WHERE program_id = ?')
    .all(prog.id) as any[];
  const uploaded = db
    .prepare('SELECT requirement_id, verification_status FROM participant_documents WHERE registration_id = ?')
    .all(reg.id) as Array<{ requirement_id: number; verification_status: string }>;
  const uploadedMap = new Map(uploaded.map((u) => [u.requirement_id, u]));

  const missing: string[] = [];
  for (const r of reqs) {
    const effectivelyRequired =
      Boolean(r.is_required) ||
      (r.doc_key === 'surat_izin_wali' && Boolean(reg.guardian_consent_required)) ||
      (r.doc_key === 'sertifikat_pendukung' && hasAchievementClaim);
    if (effectivelyRequired) {
      const doc = uploadedMap.get(r.id);
      if (!doc || doc.verification_status === 'needs_revision' || doc.verification_status === 'rejected') {
        missing.push(r.name);
      }
    }
  }

  if (missing.length > 0) {
    return res.status(400).json({
      error: `Berkas wajib belum lengkap atau masih perlu diperbaiki: ${missing.join(', ')}.`,
      missingDocuments: missing,
    });
  }

  db.prepare(`
    UPDATE registrations
    SET is_locked = 1,
        admin_status = 'menunggu_verifikasi',
        docs_submitted_at = COALESCE(docs_submitted_at, datetime('now')),
        submitted_at = COALESCE(submitted_at, datetime('now')),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(reg.id);

  writeAuditLog({
    actorId: req.auth!.userId,
    actorName: reg.full_name,
    actorRole: 'participant',
    action: 'APPLICATION_SUBMITTED_AND_LOCKED',
    entityType: 'registration',
    entityId: reg.id,
    after: { admin_status: 'menunggu_verifikasi' },
    req,
  });

  await triggerParticipantNotification({
    userId: reg.user_id,
    registrationId: reg.id,
    email: reg.email,
    templateKey: 'application_submitted',
    variables: { name: reg.full_name, regNo: reg.registration_number },
  });

  return res.json({
    ok: true,
    adminStatus: 'menunggu_verifikasi',
    registrationNumber: reg.registration_number,
  });
}

participantRouter.post('/submit-application', handleSubmitDocumentsForVerification);
participantRouter.post('/submit-documents', handleSubmitDocumentsForVerification);

// Stage 3: Video Profil + Instagram Collab submission (ONLY unlocked after Admin Approved & Active!)
participantRouter.post(
  '/video-submission',
  upload.fields([
    { name: 'videoFile', maxCount: 1 },
    { name: 'collabProof', maxCount: 1 },
  ]),
  async (req: AuthenticatedRequest, res) => {
    const ctx = getParticipantContext(req.auth!.registrationId!);
    if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
    const { reg } = ctx;

    if (reg.admin_status !== 'lolos' || !reg.account_active) {
      return res.status(403).json({
        error: 'Tahap Video Profil hanya dapat diakses oleh peserta yang telah Lolos Seleksi Administrasi.',
      });
    }

    const { externalVideoUrl, instagramPostUrl, collabAccountClaimed } = req.body || {};
    const igUrl = String(instagramPostUrl || '').trim();
    if (!igUrl || !/^https?:\/\/(www\.)?instagram\.com\//i.test(igUrl)) {
      return res.status(400).json({ error: 'Tautan postingan Instagram yang valid wajib diisi (https://instagram.com/...).' });
    }

    const files = (req.files || {}) as Record<string, Express.Multer.File[]>;
    const videoFile = files.videoFile?.[0];
    const proofFile = files.collabProof?.[0];
    const extUrl = String(externalVideoUrl || '').trim();

    const existing = db.prepare('SELECT * FROM video_submissions WHERE registration_id = ?').get(reg.id) as any;

    if (!videoFile && !extUrl && !existing?.portal_object_id) {
      return res.status(400).json({ error: 'Unggah video profil ke portal atau cantumkan tautan video asli.' });
    }

    let portalProvider = existing?.portal_storage_provider || null;
    let portalObjId = existing?.portal_object_id || null;
    let portalPath = existing?.portal_file_path || null;
    let portalFilename = existing?.portal_filename || null;

    if (videoFile) {
      const ext = (videoFile.originalname.split('.').pop() || '').toLowerCase();
      if (!['mp4', 'mov', 'webm'].includes(ext)) {
        return res.status(400).json({ error: 'Format video harus MP4, MOV, atau WEBM.' });
      }
      const stored = await storePrivateDocument({
        programId: reg.program_id,
        registrationNumber: reg.registration_number,
        folder: 'video-profil',
        fileBuffer: videoFile.buffer,
        originalFilename: videoFile.originalname,
        mimeType: videoFile.mimetype,
      });
      portalProvider = stored.provider;
      portalObjId = stored.objectId;
      portalPath = stored.storagePath;
      portalFilename = videoFile.originalname;
    }

    let proofObjId = existing?.collab_proof_object_id || null;
    let proofPath = existing?.collab_proof_path || null;
    let proofFilename = existing?.collab_proof_filename || null;

    if (proofFile) {
      const storedProof = await storePrivateDocument({
        programId: reg.program_id,
        registrationNumber: reg.registration_number,
        folder: 'video-ig-proof',
        fileBuffer: proofFile.buffer,
        originalFilename: proofFile.originalname,
        mimeType: proofFile.mimetype,
      });
      proofObjId = storedProof.objectId;
      proofPath = storedProof.storagePath;
      proofFilename = proofFile.originalname;
    }

    db.prepare(`
      UPDATE video_submissions
      SET portal_storage_provider = ?,
          portal_object_id = ?,
          portal_file_path = ?,
          portal_filename = ?,
          external_video_url = ?,
          instagram_post_url = ?,
          collab_account_claimed = ?,
          collab_proof_object_id = ?,
          collab_proof_path = ?,
          collab_proof_filename = ?,
          submission_status = 'menunggu_pemeriksaan',
          submitted_at = datetime('now'),
          updated_at = datetime('now')
      WHERE registration_id = ?
    `).run(
      portalProvider,
      portalObjId,
      portalPath,
      portalFilename,
      extUrl || null,
      igUrl,
      collabAccountClaimed === 'true' || collabAccountClaimed === true ? 1 : 0,
      proofObjId,
      proofPath,
      proofFilename,
      reg.id
    );

    writeAuditLog({
      actorId: req.auth!.userId,
      actorName: reg.full_name,
      actorRole: 'participant',
      action: 'VIDEO_PROFILE_SUBMITTED',
      entityType: 'registration',
      entityId: reg.id,
      after: { instagramPostUrl: igUrl, portalFilename },
      req,
    });

    return res.json({ ok: true, submissionStatus: 'menunggu_pemeriksaan' });
  }
);

participantRouter.post('/notifications/:id/read', (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.auth!.userId
  );
  res.json({ ok: true });
});

participantRouter.post('/notifications/read-all', (req: AuthenticatedRequest, res) => {
  db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.auth!.userId);
  res.json({ ok: true });
});

participantRouter.put('/notifications/preferences', (req: AuthenticatedRequest, res) => {
  const { email, inApp, announcements } = req.body || {};
  const prefs = {
    email: email !== false,
    inApp: inApp !== false,
    announcements: announcements !== false,
  };
  db.prepare('UPDATE users SET notification_prefs_json = ? WHERE id = ?').run(JSON.stringify(prefs), req.auth!.userId);
  res.json({ ok: true, preferences: prefs });
});

// Change Requests (Permohonan Koreksi Data after submission/locking)
participantRouter.post('/change-requests', (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran belum tersedia.' });
  const { fieldKey, requestedValue, reason } = req.body || {};
  const fKey = String(fieldKey || '').trim();
  const reqVal = String(requestedValue || '').trim();
  const why = String(reason || '').trim();
  if (!fKey || !reqVal || !why) {
    return res.status(400).json({ error: 'Pilih kolom data, nilai perbaikan yang diajukan, dan alasan permohonan.' });
  }
  const currentMap: Record<string, string> = {
    fullName: ctx.reg.full_name,
    birthPlace: ctx.reg.birth_place,
    birthDate: ctx.reg.birth_date,
    nisn: ctx.reg.nisn || '',
    schoolOrInstitution: ctx.reg.school_or_institution,
    province: ctx.reg.province,
    city: ctx.reg.city,
    whatsapp: ctx.reg.whatsapp,
  };
  const ins = db
    .prepare('INSERT INTO change_requests (registration_id, field_key, current_value, requested_value, reason, status) VALUES (?, ?, ?, ?, ?, ?)')
    .run(ctx.reg.id, fKey, currentMap[fKey] ?? '', reqVal, why, 'menunggu');

  writeAuditLog({
    actorId: req.auth!.userId,
    actorName: ctx.reg.full_name,
    actorRole: 'participant',
    action: 'CHANGE_REQUEST_CREATED',
    entityType: 'registration',
    entityId: ctx.reg.id,
    after: { fieldKey: fKey, requestedValue: reqVal },
    req,
  });

  res.status(201).json({ id: Number(ins.lastInsertRowid), ok: true });
});

// Live Chat Support Help Center (7-day auto-purge retention)
participantRouter.get('/support/conversations', (req: AuthenticatedRequest, res) => {
  purgeExpiredSupportMessages();
  const rows = db
    .prepare(`
      SELECT sc.*,
        (SELECT COUNT(*) FROM support_messages sm WHERE sm.conversation_id = sc.id AND sm.sender_type = 'admin' AND sm.is_read = 0) as unread_count
      FROM support_conversations sc
      WHERE sc.user_id = ?
      ORDER BY sc.last_message_at DESC, sc.id DESC
    `)
    .all(req.auth!.userId) as any[];

  res.json({
    conversations: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      registrationId: r.registration_id,
      category: r.category,
      subject: r.subject,
      status: r.status,
      assignedStaffId: r.assigned_staff_id,
      lastMessageAt: r.last_message_at,
      createdAt: r.created_at,
      unreadCount: r.unread_count || 0,
    })),
  });
});

participantRouter.post('/support/conversations', (req: AuthenticatedRequest, res) => {
  purgeExpiredSupportMessages();
  const { category, subject, message } = req.body || {};
  const subClean = String(subject || '').trim();
  const msgClean = String(message || '').trim();
  if (!subClean || !msgClean) {
    return res.status(400).json({ error: 'Topik pertanyaan dan pesan pertama wajib diisi.' });
  }
  const user = db.prepare('SELECT full_name FROM users WHERE id = ?').get(req.auth!.userId) as { full_name: string };

  const tx = db.transaction(() => {
    const convRes = db
      .prepare('INSERT INTO support_conversations (user_id, registration_id, category, subject, status, last_message_at) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))')
      .run(req.auth!.userId, req.auth!.registrationId || null, String(category || 'Lainnya'), subClean, 'menunggu_balasan');
    const convId = Number(convRes.lastInsertRowid);
    db.prepare(`
      INSERT INTO support_messages (conversation_id, sender_type, sender_user_id, sender_name, message_text, is_read, expires_at)
      VALUES (?, 'participant', ?, ?, ?, 0, datetime('now', '+7 days'))
    `).run(convId, req.auth!.userId, user?.full_name || 'Peserta', msgClean);
    return convId;
  });

  const conversationId = tx();
  res.status(201).json({ id: conversationId, ok: true });
});

participantRouter.get('/support/conversations/:id/messages', (req: AuthenticatedRequest, res) => {
  purgeExpiredSupportMessages();
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM support_conversations WHERE id = ? AND user_id = ?').get(convId, req.auth!.userId) as any;
  if (!conv) return res.status(404).json({ error: 'Percakapan bantuan tidak ditemukan.' });

  db.prepare("UPDATE support_messages SET is_read = 1, read_at = COALESCE(read_at, datetime('now')) WHERE conversation_id = ? AND sender_type = 'admin' AND is_read = 0").run(convId);

  const msgs = (
    db.prepare('SELECT * FROM support_messages WHERE conversation_id = ? ORDER BY id ASC').all(convId) as any[]
  ).map((m) => ({
    id: m.id,
    conversationId: m.conversation_id,
    senderType: m.sender_type,
    senderUserId: m.sender_user_id,
    senderName: m.sender_name,
    messageText: m.message_text,
    attachmentFilename: m.attachment_filename,
    attachmentMime: m.attachment_mime,
    attachmentSizeBytes: m.attachment_size_bytes,
    isRead: Boolean(m.is_read),
    readAt: m.read_at,
    createdAt: m.created_at,
    expiresAt: m.expires_at,
  }));

  res.json({ conversation: conv, messages: msgs });
});

participantRouter.post('/support/conversations/:id/messages', chatUpload.single('file'), (req: AuthenticatedRequest, res) => {
  purgeExpiredSupportMessages();
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM support_conversations WHERE id = ? AND user_id = ?').get(convId, req.auth!.userId) as any;
  if (!conv) return res.status(404).json({ error: 'Percakapan bantuan tidak ditemukan.' });

  const messageText = String(req.body?.messageText || '').trim();
  if (!messageText && !req.file) {
    return res.status(400).json({ error: 'Tulis pesan atau lampirkan tangkapan layar/PDF.' });
  }

  let attPath: string | null = null;
  let attName: string | null = null;
  let attMime: string | null = null;
  let attSize: number | null = null;

  if (req.file) {
    const ext = (req.file.originalname.split('.').pop() || '').toLowerCase();
    if (!['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext)) {
      return res.status(400).json({ error: 'Lampiran chat hanya mendukung gambar (PNG/JPG/WEBP) atau PDF.' });
    }
    const dir = path.resolve(PRIVATE_VAULT_DIR, 'support-chat', String(convId));
    fs.mkdirSync(dir, { recursive: true });
    const safeFile = `${Date.now()}-${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const full = path.resolve(dir, safeFile);
    if (!full.startsWith(dir + path.sep)) return res.status(400).json({ error: 'Path lampiran tidak valid.' });
    fs.writeFileSync(full, req.file.buffer);
    attPath = full;
    attName = req.file.originalname;
    attMime = req.file.mimetype;
    attSize = req.file.size;
  }

  const user = db.prepare('SELECT full_name FROM users WHERE id = ?').get(req.auth!.userId) as { full_name: string };
  const ins = db
    .prepare(`
      INSERT INTO support_messages (
        conversation_id, sender_type, sender_user_id, sender_name, message_text,
        attachment_path, attachment_filename, attachment_mime, attachment_size_bytes, is_read, expires_at
      ) VALUES (?, 'participant', ?, ?, ?, ?, ?, ?, ?, 0, datetime('now', '+7 days'))
    `)
    .run(convId, req.auth!.userId, user?.full_name || 'Peserta', messageText || '[Lampiran]', attPath, attName, attMime, attSize);

  db.prepare("UPDATE support_conversations SET status = 'menunggu_balasan', last_message_at = datetime('now') WHERE id = ?").run(convId);

  res.status(201).json({ id: Number(ins.lastInsertRowid), ok: true });
});

participantRouter.get('/support/attachments/:msgId', (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(`
      SELECT sm.*, sc.user_id
      FROM support_messages sm
      JOIN support_conversations sc ON sc.id = sm.conversation_id
      WHERE sm.id = ? AND sc.user_id = ?
    `)
    .get(Number(req.params.msgId), req.auth!.userId) as any;
  if (!row || !row.attachment_path || !fs.existsSync(row.attachment_path)) {
    return res.status(404).json({ error: 'Lampiran tidak ditemukan atau sudah kedaluwarsa.' });
  }
  res.setHeader('Content-Type', row.attachment_mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${String(row.attachment_filename || 'lampiran').replace(/"/g, '')}"`);
  return res.sendFile(row.attachment_path);
});
