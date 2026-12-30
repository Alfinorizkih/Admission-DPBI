import crypto from 'node:crypto';
import express from 'express';
import { db, hashPasswordSync, verifyPasswordSync } from '../db';
import {
  clearSessionCookie,
  extractAuthFromRequest,
  rateLimit,
  setSessionCookie,
  signSessionToken,
  writeAuditLog,
} from '../auth';
import {
  calculateAccumulatedResult,
  formatRegistrationNumber,
  requiresGuardianConsent,
  sanitizePublicResultBreakdown,
  validateDynamicFormAnswers,
} from '../../src/lib/selectionEngine';
import { triggerParticipantNotification } from '../notifications';
import type { FormFieldConfig, ResultVisibilityPolicy } from '../../src/types';

export const publicRouter = express.Router();

function parseProgramRow(row: any) {
  if (!row) return null;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    batchName: row.batch_name,
    theme: row.theme,
    description: row.description,
    objectives: row.objectives,
    targetParticipants: row.target_participants,
    quota: row.quota,
    regionScope: row.region_scope,
    requirementsSummary: JSON.parse(row.requirements_json || '[]'),
    benefitsSummary: JSON.parse(row.benefits_json || '[]'),
    schedulesSummary: JSON.parse(row.schedules_json || '[]'),
    status: row.status,
    registrationOpenAt: row.registration_open_at,
    registrationCloseAt: row.registration_close_at,
    announcementDateAt: row.announcement_date_at,
    cbtWeight: row.cbt_weight,
    videoWeight: row.video_weight,
    announcementPublished: Boolean(row.announcement_published),
    publishScoresDetail: JSON.parse(row.publish_scores_json || '{}'),
  };
}

