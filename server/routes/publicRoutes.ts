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
import { dispatchEmailNotification, isSatuApiConfigured } from '../satuAdapter';
import {
  calculateAccumulatedResult,
  formatRegistrationNumber,
  requiresGuardianConsent,
  sanitizePublicResultBreakdown,
  validateDynamicFormAnswers,
  validatePasswordStrength,
} from '../../src/lib/selectionEngine';
import { triggerParticipantNotification } from '../notifications';
import type { FormFieldConfig, ResultVisibilityPolicy } from '../../src/types';

export const publicRouter = express.Router();

function getSetting(key: string, fallback = ''): string {
  const row = db.prepare('SELECT setting_value FROM system_settings WHERE setting_key = ?').get(key) as { setting_value: string } | undefined;
  return row ? row.setting_value : fallback;
}

function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100000, 999999));
}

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

publicRouter.get('/session-status', (req, res) => {
  const payload = extractAuthFromRequest(req, 'participant');
  if (!payload) {
    return res.json({ authenticated: false, unreadNotificationsCount: 0 });
  }
  const user = db.prepare('SELECT id, token_version FROM users WHERE id = ?').get(payload.userId) as
    | { id: number; token_version: number }
    | undefined;
  if (!user || (payload.tokenVersion !== undefined && user.token_version !== payload.tokenVersion)) {
    return res.json({ authenticated: false, unreadNotificationsCount: 0 });
  }
  const unread = (
    db.prepare("SELECT COUNT(*) as cnt FROM notifications WHERE user_id = ? AND channel = 'in_app' AND read_at IS NULL").get(user.id) as {
      cnt: number;
    }
  ).cnt;
  return res.json({ authenticated: true, unreadNotificationsCount: unread });
});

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
    stages = (
      db
        .prepare('SELECT id, program_id, stage_key, title, description, schedule_start, schedule_end, instructions, scoring_mode, weight_percent FROM selection_stages WHERE program_id = ?')
        .all(activeProg.id) as any[]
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
    }));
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

  const featuredPrograms = (
    db
      .prepare(`
        SELECT fp.*, m.file_url as cover_url
        FROM featured_programs fp
        LEFT JOIN media_library m ON m.id = fp.cover_media_id
        WHERE fp.is_active = 1
        ORDER BY fp.sort_order ASC, fp.id ASC
      `)
      .all() as any[]
  ).map((fp) => ({
    id: fp.id,
    slug: fp.slug,
    title: fp.title,
    tagline: fp.tagline,
    description: fp.description,
    objectives: fp.objectives,
    targetAudience: fp.target_audience,
    activityFormat: fp.activity_format,
    sampleActivities: JSON.parse(fp.sample_activities_json || '[]'),
    contributionInfo: fp.contribution_info,
    coverMediaId: fp.cover_media_id,
    coverUrl: fp.cover_url,
    isActive: Boolean(fp.is_active),
    sortOrder: fp.sort_order,
  }));

  const testimonials = (
    db
      .prepare('SELECT * FROM testimonials WHERE is_published = 1 ORDER BY sort_order ASC, id ASC')
      .all() as any[]
  ).map((t) => ({
    id: t.id,
    personName: t.person_name,
    roleOrBatch: t.role_or_batch,
    province: t.province,
    quote: t.quote,
    avatarUrl: t.avatar_url,
    isPublished: true,
    sortOrder: t.sort_order,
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
    featuredPrograms,
    testimonials,
    systemSettings: {
      requireEmailVerification: getSetting('require_email_verification', '1') === '1',
      chatRetentionDays: Number(getSetting('chat_retention_days', '7')) || 7,
    },
    publicStats: {
      totalApplicants: statsRow.total_applicants,
      verifiedApplicants: statsRow.verified_applicants || 0,
      representedProvinces: statsRow.total_provinces,
      graduatedCount: graduatedRow.cnt || 0,
      totalTargetProvinces: 38,
    },
  });
});

