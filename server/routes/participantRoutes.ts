import express from 'express';
import multer from 'multer';
import { db, hashPasswordSync, verifyPasswordSync } from '../db';
import { type AuthenticatedRequest, requireParticipant, writeAuditLog } from '../auth';
import { fetchPrivateDocumentStream, storePrivateDocument } from '../satuAdapter';
import { calculateAccumulatedResult, deriveStageStatuses, sanitizePublicResultBreakdown } from '../../src/lib/selectionEngine';
import { triggerParticipantNotification } from '../notifications';
import type { ResultVisibilityPolicy } from '../../src/types';

export const participantRouter = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 55 * 1024 * 1024 },
});

participantRouter.use(requireParticipant);

function getParticipantContext(registrationId: number) {
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(registrationId) as any;
  if (!reg) return null;
  const prog = db.prepare('SELECT * FROM programs WHERE id = ?').get(reg.program_id) as any;
  return { reg, prog };
}

participantRouter.get('/me', (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId!);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
  const { reg, prog } = ctx;

  const answersRows = db
    .prepare('SELECT field_key, answer_value FROM form_answers WHERE registration_id = ?')
    .all(reg.id) as Array<{ field_key: string; answer_value: string }>;
  const answers: Record<string, string> = {};
  for (const r of answersRows) answers[r.field_key] = r.answer_value;

  const docReqs = (
    db.prepare('SELECT * FROM document_requirements WHERE program_id = ? ORDER BY sort_order ASC, id ASC').all(prog.id) as any[]
  ).map((d) => ({
    id: d.id,
    programId: d.program_id,
    docKey: d.doc_key,
    name: d.name,
    description: d.description,
    instructions: d.instructions,
    isRequired: Boolean(d.is_required) || (d.doc_key === 'surat_izin_wali' && Boolean(reg.guardian_consent_required)),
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

  const notifications = db
    .prepare("SELECT id, title, message, template_key, is_read, created_at FROM notifications WHERE user_id = ? AND channel = 'in_app' ORDER BY created_at DESC LIMIT 40")
    .all(reg.user_id);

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

  return res.json({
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
    stages,
    progressTracker,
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
    history,
    aspirations,
    publishedResult,
  });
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
  const user = db.prepare('SELECT id, password_hash, full_name FROM users WHERE id = ?').get(req.auth!.userId) as any;
  if (!user || !verifyPasswordSync(String(currentPassword || ''), user.password_hash)) {
    return res.status(400).json({ error: 'Kata sandi saat ini tidak sesuai.' });
  }
  const nextPass = String(newPassword || '').trim();
  if (nextPass.length < 8) {
    return res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPasswordSync(nextPass), user.id);
  writeAuditLog({
    actorId: user.id,
    actorName: user.full_name,
    actorRole: 'participant',
    action: 'PARTICIPANT_PASSWORD_CHANGED',
    entityType: 'registration',
    entityId: req.auth!.registrationId!,
    req,
  });
  return res.json({ ok: true });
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
  const ctx = getParticipantContext(req.auth!.registrationId!);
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

    writeAuditLog({
      actorId: req.auth!.userId,
      actorName: reg.full_name,
      actorRole: 'participant',
      action: 'DOCUMENT_UPLOADED',
      entityType: 'registration',
      entityId: reg.id,
      after: { requirement: docReq.name, filename: req.file.originalname, provider: stored.provider },
      req,
    });

    return res.status(201).json({
      ok: true,
      filename: req.file.originalname,
      provider: stored.provider,
    });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal menyimpan berkas ke storage privat.',
    });
  }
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

participantRouter.post('/submit-application', async (req: AuthenticatedRequest, res) => {
  const ctx = getParticipantContext(req.auth!.registrationId!);
  if (!ctx) return res.status(404).json({ error: 'Data pendaftaran tidak ditemukan.' });
  const { reg, prog } = ctx;

  if (reg.is_locked && reg.admin_status !== 'perlu_perbaikan') {
    return res.status(400).json({ error: 'Pengajuan Anda sudah dikirim dan dikunci untuk pemeriksaan.' });
  }

  const reqs = db
    .prepare('SELECT * FROM document_requirements WHERE program_id = ?')
    .all(prog.id) as any[];
  const uploaded = db
    .prepare('SELECT requirement_id, verification_status FROM participant_documents WHERE registration_id = ?')
    .all(reg.id) as Array<{ requirement_id: number; verification_status: string }>;
  const uploadedMap = new Map(uploaded.map((u) => [u.requirement_id, u]));

  const missing: string[] = [];
  for (const r of reqs) {
    const effectivelyRequired = Boolean(r.is_required) || (r.doc_key === 'surat_izin_wali' && Boolean(reg.guardian_consent_required));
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
        submitted_at = datetime('now'),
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
});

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