publicRouter.get('/overview', (_req, res) => {
  const programs = db
    .prepare("SELECT * FROM programs WHERE status != 'diarsipkan' ORDER BY id DESC")
    .all()
    .map(parseProgramRow);

  const cmsRows = db.prepare('SELECT section_key, title, subtitle, body_json FROM cms_contents').all() as Array<{
    section_key: string;
    title: string;
    subtitle: string;
    body_json: string;
  }>;

  const cms: Record<string, { title: string; subtitle: string; body: unknown }> = {};
  for (const row of cmsRows) {
    cms[row.section_key] = {
      title: row.title,
      subtitle: row.subtitle,
      body: JSON.parse(row.body_json || '{}'),
    };
  }

  const announcements = db
    .prepare("SELECT id, program_id, title, category, summary, content, published_at FROM announcements WHERE is_published = 1 AND audience = 'publik' ORDER BY published_at DESC LIMIT 10")
    .all();

  const statsRow = db
    .prepare(`
      SELECT
        COUNT(*) as total_applicants,
        SUM(CASE WHEN admin_status = 'lolos' THEN 1 ELSE 0 END) as verified_applicants,
        COUNT(DISTINCT province) as total_provinces
      FROM registrations
    `)
    .get() as { total_applicants: number; verified_applicants: number; total_provinces: number };

  const graduatedRow = db
    .prepare("SELECT COUNT(*) as cnt FROM final_results WHERE final_decision = 'lulus'")
    .get() as { cnt: number };

  const activeProg = programs.find((p) => p?.status === 'dibuka') || programs[0] || null;
  let stages: unknown[] = [];
  if (activeProg) {
    stages = db
      .prepare('SELECT stage_key, title, description, schedule_start, schedule_end, instructions, scoring_mode, weight_percent FROM selection_stages WHERE program_id = ?')
      .all(activeProg.id);
  }

  const identityRow = db.prepare('SELECT * FROM site_identity WHERE id = 1').get() as any;
  const siteIdentity = identityRow
    ? {
        siteName: identityRow.site_name,
        shortName: identityRow.short_name,
        tagline: identityRow.tagline,
        logoUrl: identityRow.logo_url,
        faviconUrl: identityRow.favicon_url,
        primaryGold: identityRow.primary_gold,
        accentBrown: identityRow.accent_brown,
        satuPortalUrl: identityRow.satu_portal_url,
        footerEcosystemText: identityRow.footer_ecosystem_text,
        footerSatuText: identityRow.footer_satu_text,
        footerPoweredText: identityRow.footer_powered_text,
        socialInstagram: identityRow.social_instagram,
        socialYoutube: identityRow.social_youtube,
        socialTiktok: identityRow.social_tiktok,
        contactEmail: identityRow.contact_email,
        contactPhone: identityRow.contact_phone,
        contactAddress: identityRow.contact_address,
        seoTitle: identityRow.seo_title,
        seoDescription: identityRow.seo_description,
      }
    : null;

  const albums = db
    .prepare(`
      SELECT ga.*, m.file_url as cover_url
      FROM gallery_albums ga
      LEFT JOIN media_library m ON m.id = ga.cover_media_id
      WHERE ga.is_published = 1
      ORDER BY ga.sort_order ASC, ga.id DESC
    `)
    .all() as any[];

  const photos = db
    .prepare(`
      SELECT gp.*, m.file_url, m.alt_text, m.focal_position, m.title as media_title
      FROM gallery_photos gp
      JOIN media_library m ON m.id = gp.media_id
      ORDER BY gp.sort_order ASC, gp.id ASC
    `)
    .all() as any[];

  const galleryAlbums = albums.map((a) => ({
    id: a.id,
    title: a.title,
    description: a.description,
    activityDate: a.activity_date,
    coverMediaId: a.cover_media_id,
    coverUrl: a.cover_url || photos.find((p) => p.album_id === a.id)?.file_url || null,
    isPublished: true,
    sortOrder: a.sort_order,
    photos: photos
      .filter((p) => p.album_id === a.id)
      .map((p) => ({
        id: p.id,
        mediaId: p.media_id,
        fileUrl: p.file_url,
        altText: p.alt_text || p.media_title,
        caption: p.caption,
        focalPosition: p.focal_position || 'center center',
        sortOrder: p.sort_order,
      })),
  }));

  const articles = (
    db
      .prepare(`
        SELECT a.*, m.file_url as cover_url
        FROM cms_articles a
        LEFT JOIN media_library m ON m.id = a.cover_media_id
        WHERE a.status = 'published' OR (a.status = 'scheduled' AND a.publish_at <= datetime('now'))
        ORDER BY COALESCE(a.publish_at, a.created_at) DESC
        LIMIT 6
      `)
      .all() as any[]
  ).map((a) => ({
    id: a.id,
    slug: a.slug,
    title: a.title,
    category: a.category,
    summary: a.summary,
    content: a.content,
    coverUrl: a.cover_url,
    seoTitle: a.seo_title,
    seoDescription: a.seo_description,
    publishAt: a.publish_at,
  }));

  res.json({
    programs,
    activeProgram: activeProg,
    stages,
    cms,
    siteIdentity,
    galleryAlbums,
    articles,
    announcements,
    publicStats: {
      totalApplicants: statsRow.total_applicants,
      verifiedApplicants: statsRow.verified_applicants || 0,
      representedProvinces: statsRow.total_provinces,
      graduatedCount: graduatedRow.cnt || 0,
      totalTargetProvinces: 38,
    },
  });
});

// Autosave registration draft before final Phase A submit
publicRouter.get('/register/draft/:draftToken', (req, res) => {
  const row = db.prepare('SELECT * FROM registration_drafts WHERE draft_token = ?').get(String(req.params.draftToken)) as any;
  if (!row) return res.status(404).json({ error: 'Draft pendaftaran tidak ditemukan.' });
  res.json({
    draftToken: row.draft_token,
    programSlug: row.program_slug,
    stepNumber: row.step_number,
    answers: JSON.parse(row.answers_json || '{}'),
    guardianName: row.guardian_name || '',
    guardianPhone: row.guardian_phone || '',
    guardianConsentAccepted: Boolean(row.guardian_consent_accepted),
    updatedAt: row.updated_at,
  });
});