// Autosave registration draft before final Phase A submit (with conflict detection)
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
  const { draftToken, programSlug, stepNumber, answers, guardianName, guardianPhone, guardianConsentAccepted, expectedUpdatedAt } = req.body || {};
  const token = String(draftToken || crypto.randomBytes(12).toString('hex')).replace(/[^a-zA-Z0-9_-]/g, '');

  if (draftToken && expectedUpdatedAt) {
    const cur = db.prepare('SELECT updated_at FROM registration_drafts WHERE draft_token = ?').get(token) as { updated_at: string } | undefined;
    if (cur && cur.updated_at > String(expectedUpdatedAt)) {
      return res.status(409).json({
        error: 'Terdapat versi draf yang lebih baru tersimpan di perangkat/tab lain.',
        serverUpdatedAt: cur.updated_at,
      });
    }
  }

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
  const row = db.prepare('SELECT updated_at FROM registration_drafts WHERE draft_token = ?').get(token) as { updated_at: string };
  res.json({ ok: true, draftToken: token, updatedAt: row.updated_at, savedAt: new Date().toISOString() });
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

// Account Auth: Register with 12-char strong password + Email OTP Verification
publicRouter.post('/auth/register', rateLimit('auth_register', 15, 10 * 60 * 1000), async (req, res) => {
  const { fullName, email, password, confirmPassword } = req.body || {};
  const nameClean = String(fullName || '').trim();
  const emailClean = String(email || '').trim().toLowerCase();
  const pass = String(password || '');

  if (!nameClean || !emailClean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
    return res.status(400).json({ error: 'Nama lengkap dan alamat email yang valid wajib diisi.' });
  }
  if (confirmPassword !== undefined && pass !== String(confirmPassword)) {
    return res.status(400).json({ error: 'Konfirmasi kata sandi tidak cocok.' });
  }
  const strength = validatePasswordStrength(pass, { email: emailClean, fullName: nameClean });
  if (!strength.valid) {
    return res.status(400).json({ error: strength.errors[0], passwordErrors: strength.errors });
  }

  const existing = db.prepare('SELECT id, user_type, email_verified_at FROM users WHERE LOWER(email) = ?').get(emailClean) as any;
  if (existing && existing.email_verified_at) {
    return res.status(409).json({ error: 'Email tersebut sudah terdaftar. Silakan masuk menggunakan akun Anda.' });
  }
  if (existing && existing.user_type === 'staff') {
    return res.status(409).json({ error: 'Email tersebut terdaftar sebagai akun panitia.' });
  }

  const passHash = hashPasswordSync(pass);
  const requireVerify = getSetting('require_email_verification', '1') === '1';

  let userId: number;
  if (existing) {
    userId = existing.id;
    db.prepare('UPDATE users SET full_name = ?, password_hash = ? WHERE id = ?').run(nameClean, passHash, userId);
  } else {
    const ins = db
      .prepare(`
        INSERT INTO users (email, password_hash, full_name, user_type, email_verified_at, token_version)
        VALUES (?, ?, ?, 'participant', ${requireVerify ? 'NULL' : "datetime('now')"}, 1)
      `)
      .run(emailClean, passHash, nameClean);
    userId = Number(ins.lastInsertRowid);
  }

  if (!requireVerify) {
    const token = signSessionToken({ userId, userType: 'participant', tokenVersion: 1 });
    setSessionCookie(req, res, token, 'participant');
    return res.status(201).json({ ok: true, requiresVerification: false, token, email: emailClean, fullName: nameClean });
  }

  const otp = generateSixDigitOtp();
  const otpHash = hashPasswordSync(otp);
  db.prepare(`
    INSERT INTO email_verifications (user_id, email, otp_hash, expires_at)
    VALUES (?, ?, ?, datetime('now', '+15 minutes'))
  `).run(userId, emailClean, otpHash);

  await dispatchEmailNotification({
    to: emailClean,
    subject: '[ADMISSION DPBI] Kode Verifikasi Akun Anda',
    bodyText: `Halo ${nameClean},\n\nKode OTP verifikasi akun ADMISSION DPBI Anda adalah: ${otp}\nKode ini berlaku selama 15 menit dan tidak untuk dibagikan kepada siapa pun.`,
    templateKey: 'email_otp_verification',
  });

  return res.status(201).json({
    ok: true,
    requiresVerification: true,
    email: emailClean,
    fullName: nameClean,
    // Preview fallback only surfaced when no live SMTP/SATU email provider is configured
    previewOtp: !isSatuApiConfigured() ? otp : undefined,
  });
});

publicRouter.post('/auth/verify-email', rateLimit('auth_verify_otp', 20, 10 * 60 * 1000), (req, res) => {
  const { email, otp } = req.body || {};
  const emailClean = String(email || '').trim().toLowerCase();
  const otpClean = String(otp || '').trim();
  if (!emailClean || !/^\d{6}$/.test(otpClean)) {
    return res.status(400).json({ error: 'Masukkan email dan kode OTP 6 digit yang valid.' });
  }

  const user = db.prepare("SELECT * FROM users WHERE LOWER(email) = ? AND user_type = 'participant'").get(emailClean) as any;
  if (!user) {
    return res.status(400).json({ error: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.' });
  }

  const latestOtp = db
    .prepare(`
      SELECT * FROM email_verifications
      WHERE user_id = ? AND verified_at IS NULL AND expires_at > datetime('now')
      ORDER BY id DESC LIMIT 1
    `)
    .get(user.id) as any;

  if (!latestOtp || !verifyPasswordSync(otpClean, latestOtp.otp_hash)) {
    return res.status(400).json({ error: 'Kode verifikasi tidak valid atau sudah kedaluwarsa.' });
  }

  db.prepare("UPDATE email_verifications SET verified_at = datetime('now') WHERE id = ?").run(latestOtp.id);
  db.prepare("UPDATE users SET email_verified_at = datetime('now') WHERE id = ?").run(user.id);

  const reg = db.prepare('SELECT id, registration_number FROM registrations WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(user.id) as any;
  const token = signSessionToken({
    userId: user.id,
    userType: 'participant',
    registrationId: reg?.id,
    tokenVersion: user.token_version || 1,
  });
  setSessionCookie(req, res, token, 'participant');

  return res.json({
    ok: true,
    token,
    fullName: user.full_name,
    registrationNumber: reg?.registration_number || null,
  });
});

publicRouter.post('/auth/resend-otp', rateLimit('auth_resend_otp', 5, 10 * 60 * 1000), async (req, res) => {
  const emailClean = String(req.body?.email || '').trim().toLowerCase();
  const user = db.prepare("SELECT id, full_name, email_verified_at FROM users WHERE LOWER(email) = ? AND user_type = 'participant'").get(emailClean) as any;
  if (!user || user.email_verified_at) {
    return res.json({ ok: true, message: 'Jika email terdaftar dan belum terverifikasi, kode OTP baru telah dikirimkan.' });
  }
  const otp = generateSixDigitOtp();
  db.prepare("INSERT INTO email_verifications (user_id, email, otp_hash, expires_at) VALUES (?, ?, ?, datetime('now', '+15 minutes'))").run(
    user.id,
    emailClean,
    hashPasswordSync(otp)
  );
  await dispatchEmailNotification({
    to: emailClean,
    subject: '[ADMISSION DPBI] Kode Verifikasi Baru',
    bodyText: `Kode OTP baru Anda: ${otp} (berlaku 15 menit).`,
    templateKey: 'email_otp_verification',
  });
  return res.json({
    ok: true,
    message: 'Kode OTP baru telah dikirim ke email Anda.',
    previewOtp: !isSatuApiConfigured() ? otp : undefined,
  });
});

// Forgot password via single-use Email OTP (anti-enumeration + session revocation)
publicRouter.post('/auth/forgot-password', rateLimit('forgot_password', 8, 15 * 60 * 1000), async (req, res) => {
  const emailClean = String(req.body?.email || '').trim().toLowerCase();
  const user = db.prepare("SELECT id, full_name FROM users WHERE LOWER(email) = ? AND user_type = 'participant'").get(emailClean) as any;

  let previewOtp: string | undefined;
  if (user) {
    const otp = generateSixDigitOtp();
    db.prepare("INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES (?, ?, datetime('now', '+15 minutes'))").run(
      user.id,
      hashPasswordSync(otp)
    );
    await dispatchEmailNotification({
      to: emailClean,
      subject: '[ADMISSION DPBI] Reset Kata Sandi Portal',
      bodyText: `Halo ${user.full_name},\n\nGunakan kode OTP berikut untuk mengatur ulang kata sandi Anda: ${otp}\nBerlaku 15 menit. Jangan bagikan kode ini kepada siapa pun.`,
      templateKey: 'password_reset_otp',
    });
    if (!isSatuApiConfigured()) previewOtp = otp;
  }

  return res.json({
    ok: true,
    message: 'Jika alamat email terdaftar di ADMISSION DPBI, instruksi dan kode OTP atur ulang kata sandi telah dikirim.',
    previewOtp,
  });
});

publicRouter.post('/auth/reset-password-otp', rateLimit('reset_password_otp', 10, 15 * 60 * 1000), (req, res) => {
  const { email, otp, newPassword, confirmPassword } = req.body || {};
  const emailClean = String(email || '').trim().toLowerCase();
  const otpClean = String(otp || '').trim();
  const passClean = String(newPassword || '');

  if (confirmPassword !== undefined && passClean !== String(confirmPassword)) {
    return res.status(400).json({ error: 'Konfirmasi kata sandi baru tidak cocok.' });
  }

  const user = db.prepare("SELECT id, full_name, email FROM users WHERE LOWER(email) = ? AND user_type = 'participant'").get(emailClean) as any;
  if (!user) {
    return res.status(400).json({ error: 'Kode verifikasi reset kata sandi tidak valid atau telah kedaluwarsa.' });
  }

  const strength = validatePasswordStrength(passClean, { email: user.email, fullName: user.full_name });
  if (!strength.valid) {
    return res.status(400).json({ error: strength.errors[0], passwordErrors: strength.errors });
  }

  const resetRow = db
    .prepare("SELECT * FROM password_resets WHERE user_id = ? AND used_at IS NULL AND expires_at > datetime('now') ORDER BY id DESC LIMIT 1")
    .get(user.id) as any;

  if (!resetRow || !verifyPasswordSync(otpClean, resetRow.code_hash)) {
    return res.status(400).json({ error: 'Kode OTP reset tidak sesuai atau sudah kedaluwarsa.' });
  }

  db.transaction(() => {
    db.prepare("UPDATE password_resets SET used_at = datetime('now') WHERE id = ?").run(resetRow.id);
    db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(
      hashPasswordSync(passClean),
      user.id
    );
  })();

  writeAuditLog({
    actorId: user.id,
    actorName: user.full_name,
    actorRole: 'participant',
    action: 'PARTICIPANT_PASSWORD_RESET_OTP',
    entityType: 'user',
    entityId: user.id,
    req,
  });

  return res.json({ ok: true, message: 'Kata sandi berhasil diperbarui dan seluruh sesi lama telah dicabut.' });
});

// Account Recovery (self-service identity-verified reset OR SATU-dispatched reset code)
publicRouter.post('/reset-password', rateLimit('password_reset', 10, 15 * 60 * 1000), (req, res) => {
  const { registrationNumber, verificationCode, birthDate, email, newPassword } = req.body || {};
  const passClean = String(newPassword || '').trim();
  const strength = validatePasswordStrength(passClean, { email: String(email || '') });
  if (!strength.valid) {
    return res.status(400).json({ error: strength.errors[0] });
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

  db.prepare('UPDATE users SET password_hash = ?, token_version = token_version + 1, failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(
    hashPasswordSync(passClean),
    reg.user_id
  );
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

// Direct Registration OR Logged-In Account Registration
publicRouter.post('/register', rateLimit('register', 25, 10 * 60 * 1000), async (req, res) => {
  const {
    programSlug,
    answers,
    portalPassword,
    guardianName,
    guardianPhone,
    guardianConsentAccepted,
    nisn,
    featuredPrograms,
    dpbiKnowledge,
    orgDetails,
    achievementDetails,
    availabilityStatus,
  } = req.body || {};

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

  const loggedInSession = extractAuthFromRequest(req, 'participant');
  let loggedInUser: any = null;
  if (loggedInSession?.userId) {
    loggedInUser = db.prepare('SELECT * FROM users WHERE id = ?').get(loggedInSession.userId);
  }

  const email = (loggedInUser?.email || normalizedAnswers.email || '').toLowerCase();
  const whatsapp = (normalizedAnswers.whatsapp || '').replace(/\s+/g, '');
  const fullName = normalizedAnswers.fullName || loggedInUser?.full_name || '';
  const birthDate = normalizedAnswers.birthDate || '';
  const cleanNisn = String(nisn || normalizedAnswers.nisn || '').replace(/\s+/g, '');

  if (!email || !fullName || !whatsapp) {
    return res.status(400).json({ error: 'Nama lengkap, email aktif, dan nomor WhatsApp wajib diisi.' });
  }
  if (cleanNisn && !/^\d{10}$/.test(cleanNisn)) {
    return res.status(400).json({ error: 'NISN harus terdiri dari tepat 10 digit angka.' });
  }

  let passwordHash = loggedInUser?.password_hash || '';
  if (!loggedInUser) {
    const passwordToSet = String(portalPassword || '').trim();
    const strength = validatePasswordStrength(passwordToSet, { email, fullName });
    if (!strength.valid) {
      return res.status(400).json({ error: strength.errors[0] });
    }
    passwordHash = hashPasswordSync(passwordToSet);
  }

  const under18 = requiresGuardianConsent(birthDate);
  if (under18 && (!guardianConsentAccepted || !String(guardianName || '').trim() || !String(guardianPhone || '').trim())) {
    return res.status(400).json({
      error: 'Peserta berusia di bawah 18 tahun wajib mengisi nama orang tua/wali, nomor kontak wali, dan menyetujui pernyataan izin wali.',
    });
  }

  // Prevent duplicate registration per batch/program
  const dup = db
    .prepare('SELECT id, registration_number FROM registrations WHERE program_id = ? AND (LOWER(email) = ? OR whatsapp = ?)')
    .get(progRow.id, email, whatsapp) as { id: number; registration_number: string } | undefined;
  if (dup) {
    return res.status(409).json({
      error: `Email atau nomor WhatsApp sudah terdaftar pada program ini (${dup.registration_number}). Silakan masuk melalui Portal Peserta.`,
    });
  }

  const existingUser = loggedInUser
    ? loggedInUser
    : (db.prepare('SELECT id, user_type, token_version FROM users WHERE LOWER(email) = ?').get(email) as any);

  if (existingUser && existingUser.user_type === 'staff') {
    return res.status(409).json({ error: 'Email tersebut terdaftar sebagai akun panitia. Gunakan email peserta yang berbeda.' });
  }

  const year = new Date().getFullYear();
  const fpList = Array.isArray(featuredPrograms)
    ? featuredPrograms
    : normalizedAnswers.featuredPrograms
      ? normalizedAnswers.featuredPrograms.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  const tx = db.transaction(() => {
    let userId: number;
    let tokenVersion = 1;
    if (existingUser) {
      userId = existingUser.id;
      tokenVersion = existingUser.token_version || 1;
    } else {
      const uRes = db
        .prepare("INSERT INTO users (email, password_hash, full_name, user_type, email_verified_at, token_version) VALUES (?, ?, ?, 'participant', datetime('now'), 1)")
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
          guardian_consent_accepted, data_consent_accepted, nisn, featured_programs_json, dpbi_knowledge,
          org_details_json, achievement_details_json, availability_status, consent_privacy_terms,
          account_active, is_locked, admin_status, submitted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'draft', datetime('now'))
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
        normalizedAnswers.dataProcessingConsent === 'true' ? 1 : 0,
        cleanNisn,
        JSON.stringify(fpList),
        String(dpbiKnowledge || normalizedAnswers.dpbiKnowledge || ''),
        JSON.stringify(orgDetails || {}),
        JSON.stringify(achievementDetails || {}),
        String(availabilityStatus || normalizedAnswers.availabilityStatus || 'Siap dan Sanggup'),
        normalizedAnswers.integrityAgreement === 'true' ? 1 : 0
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

    return { userId, tokenVersion, registrationId, regNumber, verificationCode };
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
    tokenVersion: created.tokenVersion,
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
  const { identifier, password, rememberMe } = req.body || {};
  const idClean = String(identifier || '').trim();
  const pass = String(password || '');

  if (!idClean || !pass) {
    return res.status(400).json({ error: 'Masukkan email atau nomor registrasi serta kata sandi.' });
  }

  let userRow: any = null;
  let regRow: any = null;

  regRow = db
    .prepare('SELECT r.*, u.id as u_id, u.email as u_email, u.full_name as u_full_name, u.password_hash, u.email_verified_at, u.token_version, u.failed_login_attempts, u.locked_until FROM registrations r JOIN users u ON u.id = r.user_id WHERE UPPER(r.registration_number) = UPPER(?)')
    .get(idClean) as any;

  if (regRow) {
    userRow = {
      id: regRow.u_id,
      email: regRow.u_email,
      full_name: regRow.u_full_name,
      password_hash: regRow.password_hash,
      email_verified_at: regRow.email_verified_at,
      token_version: regRow.token_version,
      failed_login_attempts: regRow.failed_login_attempts,
      locked_until: regRow.locked_until,
    };
  } else {
    userRow = db
      .prepare("SELECT * FROM users WHERE LOWER(email) = LOWER(?) AND user_type = 'participant'")
      .get(idClean) as any;
    if (userRow) {
      regRow = db.prepare('SELECT * FROM registrations WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userRow.id) as any;
    }
  }

  if (!userRow) {
    return res.status(401).json({ error: 'Kredensial tidak sesuai. Periksa kembali email/nomor registrasi dan kata sandi Anda.' });
  }

  if (userRow.locked_until && userRow.locked_until > new Date().toISOString().replace('T', ' ').slice(0, 19)) {
    return res.status(423).json({
      error: 'Akun sementara dikunci 15 menit karena terlalu banyak percobaan gagal. Gunakan Lupa Kata Sandi untuk pemulihan segera.',
    });
  }

  if (!verifyPasswordSync(pass, userRow.password_hash)) {
    const nextFail = Number(userRow.failed_login_attempts || 0) + 1;
    if (nextFail >= 5) {
      db.prepare("UPDATE users SET failed_login_attempts = ?, locked_until = datetime('now', '+15 minutes') WHERE id = ?").run(
        nextFail,
        userRow.id
      );
      return res.status(423).json({
        error: 'Percobaan masuk gagal 5 kali. Akun dikunci sementara selama 15 menit demi keamanan.',
      });
    }
    db.prepare('UPDATE users SET failed_login_attempts = ? WHERE id = ?').run(nextFail, userRow.id);
    return res.status(401).json({ error: 'Kredensial tidak sesuai. Periksa kembali email/nomor registrasi dan kata sandi Anda.' });
  }

  const requireVerify = getSetting('require_email_verification', '1') === '1';
  if (requireVerify && !userRow.email_verified_at && !regRow) {
    return res.status(403).json({
      error: 'Email Anda belum diverifikasi. Masukkan kode OTP yang dikirim saat pendaftaran akun.',
      requiresEmailVerification: true,
      email: userRow.email,
    });
  }

  db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(userRow.id);

  const ttlSeconds = rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 12;
  const token = signSessionToken(
    {
      userId: userRow.id,
      userType: 'participant',
      registrationId: regRow?.id,
      tokenVersion: userRow.token_version || 1,
    },
    ttlSeconds
  );
  setSessionCookie(req, res, token, 'participant', ttlSeconds);

  return res.json({
    token,
    registrationNumber: regRow?.registration_number || null,
    fullName: regRow?.full_name || userRow.full_name,
    hasRegistration: Boolean(regRow),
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