publicRouter.post('/register/draft', (req, res) => {
  const { draftToken, programSlug, stepNumber, answers, guardianName, guardianPhone, guardianConsentAccepted } = req.body || {};
  const token = String(draftToken || crypto.randomBytes(12).toString('hex')).replace(/[^a-zA-Z0-9_-]/g, '');
  db.prepare(`
    INSERT INTO registration_drafts (draft_token, program_slug, step_number, answers_json, guardian_name, guardian_phone, guardian_consent_accepted, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(draft_token) DO UPDATE SET
      program_slug = excluded.program_slug,
      step_number = excluded.step_number,
      answers_json = excluded.answers_json,
      guardian_name = excluded.guardian_name,
      guardian_phone = excluded.guardian_phone,
      guardian_consent_accepted = excluded.guardian_consent_accepted,
      updated_at = datetime('now')
  `).run(
    token,
    String(programSlug || 'dpbi-2027-nasional'),
    Number(stepNumber || 1),
    JSON.stringify(answers || {}),
    String(guardianName || ''),
    String(guardianPhone || ''),
    guardianConsentAccepted ? 1 : 0
  );
  res.json({ ok: true, draftToken: token, savedAt: new Date().toISOString() });
});

// Public Help / Aspirations submission
publicRouter.post('/aspirations', rateLimit('aspirations', 15, 10 * 60 * 1000), (req, res) => {
  const { senderName, senderEmail, category, subject, message } = req.body || {};
  if (!String(senderName || '').trim() || !String(senderEmail || '').trim() || !String(subject || '').trim() || !String(message || '').trim()) {
    return res.status(400).json({ error: 'Nama, email, subjek, dan isi pesan wajib diisi.' });
  }
  const ins = db
    .prepare('INSERT INTO aspirations (sender_name, sender_email, category, subject, message, status) VALUES (?, ?, ?, ?, ?, ?)')
    .run(
      String(senderName).trim(),
      String(senderEmail).trim().toLowerCase(),
      String(category || 'Pertanyaan').trim(),
      String(subject).trim(),
      String(message).trim(),
      'baru'
    );
  res.status(201).json({ id: Number(ins.lastInsertRowid), ok: true });
});

// Account Recovery (self-service identity-verified reset OR SATU-dispatched reset code)
publicRouter.post('/reset-password', rateLimit('password_reset', 10, 15 * 60 * 1000), (req, res) => {
  const { registrationNumber, verificationCode, birthDate, email, newPassword } = req.body || {};
  const passClean = String(newPassword || '').trim();
  if (passClean.length < 8) {
    return res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
  }
  const reg = db
    .prepare(`
      SELECT r.id, r.user_id, r.full_name, r.registration_number
      FROM registrations r
      WHERE UPPER(r.registration_number) = UPPER(?)
        AND UPPER(r.verification_code) = UPPER(?)
        AND LOWER(r.email) = LOWER(?)
        AND r.birth_date = ?
    `)
    .get(
      String(registrationNumber || '').trim(),
      String(verificationCode || '').trim(),
      String(email || '').trim(),
      String(birthDate || '').trim()
    ) as any;

  if (!reg) {
    return res.status(404).json({
      error: 'Data verifikasi tidak cocok. Pastikan Nomor Registrasi, Kode Verifikasi, Email, dan Tanggal Lahir sesuai saat mendaftar.',
    });
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPasswordSync(passClean), reg.user_id);
  writeAuditLog({
    actorId: reg.user_id,
    actorName: reg.full_name,
    actorRole: 'participant',
    action: 'PARTICIPANT_PASSWORD_RECOVERED',
    entityType: 'registration',
    entityId: reg.id,
    req,
  });
  res.json({ ok: true, registrationNumber: reg.registration_number });
});

publicRouter.get('/programs/:slug', (req, res) => {
  const progRow = db.prepare('SELECT * FROM programs WHERE slug = ?').get(req.params.slug);
  const program = parseProgramRow(progRow);
  if (!program) {
    return res.status(404).json({ error: 'Program seleksi tidak ditemukan.' });
  }

  const fields = (
    db
      .prepare('SELECT * FROM form_fields WHERE program_id = ? ORDER BY step_number ASC, sort_order ASC, id ASC')
      .all(program.id) as any[]
  ).map((f) => ({
    id: f.id,
    programId: f.program_id,
    stepNumber: f.step_number,
    fieldKey: f.field_key,
    label: f.label,
    fieldType: f.field_type,
    placeholder: f.placeholder,
    helpText: f.help_text,
    options: JSON.parse(f.options_json || '[]'),
    isRequired: Boolean(f.is_required),
    isCoreIdentity: Boolean(f.is_core_identity),
    validationRegex: f.validation_regex,
    condition: f.condition_json ? JSON.parse(f.condition_json) : null,
    sortOrder: f.sort_order,
  }));

  const docRequirements = (
    db
      .prepare('SELECT * FROM document_requirements WHERE program_id = ? ORDER BY sort_order ASC, id ASC')
      .all(program.id) as any[]
  ).map((d) => ({
    id: d.id,
    programId: d.program_id,
    docKey: d.doc_key,
    name: d.name,
    description: d.description,
    instructions: d.instructions,
    isRequired: Boolean(d.is_required),
    allowedFormats: JSON.parse(d.allowed_formats_json || '[]'),
    maxSizeMb: d.max_size_mb,
    templateUrl: d.template_url,
    allowRevision: Boolean(d.allow_revision),
    deadlineAt: d.deadline_at,
    sortOrder: d.sort_order,
  }));

  const stages = (
    db.prepare('SELECT * FROM selection_stages WHERE program_id = ?').all(program.id) as any[]
  ).map((s) => ({
    id: s.id,
    programId: s.program_id,
    stageKey: s.stage_key,
    title: s.title,
    description: s.description,
    scheduleStart: s.schedule_start,
    scheduleEnd: s.schedule_end,
    instructions: s.instructions,
    scoringMode: s.scoring_mode,
    weightPercent: s.weight_percent,
    videoRulesJson: s.video_rules_json ? JSON.parse(s.video_rules_json) : null,
  }));

  return res.json({ program, fields, docRequirements, stages });
});

// Direct Registration WITHOUT requiring prior login/account creation!
publicRouter.post('/register', rateLimit('register', 25, 10 * 60 * 1000), async (req, res) => {
  const { programSlug, answers, portalPassword, guardianName, guardianPhone, guardianConsentAccepted } = req.body || {};

  const progRow = db.prepare('SELECT * FROM programs WHERE slug = ?').get(String(programSlug || '')) as any;
  if (!progRow) {
    return res.status(404).json({ error: 'Program pendaftaran tidak ditemukan.' });
  }
  if (progRow.status !== 'dibuka') {
    return res.status(400).json({ error: 'Pendaftaran untuk program ini sedang tidak dibuka.' });
  }

  const fieldRows = db
    .prepare('SELECT * FROM form_fields WHERE program_id = ? ORDER BY step_number ASC, sort_order ASC')
    .all(progRow.id) as any[];
  const fields: FormFieldConfig[] = fieldRows.map((f) => ({
    id: f.id,
    programId: f.program_id,
    stepNumber: f.step_number,
    fieldKey: f.field_key,
    label: f.label,
    fieldType: f.field_type,
    placeholder: f.placeholder,
    helpText: f.help_text,
    options: JSON.parse(f.options_json || '[]'),
    isRequired: Boolean(f.is_required),
    isCoreIdentity: Boolean(f.is_core_identity),
    validationRegex: f.validation_regex,
    condition: f.condition_json ? JSON.parse(f.condition_json) : null,
    sortOrder: f.sort_order,
  }));

  const normalizedAnswers: Record<string, string> = {};
  if (answers && typeof answers === 'object') {
    for (const [k, v] of Object.entries(answers)) {
      normalizedAnswers[k] = String(v ?? '').trim();
    }
  }

  const validation = validateDynamicFormAnswers(fields, normalizedAnswers);
  if (!validation.valid) {
    return res.status(400).json({ error: 'Mohon lengkapi kolom wajib dengan format yang benar.', fieldErrors: validation.errors });
  }

  const email = (normalizedAnswers.email || '').toLowerCase();
  const whatsapp = (normalizedAnswers.whatsapp || '').replace(/\s+/g, '');
  const fullName = normalizedAnswers.fullName || '';
  const birthDate = normalizedAnswers.birthDate || '';

  if (!email || !fullName || !whatsapp) {
    return res.status(400).json({ error: 'Nama lengkap, email aktif, dan nomor WhatsApp wajib diisi.' });
  }

  const passwordToSet = String(portalPassword || '').trim();
  if (passwordToSet.length < 8) {
    return res.status(400).json({ error: 'Buat kata sandi portal minimal 8 karakter untuk mengamankan akses pendaftaran Anda.' });
  }

  const under18 = requiresGuardianConsent(birthDate);
  if (under18 && (!guardianConsentAccepted || !String(guardianName || '').trim() || !String(guardianPhone || '').trim())) {
    return res.status(400).json({
      error: 'Peserta berusia di bawah 18 tahun wajib mengisi nama orang tua/wali, nomor kontak wali, dan menyetujui pernyataan izin wali.',
    });
  }

  // Check duplicate registration on same program
  const dup = db
    .prepare('SELECT id, registration_number FROM registrations WHERE program_id = ? AND (LOWER(email) = ? OR whatsapp = ?)')
    .get(progRow.id, email, whatsapp) as { id: number; registration_number: string } | undefined;
  if (dup) {
    return res.status(409).json({
      error: `Email atau nomor WhatsApp sudah terdaftar pada program ini (${dup.registration_number}). Silakan masuk melalui Portal Peserta.`,
    });
  }

  const existingUser = db.prepare('SELECT id, user_type FROM users WHERE LOWER(email) = ?').get(email) as
    | { id: number; user_type: string }
    | undefined;
  if (existingUser && existingUser.user_type === 'staff') {
    return res.status(409).json({ error: 'Email tersebut terdaftar sebagai akun panitia. Gunakan email peserta yang berbeda.' });
  }

  const passwordHash = hashPasswordSync(passwordToSet);
  const year = new Date().getFullYear();

  const tx = db.transaction(() => {
    let userId: number;
    if (existingUser) {
      userId = existingUser.id;
    } else {
      const uRes = db
        .prepare("INSERT INTO users (email, password_hash, full_name, user_type) VALUES (?, ?, ?, 'participant')")
        .run(email, passwordHash, fullName);
      userId = Number(uRes.lastInsertRowid);
    }

    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM registrations').get() as { cnt: number };
    const nextSeq = countRow.cnt + 1;
    let regNumber = formatRegistrationNumber(year, nextSeq);
    while (db.prepare('SELECT id FROM registrations WHERE registration_number = ?').get(regNumber)) {
      regNumber = formatRegistrationNumber(year, nextSeq + Math.floor(Math.random() * 900 + 10));
    }

    const verificationCode = `VER-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const regRes = db
      .prepare(`
        INSERT INTO registrations (
          user_id, program_id, registration_number, verification_code, full_name, email, whatsapp,
          birth_place, birth_date, gender, province, city, district, address, school_or_institution,
          education_level, school_grade, school_major, education_year, org_experience, achievements,
          talents, contribution_plan, motivation, guardian_consent_required, guardian_name, guardian_phone,
          guardian_consent_accepted, data_consent_accepted, account_active, is_locked, admin_status, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'draft', datetime('now'))
      `)
      .run(
        userId,
        progRow.id,
        regNumber,
        verificationCode,
        fullName,
        email,
        whatsapp,
        normalizedAnswers.birthPlace || '',
        birthDate,
        normalizedAnswers.gender || '',
        normalizedAnswers.province || '',
        normalizedAnswers.city || '',
        normalizedAnswers.district || '',
        normalizedAnswers.address || '',
        normalizedAnswers.schoolOrInstitution || '',
        normalizedAnswers.educationLevel || '',
        normalizedAnswers.schoolGrade || '',
        normalizedAnswers.schoolMajor || '',
        normalizedAnswers.educationYear || '',
        normalizedAnswers.orgExperience || '',
        normalizedAnswers.achievements || '',
        normalizedAnswers.talents || '',
        normalizedAnswers.contributionPlan || '',
        normalizedAnswers.motivation || '',
        under18 ? 1 : 0,
        under18 ? String(guardianName || '').trim() : null,
        under18 ? String(guardianPhone || '').trim() : null,
        under18 && guardianConsentAccepted ? 1 : 0,
        normalizedAnswers.dataProcessingConsent === 'true' ? 1 : 0
      );

    const registrationId = Number(regRes.lastInsertRowid);

    const insertAns = db.prepare('INSERT INTO form_answers (registration_id, field_key, answer_value) VALUES (?, ?, ?)');
    for (const [k, v] of Object.entries(normalizedAnswers)) {
      insertAns.run(registrationId, k, v);
    }

    if (req.body?.draftToken) {
      db.prepare('DELETE FROM registration_drafts WHERE draft_token = ?').run(String(req.body.draftToken));
    }

    db.prepare("INSERT INTO cbt_records (registration_id, participation_status) VALUES (?, 'belum_dijadwalkan')").run(
      registrationId
    );
    db.prepare("INSERT INTO video_submissions (registration_id, submission_status) VALUES (?, 'belum_mengirim')").run(
      registrationId
    );
    db.prepare("INSERT INTO final_results (registration_id, final_decision) VALUES (?, 'belum_ditetapkan')").run(
      registrationId
    );

    return { userId, registrationId, regNumber, verificationCode };
  });

  const created = tx();

  writeAuditLog({
    actorId: created.userId,
    actorName: fullName,
    actorRole: 'participant',
    action: 'REGISTRATION_INITIAL_SUBMITTED',
    entityType: 'registration',
    entityId: created.registrationId,
    after: { registrationNumber: created.regNumber, programId: progRow.id },
    req,
  });

  await triggerParticipantNotification({
    userId: created.userId,
    registrationId: created.registrationId,
    email,
    templateKey: 'form_submitted',
    variables: { name: fullName, regNo: created.regNumber },
  });

  const token = signSessionToken({
    userId: created.userId,
    userType: 'participant',
    registrationId: created.registrationId,
  });
  setSessionCookie(req, res, token, 'participant');

  return res.status(201).json({
    token,
    registrationId: created.registrationId,
    registrationNumber: created.regNumber,
    verificationCode: created.verificationCode,
    fullName,
    programName: progRow.name,
    submittedAt: new Date().toISOString(),
  });
});

publicRouter.post('/login', rateLimit('participant_login', 20, 10 * 60 * 1000), (req, res) => {
  const { identifier, password } = req.body || {};
  const idClean = String(identifier || '').trim();
  const pass = String(password || '');

  if (!idClean || !pass) {
    return res.status(400).json({ error: 'Masukkan email atau nomor registrasi serta kata sandi.' });
  }

  let regRow = db
    .prepare('SELECT r.*, u.password_hash FROM registrations r JOIN users u ON u.id = r.user_id WHERE UPPER(r.registration_number) = UPPER(?)')
    .get(idClean) as any;

  if (!regRow) {
    regRow = db
      .prepare('SELECT r.*, u.password_hash FROM registrations r JOIN users u ON u.id = r.user_id WHERE LOWER(r.email) = LOWER(?) ORDER BY r.id DESC LIMIT 1')
      .get(idClean) as any;
  }

  if (!regRow || !verifyPasswordSync(pass, regRow.password_hash)) {
    return res.status(401).json({ error: 'Nomor registrasi/email atau kata sandi tidak sesuai.' });
  }

  const token = signSessionToken({
    userId: regRow.user_id,
    userType: 'participant',
    registrationId: regRow.id,
  });
  setSessionCookie(req, res, token, 'participant');

  return res.json({
    token,
    registrationNumber: regRow.registration_number,
    fullName: regRow.full_name,
  });
});

publicRouter.post('/logout', (req, res) => {
  clearSessionCookie(req, res, 'participant');
  res.json({ ok: true });
});

// Secure graduation result check (never by name alone! Requires Reg Number + Verification Code OR verified participant session)
publicRouter.post('/check-result', rateLimit('check_result', 30, 10 * 60 * 1000), (req, res) => {
  const session = extractAuthFromRequest(req, 'participant');
  const { registrationNumber, verificationCode } = req.body || {};

  let reg: any = null;
  if (session?.userType === 'participant' && session.registrationId && !registrationNumber) {
    reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(session.registrationId);
  } else {
    const regNo = String(registrationNumber || '').trim().toUpperCase();
    const verCode = String(verificationCode || '').trim().toUpperCase();
    if (!regNo || !verCode) {
      return res.status(400).json({ error: 'Masukkan Nomor Registrasi dan Kode Verifikasi resmi Anda.' });
    }
    reg = db
      .prepare('SELECT * FROM registrations WHERE UPPER(registration_number) = ? AND UPPER(verification_code) = ?')
      .get(regNo, verCode);
  }

  if (!reg) {
    return res.status(404).json({ error: 'Kombinasi Nomor Registrasi dan Kode Verifikasi tidak ditemukan.' });
  }

  const progRow = db.prepare('SELECT * FROM programs WHERE id = ?').get(reg.program_id) as any;
  if (!progRow || !progRow.announcement_published) {
    return res.status(403).json({
      error: 'Pengumuman hasil seleksi untuk program ini belum dibuka secara resmi oleh panitia.',
      announcementDateAt: progRow?.announcement_date_at || null,
    });
  }

  const finalRow = db.prepare('SELECT * FROM final_results WHERE registration_id = ?').get(reg.id) as any;
  if (!finalRow || finalRow.final_decision === 'belum_ditetapkan') {
    return res.status(404).json({
      error: 'Keputusan akhir untuk nomor registrasi Anda masih dalam proses finalisasi oleh Tim Penilai.',
    });
  }

  const policy: ResultVisibilityPolicy = JSON.parse(progRow.publish_scores_json || '{}');
  const accumulated = calculateAccumulatedResult({
    cbtScore: finalRow.cbt_score,
    videoScore: finalRow.video_score,
    cbtWeight: progRow.cbt_weight,
    videoWeight: progRow.video_weight,
  });

  const breakdown = sanitizePublicResultBreakdown(
    accumulated,
    reg.admin_status,
    finalRow.rank_order,
    finalRow.public_note,
    policy
  );

  // Only reveal strictly permitted non-sensitive info
  return res.json({
    verified: true,
    programName: progRow.name,
    programSlug: progRow.slug,
    batchName: progRow.batch_name,
    announcementDateAt: progRow.announcement_date_at,
    participant: {
      fullName: reg.full_name,
      registrationNumber: reg.registration_number,
      province: reg.province,
      schoolOrInstitution: reg.school_or_institution,
    },
    finalDecision: finalRow.final_decision,
    certificateCode: finalRow.final_decision === 'lulus' ? finalRow.certificate_code : null,
    finalizedAt: finalRow.finalized_at,
    breakdown,
  });
});

// Downloadable proof PDF via verified RegistrationNumber + VerificationCode
publicRouter.get('/result-proof.pdf', async (req, res) => {
  const regNo = String(req.query.registrationNumber || '').trim().toUpperCase();
  const verCode = String(req.query.verificationCode || '').trim().toUpperCase();
  const session = extractAuthFromRequest(req, 'participant');

  let reg: any = null;
  if (regNo && verCode) {
    reg = db
      .prepare('SELECT * FROM registrations WHERE UPPER(registration_number) = ? AND UPPER(verification_code) = ?')
      .get(regNo, verCode);
  } else if (session?.userType === 'participant' && session.registrationId) {
    reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(session.registrationId);
  }

  if (!reg) {
    return res.status(401).json({ error: 'Verifikasi identitas diperlukan untuk mengunduh bukti hasil seleksi.' });
  }

  const progRow = db.prepare('SELECT * FROM programs WHERE id = ?').get(reg.program_id) as any;
  const finalRow = db.prepare('SELECT * FROM final_results WHERE registration_id = ?').get(reg.id) as any;
  if (!progRow?.announcement_published || !finalRow || finalRow.final_decision === 'belum_ditetapkan') {
    return res.status(403).json({ error: 'Bukti hasil seleksi belum tersedia untuk diunduh.' });
  }

  const policy: ResultVisibilityPolicy = JSON.parse(progRow.publish_scores_json || '{}');
  if (!policy.allowDownloadProof) {
    return res.status(403).json({ error: 'Unduh bukti hasil seleksi dinonaktifkan oleh kebijakan program.' });
  }

  const { buildGraduationProofPdf } = await import('../pdfGenerator');
  const pdfBuffer = await buildGraduationProofPdf({
    programName: progRow.name,
    batchName: progRow.batch_name,
    announcementDate: progRow.announcement_date_at,
    registrationNumber: reg.registration_number,
    verificationCode: reg.verification_code,
    fullName: reg.full_name,
    province: reg.province,
    schoolOrInstitution: reg.school_or_institution,
    adminStatus: reg.admin_status,
    cbtScore: finalRow.cbt_score,
    videoScore: finalRow.video_score,
    cbtWeight: progRow.cbt_weight,
    videoWeight: progRow.video_weight,
    rankOrder: finalRow.rank_order,
    finalDecision: finalRow.final_decision,
    publicNote: finalRow.public_note,
    certificateCode: finalRow.certificate_code,
    policy,
  });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="Hasil-Seleksi-${reg.registration_number}.pdf"`);
  res.send(pdfBuffer);
});
