import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { PRIVATE_VAULT_DIR, db, hashPasswordSync, purgeExpiredSupportMessages, verifyPasswordSync } from '../db';
import {
  type AuthenticatedRequest,
  clearSessionCookie,
  extractAuthFromRequest,
  rateLimit,
  requirePermission,
  requireStaff,
  setSessionCookie,
  signSessionToken,
  writeAuditLog,
} from '../auth';
import {
  ADMIN_ROLE_LABELS,
  ROLE_PERMISSIONS,
  calculateAccumulatedResult,
  computeProvisionalRanking,
  validateStageWeights,
} from '../../src/lib/selectionEngine';
import {
  dispatchEmailNotification,
  fetchPrivateDocumentStream,
  inspectSatuGatewayStatus,
  submitPersonaliaToSatu,
} from '../satuAdapter';
import { triggerParticipantNotification } from '../notifications';
import { buildAdminReportPdf } from '../pdfGenerator';
import { adminCmsRouter } from './adminCmsRoutes';
import type { AdminRoleKey, DuplicateWarning } from '../../src/types';

export const adminRouter = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const chatUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024 } });

function getStaffDisplay(userId: number) {
  const row = db
    .prepare('SELECT u.id, u.full_name, u.email, s.role_key FROM users u JOIN staff_accounts s ON s.user_id = u.id WHERE u.id = ?')
    .get(userId) as { id: number; full_name: string; email: string; role_key: AdminRoleKey } | undefined;
  return row;
}

function findDuplicateWarnings(reg: any): DuplicateWarning[] {
  const warnings: DuplicateWarning[] = [];
  const others = db
    .prepare('SELECT id, registration_number, full_name, email, nisn, birth_date FROM registrations WHERE id != ?')
    .all(reg.id) as Array<{ id: number; registration_number: string; full_name: string; email: string; nisn: string; birth_date: string }>;

  const regEmail = String(reg.email || '').trim().toLowerCase();
  const regNisn = String(reg.nisn || '').trim();
  const regName = String(reg.full_name || '').trim().toLowerCase();
  const regDob = String(reg.birth_date || '').trim();

  for (const o of others) {
    if (regEmail && String(o.email || '').trim().toLowerCase() === regEmail) {
      warnings.push({
        matchType: 'email',
        otherRegistrationId: o.id,
        otherRegistrationNumber: o.registration_number,
        otherFullName: o.full_name,
        reason: `Email sama dengan pendaftaran ${o.registration_number}`,
      });
    } else if (regNisn && String(o.nisn || '').trim() === regNisn) {
      warnings.push({
        matchType: 'nisn',
        otherRegistrationId: o.id,
        otherRegistrationNumber: o.registration_number,
        otherFullName: o.full_name,
        reason: `NISN sama (${regNisn}) dengan pendaftaran ${o.registration_number}`,
      });
    } else if (
      regName &&
      regDob &&
      String(o.full_name || '').trim().toLowerCase() === regName &&
      String(o.birth_date || '').trim() === regDob
    ) {
      warnings.push({
        matchType: 'name_birthdate',
        otherRegistrationId: o.id,
        otherRegistrationNumber: o.registration_number,
        otherFullName: o.full_name,
        reason: `Nama & tanggal lahir identik dengan ${o.registration_number}`,
      });
    }
  }
  return warnings;
}

adminRouter.get('/auth-state', (req, res) => {
  const staffCount = (db.prepare('SELECT COUNT(*) as cnt FROM staff_accounts').get() as { cnt: number }).cnt;
  const envPasscodeSet = Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim());
  let staffProfile: Record<string, any> | null = null;
  const session = extractAuthFromRequest(req, 'staff');
  if (session) {
    const staff = getStaffDisplay(session.userId);
    if (staff) {
      staffProfile = {
        userId: staff.id,
        fullName: staff.full_name,
        email: staff.email,
        roleKey: staff.role_key,
        roleLabel: ADMIN_ROLE_LABELS[staff.role_key],
        permissions: ROLE_PERMISSIONS[staff.role_key],
      };
    }
  }
  res.json({
    needsBootstrap: staffCount === 0 && !envPasscodeSet,
    envPasscodeConfigured: envPasscodeSet,
    staff: staffProfile,
  });
});

// One-time First-Run Super Admin Setup/Claim (locks itself permanently once claimed)
adminRouter.post('/bootstrap', rateLimit('admin_bootstrap', 10, 15 * 60 * 1000), (req, res) => {
  const envPasscodeSet = Boolean((process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim());
  if (envPasscodeSet) {
    return res.status(403).json({ error: 'Bootstrap dinonaktifkan karena ADMIN_BOOTSTRAP_PASSCODE sudah dikonfigurasi di server.' });
  }

  const staffCount = (db.prepare('SELECT COUNT(*) as cnt FROM staff_accounts').get() as { cnt: number }).cnt;
  if (staffCount > 0) {
    return res.status(403).json({ error: 'Super Admin sudah diklaim sebelumnya. Silakan login menggunakan akun panitia.' });
  }

  const { fullName, email, password } = req.body || {};
  const emailClean = String(email || '').trim().toLowerCase();
  const nameClean = String(fullName || '').trim();
  const passClean = String(password || '');

  if (!nameClean || !emailClean || passClean.length < 8) {
    return res.status(400).json({ error: 'Nama lengkap, email aktif, dan kata sandi minimal 8 karakter wajib diisi.' });
  }

  const passHash = hashPasswordSync(passClean);
  const tx = db.transaction(() => {
    const stillCount = (db.prepare('SELECT COUNT(*) as cnt FROM staff_accounts').get() as { cnt: number }).cnt;
    if (stillCount > 0) throw new Error('ALREADY_CLAIMED');
    const uRes = db
      .prepare("INSERT INTO users (email, password_hash, full_name, user_type) VALUES (?, ?, ?, 'staff')")
      .run(emailClean, passHash, nameClean);
    const userId = Number(uRes.lastInsertRowid);
    db.prepare("INSERT INTO staff_accounts (user_id, role_key, is_active) VALUES (?, 'super_admin', 1)").run(userId);
    return userId;
  });

  try {
    const userId = tx();
    writeAuditLog({
      actorId: userId,
      actorName: nameClean,
      actorRole: 'super_admin',
      action: 'SUPER_ADMIN_CLAIMED',
      entityType: 'staff_account',
      entityId: userId,
      req,
    });
    const token = signSessionToken({ userId, userType: 'staff', roleKey: 'super_admin' });
    setSessionCookie(req, res, token, 'staff');
    return res.status(201).json({
      token,
      staff: {
        userId,
        fullName: nameClean,
        email: emailClean,
        roleKey: 'super_admin',
        roleLabel: ADMIN_ROLE_LABELS.super_admin,
        permissions: ROLE_PERMISSIONS.super_admin,
      },
    });
  } catch {
    return res.status(409).json({ error: 'Super Admin sudah diklaim.' });
  }
});

adminRouter.post('/login', rateLimit('admin_login', 20, 10 * 60 * 1000), (req, res) => {
  const { email, password } = req.body || {};
  const emailClean = String(email || '').trim().toLowerCase();
  const passClean = String(password || '');

  if (!emailClean || !passClean) {
    return res.status(400).json({ error: 'Email dan kata sandi panitia wajib diisi.' });
  }

  // Optional environment passcode override for Super Admin
  const envPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
  if (envPasscode && passClean === envPasscode) {
    let existing = db
      .prepare("SELECT u.id, u.full_name, u.email, s.role_key FROM users u JOIN staff_accounts s ON s.user_id = u.id WHERE LOWER(u.email) = ?")
      .get(emailClean) as any;
    if (!existing) {
      const uRes = db
        .prepare("INSERT INTO users (email, password_hash, full_name, user_type) VALUES (?, ?, ?, 'staff')")
        .run(emailClean, hashPasswordSync(passClean), 'Super Admin DPBI');
      const userId = Number(uRes.lastInsertRowid);
      db.prepare("INSERT INTO staff_accounts (user_id, role_key, is_active) VALUES (?, 'super_admin', 1)").run(userId);
      existing = { id: userId, full_name: 'Super Admin DPBI', email: emailClean, role_key: 'super_admin' };
    }
    const token = signSessionToken({ userId: existing.id, userType: 'staff', roleKey: existing.role_key });
    setSessionCookie(req, res, token, 'staff');

    return res.json({
      token,
      staff: {
        userId: existing.id,
        fullName: existing.full_name,
        email: existing.email,
        roleKey: existing.role_key,
        roleLabel: ADMIN_ROLE_LABELS[existing.role_key as AdminRoleKey],
        permissions: ROLE_PERMISSIONS[existing.role_key as AdminRoleKey],
      },
    });
  }

  const row = db
    .prepare(
      "SELECT u.id, u.full_name, u.email, u.password_hash, s.role_key, s.is_active FROM users u JOIN staff_accounts s ON s.user_id = u.id WHERE LOWER(u.email) = ? AND u.user_type = 'staff'"
    )
    .get(emailClean) as any;

  if (!row || !row.is_active || !verifyPasswordSync(passClean, row.password_hash)) {
    return res.status(401).json({ error: 'Kredensial panitia tidak valid atau akun tidak aktif.' });
  }

  const roleKey = row.role_key as AdminRoleKey;
  const token = signSessionToken({ userId: row.id, userType: 'staff', roleKey });
  setSessionCookie(req, res, token, 'staff');

  return res.json({
    token,
    staff: {
      userId: row.id,
      fullName: row.full_name,
      email: row.email,
      roleKey,
      roleLabel: ADMIN_ROLE_LABELS[roleKey],
      permissions: ROLE_PERMISSIONS[roleKey],
    },
  });
});

adminRouter.post('/logout', (req, res) => {
  clearSessionCookie(req, res, 'staff');
  res.json({ ok: true });
});

adminRouter.use(requireStaff);
adminRouter.use(adminCmsRouter);

adminRouter.get('/me', (req: AuthenticatedRequest, res) => {
  const staff = getStaffDisplay(req.auth!.userId);
  if (!staff) return res.status(401).json({ error: 'Sesi panitia tidak valid.' });
  return res.json({
    userId: staff.id,
    fullName: staff.full_name,
    email: staff.email,
    roleKey: staff.role_key,
    roleLabel: ADMIN_ROLE_LABELS[staff.role_key],
    permissions: ROLE_PERMISSIONS[staff.role_key],
  });
});

// A. Overview
adminRouter.get('/overview', requirePermission('overview'), (req, res) => {
  const programId = req.query.programId ? Number(req.query.programId) : null;
  const whereProg = programId ? 'WHERE r.program_id = ?' : '';
  const args = programId ? [programId] : [];

  const counts = db
    .prepare(`
      SELECT
        COUNT(*) as totalApplicants,
        SUM(CASE WHEN r.account_active = 1 THEN 1 ELSE 0 END) as totalActive,
        SUM(CASE WHEN r.admin_status = 'menunggu_verifikasi' THEN 1 ELSE 0 END) as pendingVerification,
        SUM(CASE WHEN r.admin_status = 'perlu_perbaikan' THEN 1 ELSE 0 END) as needsRevision,
        SUM(CASE WHEN r.admin_status = 'lolos' THEN 1 ELSE 0 END) as passedAdmin,
        SUM(CASE WHEN c.participation_status = 'selesai_dinilai' THEN 1 ELSE 0 END) as completedCbt,
        SUM(CASE WHEN v.submission_status IN ('sudah_mengirim','menunggu_pemeriksaan','diterima') THEN 1 ELSE 0 END) as submittedVideo,
        SUM(CASE WHEN f.final_decision != 'belum_ditetapkan' THEN 1 ELSE 0 END) as finalizedCount,
        SUM(CASE WHEN f.final_decision = 'lulus' THEN 1 ELSE 0 END) as graduatedCount
      FROM registrations r
      LEFT JOIN cbt_records c ON c.registration_id = r.id
      LEFT JOIN video_submissions v ON v.registration_id = r.id
      LEFT JOIN final_results f ON f.registration_id = r.id
      ${whereProg}
    `)
    .get(...args) as any;

  const byProvince = db
    .prepare(`
      SELECT province, COUNT(*) as total,
        SUM(CASE WHEN admin_status = 'lolos' THEN 1 ELSE 0 END) as lolos_admin
      FROM registrations r
      ${whereProg}
      GROUP BY province
      ORDER BY total DESC
    `)
    .all(...args);

  const recentActivity = db
    .prepare("SELECT id, actor_name, actor_role, action, entity_type, entity_id, created_at FROM audit_logs WHERE actor_role != 'participant' ORDER BY id DESC LIMIT 15")
    .all();

  return res.json({ counts, byProvince, recentActivity });
});

// B. Program & Batch Management
adminRouter.get('/programs', requirePermission('overview'), (_req, res) => {
  const rows = (db.prepare('SELECT * FROM programs ORDER BY id DESC').all() as any[]).map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    batchName: r.batch_name,
    theme: r.theme,
    description: r.description,
    objectives: r.objectives,
    targetParticipants: r.target_participants,
    quota: r.quota,
    regionScope: r.region_scope,
    requirementsSummary: JSON.parse(r.requirements_json || '[]'),
    benefitsSummary: JSON.parse(r.benefits_json || '[]'),
    schedulesSummary: JSON.parse(r.schedules_json || '[]'),
    status: r.status,
    registrationOpenAt: r.registration_open_at,
    registrationCloseAt: r.registration_close_at,
    announcementDateAt: r.announcement_date_at,
    cbtWeight: r.cbt_weight,
    videoWeight: r.video_weight,
    announcementPublished: Boolean(r.announcement_published),
    publishScoresDetail: JSON.parse(r.publish_scores_json || '{}'),
  }));
  res.json({ programs: rows });
});

adminRouter.post('/programs', requirePermission('programs_manage'), (req: AuthenticatedRequest, res) => {
  const { name, slug, batchName, theme, description, objectives, targetParticipants, quota, regionScope, registrationOpenAt, registrationCloseAt, announcementDateAt } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanSlug = String(slug || cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-')).replace(/^-|-$/g, '');
  if (!cleanName || !cleanSlug) {
    return res.status(400).json({ error: 'Nama program dan slug wajib diisi.' });
  }

  const resInsert = db.prepare(`
    INSERT INTO programs (
      slug, name, batch_name, theme, description, objectives, target_participants,
      quota, region_scope, status, registration_open_at, registration_close_at, announcement_date_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'segera_dibuka', ?, ?, ?)
  `).run(
    cleanSlug,
    cleanName,
    String(batchName || 'Batch Baru'),
    String(theme || ''),
    String(description || ''),
    String(objectives || ''),
    String(targetParticipants || 'Pelajar & Mahasiswa Indonesia'),
    Number(quota || 100),
    String(regionScope || '38 Provinsi Indonesia'),
    String(registrationOpenAt || new Date().toISOString()),
    String(registrationCloseAt || new Date(Date.now() + 30 * 86400000).toISOString()),
    String(announcementDateAt || new Date(Date.now() + 60 * 86400000).toISOString())
  );

  const newId = Number(resInsert.lastInsertRowid);
  // Seed default 3 mandatory stages (never auto-add 4th stage)
  db.prepare("INSERT INTO selection_stages (program_id, stage_key, title, scoring_mode, weight_percent) VALUES (?, 'administrasi', 'Tahap 1 — Seleksi Administrasi', 'eligibility', 0)").run(newId);
  db.prepare("INSERT INTO selection_stages (program_id, stage_key, title, scoring_mode, weight_percent) VALUES (?, 'cbt', 'Tahap 2 — Seleksi Computer Based Test (CBT)', 'numeric', 50)").run(newId);
  db.prepare("INSERT INTO selection_stages (program_id, stage_key, title, scoring_mode, weight_percent, video_rules_json) VALUES (?, 'video_profil', 'Tahap 3 — Seleksi Video Profil & Instagram', 'numeric', 50, ?)").run(
    newId,
    JSON.stringify({
      durationLimit: '90 – 180 detik',
      formatResolution: 'MP4 / MOV minimal 720p',
      maxSizeMb: 50,
      instagramCollabAccount: '@dutapelajarberbudaya',
      requireCollab: true,
      allowPortalUpload: true,
      allowExternalVideoLink: true,
      contentGuidelines: ['Perkenalan diri & gagasan budaya daerah.'],
    })
  );

  const staff = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'PROGRAM_CREATED',
    entityType: 'program',
    entityId: newId,
    after: { slug: cleanSlug, name: cleanName },
    req,
  });

  return res.status(201).json({ id: newId, slug: cleanSlug });
});

adminRouter.patch('/programs/:id', requirePermission('programs_manage'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM programs WHERE id = ?').get(id) as any;
  if (!existing) return res.status(404).json({ error: 'Program tidak ditemukan.' });

  const b = req.body || {};
  const cbtW = b.cbtWeight !== undefined ? Number(b.cbtWeight) : existing.cbt_weight;
  const vidW = b.videoWeight !== undefined ? Number(b.videoWeight) : existing.video_weight;
  const wCheck = validateStageWeights(cbtW, vidW);
  if (!wCheck.valid) {
    return res.status(400).json({ error: wCheck.message });
  }

  db.prepare(`
    UPDATE programs SET
      name = ?, batch_name = ?, theme = ?, description = ?, objectives = ?,
      target_participants = ?, quota = ?, region_scope = ?, status = ?,
      registration_open_at = ?, registration_close_at = ?, announcement_date_at = ?,
      cbt_weight = ?, video_weight = ?,
      requirements_json = ?, benefits_json = ?, schedules_json = ?,
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.name ?? existing.name,
    b.batchName ?? existing.batch_name,
    b.theme ?? existing.theme,
    b.description ?? existing.description,
    b.objectives ?? existing.objectives,
    b.targetParticipants ?? existing.target_participants,
    b.quota !== undefined ? Number(b.quota) : existing.quota,
    b.regionScope ?? existing.region_scope,
    b.status ?? existing.status,
    b.registrationOpenAt ?? existing.registration_open_at,
    b.registrationCloseAt ?? existing.registration_close_at,
    b.announcementDateAt ?? existing.announcement_date_at,
    cbtW,
    vidW,
    b.requirementsSummary ? JSON.stringify(b.requirementsSummary) : existing.requirements_json,
    b.benefitsSummary ? JSON.stringify(b.benefitsSummary) : existing.benefits_json,
    b.schedulesSummary ? JSON.stringify(b.schedulesSummary) : existing.schedules_json,
    id
  );

  db.prepare("UPDATE selection_stages SET weight_percent = ? WHERE program_id = ? AND stage_key = 'cbt'").run(cbtW, id);
  db.prepare("UPDATE selection_stages SET weight_percent = ? WHERE program_id = ? AND stage_key = 'video_profil'").run(vidW, id);

  const staff = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'PROGRAM_UPDATED',
    entityType: 'program',
    entityId: id,
    before: { status: existing.status, cbtWeight: existing.cbt_weight, videoWeight: existing.video_weight },
    after: { status: b.status ?? existing.status, cbtWeight: cbtW, videoWeight: vidW },
    req,
  });

  return res.json({ ok: true });
});

adminRouter.post('/programs/:id/duplicate', requirePermission('programs_manage'), (req: AuthenticatedRequest, res) => {
  const srcId = Number(req.params.id);
  const src = db.prepare('SELECT * FROM programs WHERE id = ?').get(srcId) as any;
  if (!src) return res.status(404).json({ error: 'Program sumber tidak ditemukan.' });

  const newSlug = `${src.slug}-salinan-${Date.now().toString().slice(-4)}`;
  const tx = db.transaction(() => {
    const pRes = db.prepare(`
      INSERT INTO programs (
        slug, name, batch_name, theme, description, objectives, target_participants,
        quota, region_scope, requirements_json, benefits_json, schedules_json,
        status, registration_open_at, registration_close_at, announcement_date_at,
        cbt_weight, video_weight, announcement_published, publish_scores_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'segera_dibuka', ?, ?, ?, ?, ?, 0, ?)
    `).run(
      newSlug,
      `${src.name} (Salinan)`,
      `${src.batch_name} — Baru`,
      src.theme,
      src.description,
      src.objectives,
      src.target_participants,
      src.quota,
      src.region_scope,
      src.requirements_json,
      src.benefits_json,
      src.schedules_json,
      src.registration_open_at,
      src.registration_close_at,
      src.announcement_date_at,
      src.cbt_weight,
      src.video_weight,
      src.publish_scores_json
    );
    const dstId = Number(pRes.lastInsertRowid);

    const fields = db.prepare('SELECT * FROM form_fields WHERE program_id = ?').all(srcId) as any[];
    for (const f of fields) {
      db.prepare(`
        INSERT INTO form_fields (program_id, step_number, field_key, label, field_type, placeholder, help_text, options_json, is_required, is_core_identity, validation_regex, condition_json, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(dstId, f.step_number, f.field_key, f.label, f.field_type, f.placeholder, f.help_text, f.options_json, f.is_required, f.is_core_identity, f.validation_regex, f.condition_json, f.sort_order);
    }

    const docs = db.prepare('SELECT * FROM document_requirements WHERE program_id = ?').all(srcId) as any[];
    for (const d of docs) {
      db.prepare(`
        INSERT INTO document_requirements (program_id, doc_key, name, description, instructions, is_required, allowed_formats_json, max_size_mb, template_url, allow_revision, deadline_at, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(dstId, d.doc_key, d.name, d.description, d.instructions, d.is_required, d.allowed_formats_json, d.max_size_mb, d.template_url, d.allow_revision, d.deadline_at, d.sort_order);
    }

    const stages = db.prepare('SELECT * FROM selection_stages WHERE program_id = ?').all(srcId) as any[];
    for (const s of stages) {
      db.prepare(`
        INSERT INTO selection_stages (program_id, stage_key, title, description, schedule_start, schedule_end, instructions, scoring_mode, weight_percent, external_url, external_access_notes, video_rules_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(dstId, s.stage_key, s.title, s.description, s.schedule_start, s.schedule_end, s.instructions, s.scoring_mode, s.weight_percent, s.external_url, s.external_access_notes, s.video_rules_json);
    }

    const rubrics = db.prepare('SELECT * FROM video_rubric_criteria WHERE program_id = ?').all(srcId) as any[];
    for (const r of rubrics) {
      db.prepare(`
        INSERT INTO video_rubric_criteria (program_id, criterion_key, title, description, weight_percent, max_score, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(dstId, r.criterion_key, r.title, r.description, r.weight_percent, r.max_score, r.sort_order);
    }
    return dstId;
  });

  const dstId = tx();
  const staff = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'PROGRAM_DUPLICATED',
    entityType: 'program',
    entityId: dstId,
    after: { sourceProgramId: srcId, newSlug },
    req,
  });

  return res.status(201).json({ id: dstId, slug: newSlug });
});

// C. Dynamic Form Builder
adminRouter.get('/programs/:id/form-fields', requirePermission('overview'), (req, res) => {
  const fields = (
    db.prepare('SELECT * FROM form_fields WHERE program_id = ? ORDER BY step_number ASC, sort_order ASC, id ASC').all(Number(req.params.id)) as any[]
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
  res.json({ fields });
});

adminRouter.post('/programs/:id/form-fields', requirePermission('form_builder'), (req, res) => {
  const programId = Number(req.params.id);
  const b = req.body || {};
  const fieldKey = String(b.fieldKey || '').trim().replace(/[^a-zA-Z0-9_]/g, '_');
  const label = String(b.label || '').trim();
  if (!fieldKey || !label) {
    return res.status(400).json({ error: 'Key kolom dan label pertanyaan wajib diisi.' });
  }

  const ins = db.prepare(`
    INSERT INTO form_fields (program_id, step_number, field_key, label, field_type, placeholder, help_text, options_json, is_required, validation_regex, condition_json, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    programId,
    Number(b.stepNumber || 3),
    fieldKey,
    label,
    String(b.fieldType || 'text'),
    String(b.placeholder || ''),
    String(b.helpText || ''),
    JSON.stringify(Array.isArray(b.options) ? b.options : []),
    b.isRequired ? 1 : 0,
    String(b.validationRegex || ''),
    b.condition ? JSON.stringify(b.condition) : null,
    Number(b.sortOrder || 99)
  );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

adminRouter.delete('/form-fields/:fieldId', requirePermission('form_builder'), (req, res) => {
  const row = db.prepare('SELECT is_core_identity FROM form_fields WHERE id = ?').get(Number(req.params.fieldId)) as any;
  if (!row) return res.status(404).json({ error: 'Kolom formulir tidak ditemukan.' });
  if (row.is_core_identity) {
    return res.status(400).json({ error: 'Kolom identitas inti tidak dapat dihapus.' });
  }
  db.prepare('DELETE FROM form_fields WHERE id = ?').run(Number(req.params.fieldId));
  res.json({ ok: true });
});

// D. Dynamic Document Requirements Config
adminRouter.get('/programs/:id/document-requirements', requirePermission('overview'), (req, res) => {
  const rows = (
    db.prepare('SELECT * FROM document_requirements WHERE program_id = ? ORDER BY sort_order ASC, id ASC').all(Number(req.params.id)) as any[]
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
  res.json({ requirements: rows });
});

adminRouter.post('/programs/:id/document-requirements', requirePermission('documents_config'), (req, res) => {
  const programId = Number(req.params.id);
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const docKey = String(b.docKey || name.toLowerCase().replace(/[^a-z0-9]+/g, '_')).replace(/^_|_$/g, '');
  if (!name || !docKey) return res.status(400).json({ error: 'Nama dokumen wajib diisi.' });

  const ins = db.prepare(`
    INSERT INTO document_requirements (
      program_id, doc_key, name, description, instructions, is_required,
      allowed_formats_json, max_size_mb, template_url, allow_revision, deadline_at, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    programId,
    docKey,
    name,
    String(b.description || ''),
    String(b.instructions || ''),
    b.isRequired !== false ? 1 : 0,
    JSON.stringify(Array.isArray(b.allowedFormats) && b.allowedFormats.length > 0 ? b.allowedFormats : ['pdf', 'jpg', 'jpeg', 'png']),
    Number(b.maxSizeMb || 5),
    b.templateUrl ? String(b.templateUrl) : null,
    b.allowRevision !== false ? 1 : 0,
    b.deadlineAt ? String(b.deadlineAt) : null,
    Number(b.sortOrder || 50)
  );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

adminRouter.patch('/document-requirements/:docReqId', requirePermission('documents_config'), (req, res) => {
  const id = Number(req.params.docReqId);
  const ex = db.prepare('SELECT * FROM document_requirements WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Jenis dokumen tidak ditemukan.' });
  const b = req.body || {};
  db.prepare(`
    UPDATE document_requirements SET
      name = ?, description = ?, instructions = ?, is_required = ?,
      allowed_formats_json = ?, max_size_mb = ?, template_url = ?, allow_revision = ?, deadline_at = ?
    WHERE id = ?
  `).run(
    b.name ?? ex.name,
    b.description ?? ex.description,
    b.instructions ?? ex.instructions,
    b.isRequired !== undefined ? (b.isRequired ? 1 : 0) : ex.is_required,
    b.allowedFormats ? JSON.stringify(b.allowedFormats) : ex.allowed_formats_json,
    b.maxSizeMb !== undefined ? Number(b.maxSizeMb) : ex.max_size_mb,
    b.templateUrl !== undefined ? b.templateUrl : ex.template_url,
    b.allowRevision !== undefined ? (b.allowRevision ? 1 : 0) : ex.allow_revision,
    b.deadlineAt !== undefined ? b.deadlineAt : ex.deadline_at,
    id
  );
  res.json({ ok: true });
});

adminRouter.delete('/document-requirements/:docReqId', requirePermission('documents_config'), (req, res) => {
  db.prepare('DELETE FROM document_requirements WHERE id = ?').run(Number(req.params.docReqId));
  res.json({ ok: true });
});

// Stages Config (Administrasi, CBT External Link, Video Rules)
adminRouter.get('/programs/:id/stages', requirePermission('overview'), (req, res) => {
  const stages = (db.prepare('SELECT * FROM selection_stages WHERE program_id = ?').all(Number(req.params.id)) as any[]).map((s) => ({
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
    externalUrl: s.external_url,
    externalAccessNotes: s.external_access_notes,
    videoRulesJson: s.video_rules_json ? JSON.parse(s.video_rules_json) : null,
  }));
  const rubricCriteria = db
    .prepare('SELECT * FROM video_rubric_criteria WHERE program_id = ? ORDER BY sort_order ASC, id ASC')
    .all(Number(req.params.id));
  res.json({ stages, rubricCriteria });
});

adminRouter.patch('/stages/:stageId', requirePermission('cbt_manage'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.stageId);
  const ex = db.prepare('SELECT * FROM selection_stages WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Tahap seleksi tidak ditemukan.' });
  const b = req.body || {};
  db.prepare(`
    UPDATE selection_stages SET
      title = ?, description = ?, schedule_start = ?, schedule_end = ?,
      instructions = ?, external_url = ?, external_access_notes = ?, video_rules_json = ?
    WHERE id = ?
  `).run(
    b.title ?? ex.title,
    b.description ?? ex.description,
    b.scheduleStart !== undefined ? b.scheduleStart : ex.schedule_start,
    b.scheduleEnd !== undefined ? b.scheduleEnd : ex.schedule_end,
    b.instructions ?? ex.instructions,
    b.externalUrl !== undefined ? b.externalUrl : ex.external_url,
    b.externalAccessNotes !== undefined ? b.externalAccessNotes : ex.external_access_notes,
    b.videoRulesJson ? JSON.stringify(b.videoRulesJson) : ex.video_rules_json,
    id
  );
  const staff = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'STAGE_CONFIG_UPDATED',
    entityType: 'selection_stage',
    entityId: id,
    after: { stageKey: ex.stage_key, externalUrl: b.externalUrl ?? ex.external_url },
    req,
  });
  res.json({ ok: true });
});

// Participants List & Detail (with program, province, status filters)
adminRouter.get('/registrations', requirePermission('participants_read'), (req, res) => {
  const programId = req.query.programId ? Number(req.query.programId) : null;
  const status = req.query.status ? String(req.query.status) : '';
  const province = req.query.province ? String(req.query.province) : '';
  const q = req.query.q ? String(req.query.q).trim() : '';

  const conds: string[] = [];
  const params: any[] = [];
  if (programId) {
    conds.push('r.program_id = ?');
    params.push(programId);
  }
  if (status) {
    conds.push('r.admin_status = ?');
    params.push(status);
  }
  if (province) {
    conds.push('r.province = ?');
    params.push(province);
  }
  if (q) {
    conds.push('(r.full_name LIKE ? OR r.registration_number LIKE ? OR r.email LIKE ?)');
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(' AND ')}` : '';
  const rows = db
    .prepare(`
      SELECT r.*, p.name as program_name, p.cbt_weight, p.video_weight,
        c.participation_status as cbt_status, c.score as cbt_score, c.passed as cbt_passed, c.official_note as cbt_note,
        v.submission_status as video_status, v.instagram_post_url, v.external_video_url, v.portal_filename, v.collab_proof_filename, v.reviewer_note as video_note,
        f.cbt_score as final_cbt_score, f.video_score as final_video_score, f.weighted_cbt, f.weighted_video,
        f.total_score, f.rank_order, f.final_decision, f.public_note, f.internal_note, f.certificate_code, f.synced_personalia_at,
        (SELECT COUNT(*) FROM participant_documents d WHERE d.registration_id = r.id) as uploaded_doc_count
      FROM registrations r
      JOIN programs p ON p.id = r.program_id
      LEFT JOIN cbt_records c ON c.registration_id = r.id
      LEFT JOIN video_submissions v ON v.registration_id = r.id
      LEFT JOIN final_results f ON f.registration_id = r.id
      ${where}
      ORDER BY r.id DESC
    `)
    .all(...params) as any[];

  const enriched = rows.map((r) => ({
    ...r,
    duplicate_warning_count: findDuplicateWarnings(r).length,
  }));

  res.json({ registrations: enriched });
});

adminRouter.get('/registrations/:regId', requirePermission('participants_read'), (req, res) => {
  const regId = Number(req.params.regId);
  const reg = db.prepare('SELECT r.*, p.name as program_name, p.batch_name FROM registrations r JOIN programs p ON p.id = r.program_id WHERE r.id = ?').get(regId) as any;
  if (!reg) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });

  const answers = db.prepare('SELECT field_key, answer_value FROM form_answers WHERE registration_id = ?').all(regId);
  const docs = db
    .prepare(`
      SELECT d.*, dr.name as requirement_name, dr.doc_key, dr.is_required
      FROM participant_documents d
      JOIN document_requirements dr ON dr.id = d.requirement_id
      WHERE d.registration_id = ?
    `)
    .all(regId);
  const docRequirements = db
    .prepare('SELECT * FROM document_requirements WHERE program_id = ? ORDER BY sort_order ASC, id ASC')
    .all(reg.program_id);
  const documentVersions = db
    .prepare('SELECT id, registration_id, requirement_id, version_number, original_filename, mime_type, file_size_bytes, verification_status, revision_note, uploaded_at FROM document_versions WHERE registration_id = ? ORDER BY version_number DESC, id DESC')
    .all(regId);
  const cbt = db.prepare('SELECT * FROM cbt_records WHERE registration_id = ?').get(regId);
  const video = db.prepare('SELECT * FROM video_submissions WHERE registration_id = ?').get(regId);
  const rubricScores = db
    .prepare(`
      SELECT vrs.*, u.full_name as evaluator_name, vrc.title as criterion_title, vrc.weight_percent
      FROM video_rubric_scores vrs
      JOIN users u ON u.id = vrs.evaluator_id
      JOIN video_rubric_criteria vrc ON vrc.id = vrs.criterion_id
      WHERE vrs.registration_id = ?
    `)
    .all(regId);
  const finalResult = db.prepare('SELECT * FROM final_results WHERE registration_id = ?').get(regId);
  const auditHistory = db
    .prepare("SELECT * FROM audit_logs WHERE entity_type = 'registration' AND entity_id = ? ORDER BY id DESC LIMIT 30")
    .all(String(regId));
  const changeRequests = db
    .prepare('SELECT * FROM change_requests WHERE registration_id = ? ORDER BY id DESC')
    .all(regId);
  const supportConversations = db
    .prepare('SELECT * FROM support_conversations WHERE registration_id = ? OR user_id = ? ORDER BY last_message_at DESC')
    .all(regId, reg.user_id);
  const duplicateWarnings = findDuplicateWarnings(reg);

  res.json({
    registration: reg,
    answers,
    docs,
    docRequirements,
    documentVersions,
    cbt,
    video,
    rubricScores,
    finalResult,
    auditHistory,
    changeRequests,
    supportConversations,
    duplicateWarnings,
  });
});

adminRouter.get('/documents/:docId/view', requirePermission('participants_read'), async (req, res) => {
  const doc = db.prepare('SELECT * FROM participant_documents WHERE id = ?').get(Number(req.params.docId)) as any;
  if (!doc) return res.status(404).json({ error: 'Dokumen tidak ditemukan.' });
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
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat pratinjau berkas.' });
  }
});

// Document & Administrative Verification
adminRouter.post('/documents/:docId/review', requirePermission('documents_review'), (req: AuthenticatedRequest, res) => {
  const docId = Number(req.params.docId);
  const doc = db.prepare('SELECT * FROM participant_documents WHERE id = ?').get(docId) as any;
  if (!doc) return res.status(404).json({ error: 'Dokumen tidak ditemukan.' });

  const { status, revisionNote } = req.body || {};
  if (!['approved', 'needs_revision', 'rejected'].includes(String(status))) {
    return res.status(400).json({ error: 'Status verifikasi dokumen tidak valid.' });
  }

  db.prepare(`
    UPDATE participant_documents
    SET verification_status = ?, revision_note = ?, verified_by = ?, verified_at = datetime('now')
    WHERE id = ?
  `).run(status, revisionNote ? String(revisionNote).trim() : null, req.auth!.userId, docId);

  // Sync status to latest version log
  db.prepare(`
    UPDATE document_versions
    SET verification_status = ?, revision_note = ?
    WHERE id = (
      SELECT id FROM document_versions WHERE registration_id = ? AND requirement_id = ? ORDER BY version_number DESC LIMIT 1
    )
  `).run(status, revisionNote ? String(revisionNote).trim() : null, doc.registration_id, doc.requirement_id);

  // If marked needs_revision, keep registration open specifically for that flagged doc
  if (status === 'needs_revision') {
    db.prepare(`
      UPDATE registrations
      SET admin_status = CASE WHEN admin_status IN ('menunggu_verifikasi','draft') THEN 'perlu_perbaikan' ELSE admin_status END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(doc.registration_id);
  }

  const staff = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'DOCUMENT_REVIEWED',
    entityType: 'registration',
    entityId: doc.registration_id,
    before: { verification_status: doc.verification_status },
    after: { docId, verification_status: status, revisionNote },
    req,
  });

  res.json({ ok: true });
});

adminRouter.post('/registrations/:regId/verify-admin', requirePermission('documents_review'), async (req: AuthenticatedRequest, res) => {
  const regId = Number(req.params.regId);
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId) as any;
  if (!reg) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });

  const { decision, note, revisionDeadline } = req.body || {};
  if (!['lolos', 'perlu_perbaikan', 'tidak_lolos'].includes(String(decision))) {
    return res.status(400).json({ error: 'Keputusan verifikasi tidak valid.' });
  }

  const staff = getStaffDisplay(req.auth!.userId)!;
  const accountActive = decision === 'lolos' ? 1 : 0;
  const isLocked = decision === 'perlu_perbaikan' ? 1 : 1; // Keep locked except revision-flagged docs!

  db.prepare(`
    UPDATE registrations
    SET admin_status = ?, account_active = ?, is_locked = ?, admin_note = ?, revision_deadline = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    decision,
    accountActive,
    isLocked,
    note ? String(note).trim() : null,
    decision === 'perlu_perbaikan' ? String(revisionDeadline || '') : null,
    regId
  );

  if (decision === 'lolos') {
    db.prepare("UPDATE cbt_records SET participation_status = 'terbuka', updated_at = datetime('now') WHERE registration_id = ? AND participation_status = 'belum_dijadwalkan'").run(regId);
    await triggerParticipantNotification({
      userId: reg.user_id,
      registrationId: reg.id,
      email: reg.email,
      templateKey: 'admin_approved',
      variables: { name: reg.full_name, regNo: reg.registration_number },
    });
  } else if (decision === 'perlu_perbaikan') {
    await triggerParticipantNotification({
      userId: reg.user_id,
      registrationId: reg.id,
      email: reg.email,
      templateKey: 'revision_requested',
      variables: {
        name: reg.full_name,
        regNo: reg.registration_number,
        note: String(note || 'Lengkapi dokumen sesuai catatan panitia'),
        deadline: String(revisionDeadline || 'Secepatnya'),
      },
    });
  } else {
    await triggerParticipantNotification({
      userId: reg.user_id,
      registrationId: reg.id,
      email: reg.email,
      templateKey: 'admin_rejected',
      variables: { name: reg.full_name, regNo: reg.registration_number },
    });
  }

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'ADMINISTRATION_DECISION',
    entityType: 'registration',
    entityId: regId,
    before: { admin_status: reg.admin_status, account_active: reg.account_active },
    after: { admin_status: decision, account_active: accountActive, note },
    req,
  });

  res.json({ ok: true, adminStatus: decision, accountActive: Boolean(accountActive) });
});

adminRouter.post('/registrations/bulk-verify', requirePermission('documents_review'), async (req: AuthenticatedRequest, res) => {
  const { registrationIds, decision, note } = req.body || {};
  if (!Array.isArray(registrationIds) || registrationIds.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal 1 peserta untuk verifikasi massal.' });
  }
  if (!['lolos', 'tidak_lolos'].includes(String(decision))) {
    return res.status(400).json({ error: 'Verifikasi massal hanya mendukung keputusan Disetujui atau Tidak Memenuhi Persyaratan.' });
  }

  const staff = getStaffDisplay(req.auth!.userId)!;
  let updated = 0;
  for (const rawId of registrationIds) {
    const regId = Number(rawId);
    const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId) as any;
    if (!reg) continue;

    const accountActive = decision === 'lolos' ? 1 : 0;
    db.prepare('UPDATE registrations SET admin_status = ?, account_active = ?, admin_note = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
      decision,
      accountActive,
      note ? String(note).trim() : null,
      regId
    );
    if (decision === 'lolos') {
      db.prepare("UPDATE cbt_records SET participation_status = 'terbuka' WHERE registration_id = ? AND participation_status = 'belum_dijadwalkan'").run(regId);
    }
    writeAuditLog({
      actorId: staff.id,
      actorName: staff.full_name,
      actorRole: staff.role_key,
      action: 'BULK_ADMINISTRATION_DECISION',
      entityType: 'registration',
      entityId: regId,
      before: { admin_status: reg.admin_status },
      after: { admin_status: decision },
      req,
    });
    updated += 1;
  }

  res.json({ ok: true, updatedCount: updated });
});

// Stage 2: CBT Score Entry & Import
adminRouter.post('/cbt/:regId', requirePermission('cbt_manage'), async (req: AuthenticatedRequest, res) => {
  const regId = Number(req.params.regId);
  const reg = db.prepare('SELECT r.*, p.cbt_weight, p.video_weight FROM registrations r JOIN programs p ON p.id = r.program_id WHERE r.id = ?').get(regId) as any;
  if (!reg) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
  if (reg.admin_status !== 'lolos' || !reg.account_active) {
    return res.status(400).json({ error: 'Peserta belum lolos administrasi sehingga nilai CBT tidak dapat dicatat.' });
  }

  const { participationStatus, score, passed, officialNote } = req.body || {};
  const numericScore = score === null || score === undefined || score === '' ? null : Number(score);
  if (numericScore !== null && (Number.isNaN(numericScore) || numericScore < 0 || numericScore > 100)) {
    return res.status(400).json({ error: 'Nilai CBT harus di antara 0 dan 100.' });
  }

  const prev = db.prepare('SELECT * FROM cbt_records WHERE registration_id = ?').get(regId) as any;
  const staff = getStaffDisplay(req.auth!.userId)!;

  db.prepare(`
    UPDATE cbt_records
    SET participation_status = ?, score = ?, passed = ?, official_note = ?, updated_by = ?, updated_at = datetime('now')
    WHERE registration_id = ?
  `).run(
    String(participationStatus || 'selesai_dinilai'),
    numericScore,
    passed === null || passed === undefined ? null : passed ? 1 : 0,
    officialNote ? String(officialNote).trim() : null,
    staff.id,
    regId
  );

  // Update accumulated scores in final_results (without changing manual final_decision!)
  const finalRow = db.prepare('SELECT * FROM final_results WHERE registration_id = ?').get(regId) as any;
  const acc = calculateAccumulatedResult({
    cbtScore: numericScore,
    videoScore: finalRow?.video_score ?? null,
    cbtWeight: reg.cbt_weight,
    videoWeight: reg.video_weight,
  });

  db.prepare(`
    UPDATE final_results
    SET cbt_score = ?, weighted_cbt = ?, weighted_video = ?, total_score = ?, updated_at = datetime('now')
    WHERE registration_id = ?
  `).run(acc.cbtScore, acc.weightedCbt, acc.weightedVideo, acc.totalScore, regId);

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'CBT_SCORE_UPDATED',
    entityType: 'registration',
    entityId: regId,
    before: { score: prev?.score, status: prev?.participation_status },
    after: { score: numericScore, status: participationStatus, passed },
    req,
  });

  await triggerParticipantNotification({
    userId: reg.user_id,
    registrationId: reg.id,
    email: reg.email,
    templateKey: 'cbt_recorded',
    variables: { name: reg.full_name, regNo: reg.registration_number },
    sendEmail: false,
  });

  res.json({ ok: true, accumulated: acc });
});

adminRouter.post('/cbt/import', requirePermission('cbt_manage'), upload.single('file'), (req: AuthenticatedRequest, res) => {
  if (!req.file) return res.status(400).json({ error: 'Unggah file CSV atau XLSX terlebih dahulu.' });
  const workbook = XLSX.read(req.file.buffer, { type: 'buffer' });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet);

  const staff = getStaffDisplay(req.auth!.userId)!;
  let imported = 0;
  const errors: string[] = [];

  const tx = db.transaction(() => {
    for (const row of rows) {
      const regNo = String(row.registration_number || row.nomor_registrasi || row.RegistrationNumber || '').trim().toUpperCase();
      const scoreVal = Number(row.score ?? row.nilai ?? row.Nilai);
      if (!regNo || Number.isNaN(scoreVal) || scoreVal < 0 || scoreVal > 100) {
        errors.push(`Baris dilewati (${regNo || 'tanpa nomor'})`);
        continue;
      }
      const reg = db.prepare('SELECT r.*, p.cbt_weight, p.video_weight FROM registrations r JOIN programs p ON p.id = r.program_id WHERE UPPER(r.registration_number) = ?').get(regNo) as any;
      if (!reg || reg.admin_status !== 'lolos') {
        errors.push(`${regNo}: belum lolos administrasi`);
        continue;
      }

      const passed = row.passed !== undefined ? (String(row.passed).toLowerCase() === 'true' || row.passed === 1 ? 1 : 0) : scoreVal >= 70 ? 1 : 0;
      db.prepare(`
        UPDATE cbt_records SET participation_status = 'selesai_dinilai', score = ?, passed = ?, official_note = ?, updated_by = ?, updated_at = datetime('now')
        WHERE registration_id = ?
      `).run(scoreVal, passed, row.note ? String(row.note) : 'Impor resmi Tim CBT', staff.id, reg.id);

      const finalRow = db.prepare('SELECT video_score FROM final_results WHERE registration_id = ?').get(reg.id) as any;
      const acc = calculateAccumulatedResult({
        cbtScore: scoreVal,
        videoScore: finalRow?.video_score ?? null,
        cbtWeight: reg.cbt_weight,
        videoWeight: reg.video_weight,
      });
      db.prepare('UPDATE final_results SET cbt_score = ?, weighted_cbt = ?, weighted_video = ?, total_score = ?, updated_at = datetime(\'now\') WHERE registration_id = ?').run(
        acc.cbtScore,
        acc.weightedCbt,
        acc.weightedVideo,
        acc.totalScore,
        reg.id
      );

      writeAuditLog({
        actorId: staff.id,
        actorName: staff.full_name,
        actorRole: staff.role_key,
        action: 'CBT_SCORE_IMPORTED',
        entityType: 'registration',
        entityId: reg.id,
        after: { score: scoreVal, passed },
        req,
      });
      imported += 1;
    }
  });
  tx();

  res.json({ ok: true, importedCount: imported, errors });
});

// Stage 3: Video Profile Review, Collab Proof & Rubric Scoring
adminRouter.get('/video/:regId/file/:kind', requirePermission('participants_read'), async (req, res) => {
  const sub = db.prepare('SELECT * FROM video_submissions WHERE registration_id = ?').get(Number(req.params.regId)) as any;
  if (!sub) return res.status(404).json({ error: 'Pengumpulan video tidak ditemukan.' });
  const kind = req.params.kind;

  try {
    if (kind === 'proof' && sub.collab_proof_object_id && sub.collab_proof_path) {
      const file = await fetchPrivateDocumentStream({
        provider: sub.collab_proof_object_id.startsWith('vault:') ? 'private_vault' : 'satu_tenant_files',
        objectId: sub.collab_proof_object_id,
        storagePath: sub.collab_proof_path,
      });
      res.setHeader('Content-Disposition', `inline; filename="${sub.collab_proof_filename || 'bukti-ig'}"`);
      return res.send(file.buffer);
    }
    if (kind === 'video' && sub.portal_object_id && sub.portal_file_path) {
      const file = await fetchPrivateDocumentStream({
        provider: sub.portal_storage_provider || 'private_vault',
        objectId: sub.portal_object_id,
        storagePath: sub.portal_file_path,
      });
      res.setHeader('Content-Disposition', `inline; filename="${sub.portal_filename || 'video-profil.mp4'}"`);
      return res.send(file.buffer);
    }
    return res.status(404).json({ error: 'Berkas tidak tersedia.' });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memuat berkas.' });
  }
});

adminRouter.post('/video/:regId/review', requirePermission('video_review'), async (req: AuthenticatedRequest, res) => {
  const regId = Number(req.params.regId);
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId) as any;
  if (!reg) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });

  const { submissionStatus, reviewerNote } = req.body || {};
  if (!['menunggu_pemeriksaan', 'perlu_perbaikan', 'diterima', 'tidak_memenuhi_ketentuan'].includes(String(submissionStatus))) {
    return res.status(400).json({ error: 'Status video profil tidak valid.' });
  }

  const staff = getStaffDisplay(req.auth!.userId)!;
  db.prepare(`
    UPDATE video_submissions
    SET submission_status = ?, reviewer_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
    WHERE registration_id = ?
  `).run(submissionStatus, reviewerNote ? String(reviewerNote).trim() : null, staff.id, regId);

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'VIDEO_REVIEWED',
    entityType: 'registration',
    entityId: regId,
    after: { submissionStatus, reviewerNote },
    req,
  });

  await triggerParticipantNotification({
    userId: reg.user_id,
    registrationId: reg.id,
    email: reg.email,
    templateKey: 'video_reviewed',
    variables: { name: reg.full_name, regNo: reg.registration_number, status: String(submissionStatus) },
    sendEmail: false,
  });

  res.json({ ok: true });
});

adminRouter.post('/video/:regId/score', requirePermission('video_score'), (req: AuthenticatedRequest, res) => {
  const regId = Number(req.params.regId);
  const reg = db.prepare('SELECT r.*, p.cbt_weight, p.video_weight FROM registrations r JOIN programs p ON p.id = r.program_id WHERE r.id = ?').get(regId) as any;
  if (!reg) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
  if (reg.admin_status !== 'lolos' || !reg.account_active) {
    return res.status(400).json({ error: 'Peserta belum lolos administrasi.' });
  }

  const { scores, internalNote } = req.body || {};
  if (!scores || typeof scores !== 'object') {
    return res.status(400).json({ error: 'Skor rubrik wajib diisi.' });
  }

  const criteria = db.prepare('SELECT * FROM video_rubric_criteria WHERE program_id = ?').all(reg.program_id) as any[];
  const staff = getStaffDisplay(req.auth!.userId)!;

  const upsert = db.prepare(`
    INSERT INTO video_rubric_scores (registration_id, evaluator_id, criterion_id, score, internal_note, updated_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(registration_id, evaluator_id, criterion_id) DO UPDATE SET
      score = excluded.score, internal_note = excluded.internal_note, updated_at = datetime('now')
  `);

  for (const c of criteria) {
    const val = Number(scores[c.criterion_key]);
    if (Number.isNaN(val) || val < 0 || val > c.max_score) {
      return res.status(400).json({ error: `Skor ${c.title} harus 0–${c.max_score}.` });
    }
    upsert.run(regId, staff.id, c.id, val, internalNote ? String(internalNote).trim() : null);
  }

  // Recompute average weighted video score across all evaluators for this participant
  const allScores = db
    .prepare(`
      SELECT vrs.evaluator_id, vrs.score, vrc.weight_percent, vrc.max_score
      FROM video_rubric_scores vrs
      JOIN video_rubric_criteria vrc ON vrc.id = vrs.criterion_id
      WHERE vrs.registration_id = ?
    `)
    .all(regId) as Array<{ evaluator_id: number; score: number; weight_percent: number; max_score: number }>;

  const byEvaluator = new Map<number, { weightedSum: number; weightTotal: number }>();
  for (const s of allScores) {
    const cur = byEvaluator.get(s.evaluator_id) || { weightedSum: 0, weightTotal: 0 };
    const normalized = (s.score / s.max_score) * 100;
    cur.weightedSum += normalized * s.weight_percent;
    cur.weightTotal += s.weight_percent;
    byEvaluator.set(s.evaluator_id, cur);
  }

  let evaluatorTotals: number[] = [];
  for (const [, val] of byEvaluator) {
    if (val.weightTotal > 0) evaluatorTotals.push(val.weightedSum / val.weightTotal);
  }
  const avgVideoScore =
    evaluatorTotals.length > 0
      ? Math.round((evaluatorTotals.reduce((a, b) => a + b, 0) / evaluatorTotals.length) * 100) / 100
      : null;

  const finalRow = db.prepare('SELECT cbt_score FROM final_results WHERE registration_id = ?').get(regId) as any;
  const acc = calculateAccumulatedResult({
    cbtScore: finalRow?.cbt_score ?? null,
    videoScore: avgVideoScore,
    cbtWeight: reg.cbt_weight,
    videoWeight: reg.video_weight,
  });

  db.prepare(`
    UPDATE final_results SET video_score = ?, weighted_cbt = ?, weighted_video = ?, total_score = ?, updated_at = datetime('now')
    WHERE registration_id = ?
  `).run(acc.videoScore, acc.weightedCbt, acc.weightedVideo, acc.totalScore, regId);

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'VIDEO_RUBRIC_SCORED',
    entityType: 'registration',
    entityId: regId,
    after: { evaluatorScoreAvg: avgVideoScore, totalScore: acc.totalScore },
    req,
  });

  res.json({ ok: true, videoScore: avgVideoScore, accumulated: acc });
});

// Rubric criteria CRUD
adminRouter.post('/programs/:id/rubric', requirePermission('programs_manage'), (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Judul kriteria wajib diisi.' });
  const key = String(b.criterionKey || title.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const ins = db
    .prepare('INSERT INTO video_rubric_criteria (program_id, criterion_key, title, description, weight_percent, max_score, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(Number(req.params.id), key, title, String(b.description || ''), Number(b.weightPercent || 15), Number(b.maxScore || 100), Number(b.sortOrder || 10));
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

// E. Score Accumulation & Manual Finalization (Ranking NEVER auto-graduates)
adminRouter.post('/programs/:id/recalculate-ranking', requirePermission('scores_finalize'), (req: AuthenticatedRequest, res) => {
  const programId = Number(req.params.id);
  const prog = db.prepare('SELECT * FROM programs WHERE id = ?').get(programId) as any;
  if (!prog) return res.status(404).json({ error: 'Program tidak ditemukan.' });

  const wCheck = validateStageWeights(prog.cbt_weight, prog.video_weight);
  if (!wCheck.valid) return res.status(400).json({ error: wCheck.message });

  const rows = db
    .prepare(`
      SELECT f.id, r.id as registration_id, f.cbt_score, f.video_score
      FROM final_results f
      JOIN registrations r ON r.id = f.registration_id
      WHERE r.program_id = ? AND r.admin_status = 'lolos'
    `)
    .all(programId) as Array<{ id: number; registration_id: number; cbt_score: number | null; video_score: number | null }>;

  const computed = rows.map((row) => {
    const acc = calculateAccumulatedResult({
      cbtScore: row.cbt_score,
      videoScore: row.video_score,
      cbtWeight: prog.cbt_weight,
      videoWeight: prog.video_weight,
    });
    return { id: row.registration_id, ...acc };
  });

  const ranked = computeProvisionalRanking(computed);
  for (const item of ranked) {
    db.prepare(`
      UPDATE final_results
      SET weighted_cbt = ?, weighted_video = ?, total_score = ?, rank_order = ?, updated_at = datetime('now')
      WHERE registration_id = ?
    `).run(item.weightedCbt, item.weightedVideo, item.totalScore, item.provisionalRank, item.id);
  }

  const staff = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'PROVISIONAL_RANKING_RECALCULATED',
    entityType: 'program',
    entityId: programId,
    after: { evaluatedCount: ranked.length },
    req,
  });

  res.json({ ok: true, updated: ranked.length });
});

adminRouter.post('/results/:regId/finalize', requirePermission('scores_finalize'), (req: AuthenticatedRequest, res) => {
  const regId = Number(req.params.regId);
  const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId) as any;
  if (!reg) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });

  const { finalDecision, publicNote, internalNote, certificateCode } = req.body || {};
  if (!['lulus', 'tidak_lulus', 'belum_ditetapkan'].includes(String(finalDecision))) {
    return res.status(400).json({ error: 'Keputusan final harus lulus atau tidak_lulus.' });
  }

  const prev = db.prepare('SELECT * FROM final_results WHERE registration_id = ?').get(regId) as any;
  const staff = getStaffDisplay(req.auth!.userId)!;
  const certCode =
    finalDecision === 'lulus'
      ? String(certificateCode || prev?.certificate_code || `SK-${reg.registration_number}`)
      : null;

  db.prepare(`
    UPDATE final_results
    SET final_decision = ?, public_note = ?, internal_note = ?, certificate_code = ?,
        finalized_by = ?, finalized_at = datetime('now'), updated_at = datetime('now')
    WHERE registration_id = ?
  `).run(
    finalDecision,
    publicNote ? String(publicNote).trim() : null,
    internalNote ? String(internalNote).trim() : null,
    certCode,
    staff.id,
    regId
  );

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'FINAL_RESULT_DECIDED',
    entityType: 'registration',
    entityId: regId,
    before: { final_decision: prev?.final_decision },
    after: { final_decision: finalDecision, certificateCode: certCode },
    req,
  });

  res.json({ ok: true, finalDecision, certificateCode: certCode });
});

// Explicit SATU DPBI Personalia Sync (ONLY for graduated & active participants)
adminRouter.post('/results/:regId/sync-personalia', requirePermission('personalia_sync'), async (req: AuthenticatedRequest, res) => {
  const regId = Number(req.params.regId);
  const row = db
    .prepare(`
      SELECT r.*, p.name as program_name, p.batch_name, f.final_decision, f.certificate_code
      FROM registrations r
      JOIN programs p ON p.id = r.program_id
      JOIN final_results f ON f.registration_id = r.id
      WHERE r.id = ?
    `)
    .get(regId) as any;
  if (!row) return res.status(404).json({ error: 'Peserta tidak ditemukan.' });
  if (row.final_decision !== 'lulus' || !row.account_active) {
    return res.status(403).json({
      error: 'Sinkronisasi ke Personalia SATU DPBI hanya diperbolehkan untuk peserta yang telah dinyatakan LULUS dan berstatus Aktif.',
    });
  }

  const staff = getStaffDisplay(req.auth!.userId)!;
  const payload = {
    fullName: row.full_name,
    registrationNumber: row.registration_number,
    province: row.province,
    schoolOrInstitution: row.school_or_institution,
    programName: row.program_name,
    batchName: row.batch_name,
    certificateCode: row.certificate_code,
  };
  try {
    const idempotencyKey = `dpbi-personalia-${regId}-${row.registration_number}`;
    const syncRes = await submitPersonaliaToSatu(payload, idempotencyKey);
    if (!syncRes.synced) {
      db.prepare(
        'INSERT INTO satu_sync_logs (registration_id, sync_type, status, request_payload_json, error_message, triggered_by, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(regId, 'personalia_single', 'failed', JSON.stringify(payload), syncRes.reason || 'API key belum disetel', staff.full_name, idempotencyKey);
      return res.status(400).json({ error: syncRes.reason });
    }
    db.prepare("UPDATE final_results SET synced_personalia_at = datetime('now') WHERE registration_id = ?").run(regId);
    db.prepare(
      'INSERT INTO satu_sync_logs (registration_id, sync_type, status, request_payload_json, response_json, triggered_by, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(regId, 'personalia_single', 'success', JSON.stringify(payload), JSON.stringify(syncRes.response), staff.full_name, idempotencyKey);
    writeAuditLog({
      actorId: staff.id,
      actorName: staff.full_name,
      actorRole: staff.role_key,
      action: 'SATU_PERSONALIA_SYNCED',
      entityType: 'registration',
      entityId: regId,
      req,
    });
    return res.json({ ok: true, response: syncRes.response });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Sinkronisasi Personalia gagal.';
    db.prepare(
      'INSERT INTO satu_sync_logs (registration_id, sync_type, status, request_payload_json, error_message, triggered_by) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(regId, 'personalia_single', 'failed', JSON.stringify(payload), errMsg, staff.full_name);
    return res.status(502).json({ error: errMsg });
  }
});

// F. Result Publication & Announcements
adminRouter.patch('/programs/:id/publication', requirePermission('result_publication'), async (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const prog = db.prepare('SELECT * FROM programs WHERE id = ?').get(id) as any;
  if (!prog) return res.status(404).json({ error: 'Program tidak ditemukan.' });

  const { announcementPublished, publishScoresDetail } = req.body || {};
  const publishedFlag = announcementPublished !== undefined ? (announcementPublished ? 1 : 0) : prog.announcement_published;
  const policyJson = publishScoresDetail ? JSON.stringify(publishScoresDetail) : prog.publish_scores_json;

  db.prepare('UPDATE programs SET announcement_published = ?, publish_scores_json = ?, updated_at = datetime(\'now\') WHERE id = ?').run(
    publishedFlag,
    policyJson,
    id
  );

  if (publishedFlag === 1 && prog.announcement_published === 0) {
    const finalized = db
      .prepare(`
        SELECT r.id, r.user_id, r.email, r.full_name, r.registration_number
        FROM registrations r
        JOIN final_results f ON f.registration_id = r.id
        WHERE r.program_id = ? AND f.final_decision != 'belum_ditetapkan'
      `)
      .all(id) as any[];
    for (const p of finalized) {
      await triggerParticipantNotification({
        userId: p.user_id,
        registrationId: p.id,
        email: p.email,
        templateKey: 'result_published',
        variables: { name: p.full_name, regNo: p.registration_number },
      });
    }
  }

  const staff = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'RESULT_PUBLICATION_UPDATED',
    entityType: 'program',
    entityId: id,
    after: { announcementPublished: Boolean(publishedFlag) },
    req,
  });

  res.json({ ok: true });
});

adminRouter.get('/announcements', requirePermission('overview'), (_req, res) => {
  res.json({ announcements: db.prepare('SELECT * FROM announcements ORDER BY published_at DESC').all() });
});

adminRouter.post('/announcements', requirePermission('announcements_manage'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  if (!b.title || !b.content) return res.status(400).json({ error: 'Judul dan isi pengumuman wajib diisi.' });
  const ins = db
    .prepare('INSERT INTO announcements (program_id, title, category, summary, content, audience, is_published, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(
      b.programId ? Number(b.programId) : null,
      String(b.title).trim(),
      String(b.category || 'Resmi'),
      String(b.summary || String(b.content).slice(0, 140)),
      String(b.content).trim(),
      String(b.audience || 'publik'),
      b.isPublished !== false ? 1 : 0,
      req.auth!.userId
    );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

adminRouter.delete('/announcements/:id', requirePermission('announcements_manage'), (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// G. WhatsApp Groups Management
adminRouter.get('/whatsapp-groups', requirePermission('overview'), (_req, res) => {
  res.json({ groups: db.prepare('SELECT w.*, p.name as program_name FROM whatsapp_groups w JOIN programs p ON p.id = w.program_id ORDER BY w.id DESC').all() });
});

adminRouter.post('/whatsapp-groups', requirePermission('whatsapp_manage'), (req, res) => {
  const b = req.body || {};
  if (!b.programId || !b.title || !b.inviteUrl) {
    return res.status(400).json({ error: 'Program, nama grup, dan tautan undangan wajib diisi.' });
  }
  const ins = db
    .prepare('INSERT INTO whatsapp_groups (program_id, title, batch_label, invite_url, instructions, eligible_status, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      Number(b.programId),
      String(b.title).trim(),
      String(b.batchLabel || 'Batch Nasional'),
      String(b.inviteUrl).trim(),
      String(b.instructions || ''),
      String(b.eligibleStatus || 'lolos_administrasi'),
      b.isActive !== false ? 1 : 0
    );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

adminRouter.patch('/whatsapp-groups/:id', requirePermission('whatsapp_manage'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM whatsapp_groups WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Grup tidak ditemukan.' });
  const b = req.body || {};
  db.prepare('UPDATE whatsapp_groups SET title = ?, batch_label = ?, invite_url = ?, instructions = ?, is_active = ? WHERE id = ?').run(
    b.title ?? ex.title,
    b.batchLabel ?? ex.batch_label,
    b.inviteUrl ?? ex.invite_url,
    b.instructions ?? ex.instructions,
    b.isActive !== undefined ? (b.isActive ? 1 : 0) : ex.is_active,
    id
  );
  res.json({ ok: true });
});

// H. Reports & Export (CSV, XLSX, PDF)
adminRouter.get('/reports/export', requirePermission('export_reports'), async (req, res) => {
  const type = String(req.query.type || 'all');
  const format = String(req.query.format || 'csv').toLowerCase();
  const programId = req.query.programId ? Number(req.query.programId) : null;
  const whereProg = programId ? 'WHERE r.program_id = ?' : '';
  const args = programId ? [programId] : [];

  const rows = db
    .prepare(`
      SELECT r.registration_number, r.full_name, r.province, r.city, r.school_or_institution,
        r.admin_status, r.account_active,
        c.participation_status as cbt_status, c.score as cbt_score,
        v.submission_status as video_status, v.instagram_post_url,
        f.video_score, f.weighted_cbt, f.weighted_video, f.total_score, f.rank_order, f.final_decision
      FROM registrations r
      LEFT JOIN cbt_records c ON c.registration_id = r.id
      LEFT JOIN video_submissions v ON v.registration_id = r.id
      LEFT JOIN final_results f ON f.registration_id = r.id
      ${whereProg}
      ORDER BY COALESCE(f.rank_order, 999999) ASC, r.id DESC
    `)
    .all(...args) as any[];

  const mapped = rows.map((r) => ({
    'No. Registrasi': r.registration_number,
    'Nama Lengkap': r.full_name,
    'Provinsi': r.province,
    'Kota/Kabupaten': r.city,
    'Institusi': r.school_or_institution,
    'Status Administrasi': r.admin_status,
    'Status CBT': r.cbt_status,
    'Nilai CBT': r.cbt_score ?? '',
    'Status Video': r.video_status,
    'Nilai Video': r.video_score ?? '',
    'Total Akumulasi': r.total_score ?? '',
    'Peringkat': r.rank_order ?? '',
    'Keputusan Final': r.final_decision,
  }));

  if (format === 'pdf') {
    const cols = ['No. Registrasi', 'Nama', 'Provinsi', 'Adm', 'CBT', 'Video', 'Total', 'Keputusan'];
    const bodyRows = rows.map((r) => [
      r.registration_number,
      r.full_name,
      r.province,
      r.admin_status,
      String(r.cbt_score ?? '-'),
      String(r.video_score ?? '-'),
      String(r.total_score ?? '-'),
      r.final_decision,
    ]);
    const pdf = await buildAdminReportPdf(`Laporan Rekapitulasi DPBI (${type.toUpperCase()})`, cols, bodyRows);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Laporan-DPBI-${type}.pdf"`);
    return res.send(pdf);
  }

  const ws = XLSX.utils.json_to_sheet(mapped);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap DPBI');

  if (format === 'xlsx') {
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Laporan-DPBI-${type}.xlsx"`);
    return res.send(buf);
  }

  const csv = XLSX.utils.sheet_to_csv(ws);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="Laporan-DPBI-${type}.csv"`);
  return res.send(csv);
});

// CMS, Staff, Notifications, Audit Logs, SATU Integration Diagnostics
adminRouter.get('/cms', requirePermission('overview'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM cms_contents').all() as any[];
  res.json({
    sections: rows.map((r) => ({
      sectionKey: r.section_key,
      title: r.title,
      subtitle: r.subtitle,
      body: JSON.parse(r.body_json || '{}'),
      updatedAt: r.updated_at,
    })),
  });
});

adminRouter.put('/cms/:sectionKey', requirePermission('cms_manage'), (req: AuthenticatedRequest, res) => {
  const { title, subtitle, body } = req.body || {};
  const existing = db.prepare('SELECT * FROM cms_contents WHERE section_key = ?').get(req.params.sectionKey) as any;
  const staff = getStaffDisplay(req.auth!.userId)!;
  if (existing) {
    db.prepare('INSERT INTO cms_revisions (entity_type, entity_id, snapshot_json, edited_by) VALUES (?, ?, ?, ?)').run(
      'cms_section',
      req.params.sectionKey,
      JSON.stringify(existing),
      staff.full_name
    );
  }
  db.prepare(`
    INSERT INTO cms_contents (section_key, title, subtitle, body_json, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'))
    ON CONFLICT(section_key) DO UPDATE SET
      title = excluded.title, subtitle = excluded.subtitle, body_json = excluded.body_json, updated_at = datetime('now')
  `).run(req.params.sectionKey, String(title || ''), String(subtitle || ''), JSON.stringify(body || {}));
  res.json({ ok: true });
});

adminRouter.get('/notifications', requirePermission('notifications_manage'), (_req, res) => {
  const logs = db
    .prepare(`
      SELECT n.*, u.email, r.registration_number
      FROM notifications n
      JOIN users u ON u.id = n.user_id
      LEFT JOIN registrations r ON r.id = n.registration_id
      ORDER BY n.id DESC LIMIT 80
    `)
    .all();
  res.json({ logs });
});

adminRouter.post('/notifications/:id/retry', requirePermission('notifications_manage'), async (req, res) => {
  const notif = db
    .prepare('SELECT n.*, u.email FROM notifications n JOIN users u ON u.id = n.user_id WHERE n.id = ?')
    .get(Number(req.params.id)) as any;
  if (!notif) return res.status(404).json({ error: 'Notifikasi tidak ditemukan.' });

  const result = await dispatchEmailNotification({
    to: notif.email,
    subject: `[DPBI] ${notif.title}`,
    bodyText: notif.message,
    templateKey: notif.template_key,
  });

  db.prepare('UPDATE notifications SET status = ?, error_detail = ?, retry_count = retry_count + 1 WHERE id = ?').run(
    result.status,
    result.errorDetail || null,
    notif.id
  );
  res.json({ ok: true, status: result.status, errorDetail: result.errorDetail });
});

adminRouter.get('/staff', requirePermission('staff_manage'), (_req, res) => {
  const staff = db
    .prepare(`
      SELECT s.id, u.id as user_id, u.full_name, u.email, s.role_key, s.is_active, s.created_at
      FROM staff_accounts s
      JOIN users u ON u.id = s.user_id
      ORDER BY s.id ASC
    `)
    .all();
  res.json({ staff, roles: ADMIN_ROLE_LABELS });
});

adminRouter.post('/staff', requirePermission('staff_manage'), (req: AuthenticatedRequest, res) => {
  const { fullName, email, password, roleKey } = req.body || {};
  const emailClean = String(email || '').trim().toLowerCase();
  if (!fullName || !emailClean || String(password || '').length < 8 || !ADMIN_ROLE_LABELS[roleKey as AdminRoleKey]) {
    return res.status(400).json({ error: 'Lengkapi nama, email, kata sandi min. 8 karakter, dan role yang valid.' });
  }
  if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(emailClean)) {
    return res.status(409).json({ error: 'Email sudah digunakan.' });
  }
  const uRes = db
    .prepare("INSERT INTO users (email, password_hash, full_name, user_type) VALUES (?, ?, ?, 'staff')")
    .run(emailClean, hashPasswordSync(String(password)), String(fullName).trim());
  const userId = Number(uRes.lastInsertRowid);
  db.prepare('INSERT INTO staff_accounts (user_id, role_key, is_active) VALUES (?, ?, 1)').run(userId, roleKey);

  const actor = getStaffDisplay(req.auth!.userId)!;
  writeAuditLog({
    actorId: actor.id,
    actorName: actor.full_name,
    actorRole: actor.role_key,
    action: 'STAFF_ACCOUNT_CREATED',
    entityType: 'staff_account',
    entityId: userId,
    after: { email: emailClean, roleKey },
    req,
  });

  res.status(201).json({ userId });
});

adminRouter.get('/audit-logs', requirePermission('audit_read'), (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 120').all();
  res.json({ logs });
});

adminRouter.get('/integrations/satu-status', requirePermission('overview'), async (_req, res) => {
  const status = await inspectSatuGatewayStatus();
  res.json(status);
});

// Change Requests Management
adminRouter.get('/change-requests', requirePermission('participants_read'), (_req, res) => {
  const rows = db
    .prepare(`
      SELECT cr.*, r.registration_number, r.full_name as participant_name
      FROM change_requests cr
      JOIN registrations r ON r.id = cr.registration_id
      ORDER BY CASE WHEN cr.status = 'menunggu' THEN 0 ELSE 1 END, cr.id DESC
    `)
    .all() as any[];
  res.json({
    changeRequests: rows.map((c) => ({
      id: c.id,
      registrationId: c.registration_id,
      registrationNumber: c.registration_number,
      participantName: c.participant_name,
      fieldKey: c.field_key,
      currentValue: c.current_value,
      requestedValue: c.requested_value,
      reason: c.reason,
      status: c.status,
      adminNote: c.admin_note,
      reviewedBy: c.reviewed_by,
      reviewedAt: c.reviewed_at,
      createdAt: c.created_at,
    })),
  });
});

adminRouter.post('/change-requests/:id/resolve', requirePermission('registration_manage'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const cr = db.prepare('SELECT * FROM change_requests WHERE id = ?').get(id) as any;
  if (!cr) return res.status(404).json({ error: 'Permohonan koreksi data tidak ditemukan.' });

  const { status, adminNote } = req.body || {};
  if (!['disetujui', 'ditolak'].includes(String(status))) {
    return res.status(400).json({ error: 'Keputusan permohonan harus disetujui atau ditolak.' });
  }

  const colMap: Record<string, string> = {
    fullName: 'full_name',
    birthPlace: 'birth_place',
    birthDate: 'birth_date',
    nisn: 'nisn',
    schoolOrInstitution: 'school_or_institution',
    province: 'province',
    city: 'city',
    whatsapp: 'whatsapp',
  };

  const staff = getStaffDisplay(req.auth!.userId)!;
  db.transaction(() => {
    db.prepare('UPDATE change_requests SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime(\'now\') WHERE id = ?').run(
      status,
      adminNote ? String(adminNote).trim() : null,
      staff.id,
      id
    );
    if (status === 'disetujui' && colMap[cr.field_key]) {
      const targetCol = colMap[cr.field_key];
      db.prepare(`UPDATE registrations SET ${targetCol} = ?, updated_at = datetime('now') WHERE id = ?`).run(
        cr.requested_value,
        cr.registration_id
      );
      db.prepare(`
        INSERT INTO form_answers (registration_id, field_key, answer_value) VALUES (?, ?, ?)
        ON CONFLICT(registration_id, field_key) DO UPDATE SET answer_value = excluded.answer_value
      `).run(cr.registration_id, cr.field_key, cr.requested_value);
    }
  })();

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: status === 'disetujui' ? 'CHANGE_REQUEST_APPROVED' : 'CHANGE_REQUEST_REJECTED',
    entityType: 'registration',
    entityId: cr.registration_id,
    after: { fieldKey: cr.field_key, requestedValue: cr.requested_value, status },
    req,
  });

  res.json({ ok: true });
});

// Admin Support Live Chat Help Center (with 7-day automatic purge)
adminRouter.get('/support/conversations', requirePermission('aspirations_manage'), (req, res) => {
  purgeExpiredSupportMessages();
  const status = req.query.status ? String(req.query.status) : '';
  const where = status ? 'WHERE sc.status = ?' : '';
  const args = status ? [status] : [];

  const rows = db
    .prepare(`
      SELECT sc.*, u.full_name as participant_name, u.email as participant_email,
        r.registration_number, s.full_name as assigned_staff_name,
        (SELECT COUNT(*) FROM support_messages sm WHERE sm.conversation_id = sc.id AND sm.sender_type = 'participant' AND sm.is_read = 0) as unread_count
      FROM support_conversations sc
      JOIN users u ON u.id = sc.user_id
      LEFT JOIN registrations r ON r.id = sc.registration_id
      LEFT JOIN users s ON s.id = sc.assigned_staff_id
      ${where}
      ORDER BY CASE WHEN sc.status = 'menunggu_balasan' THEN 0 ELSE 1 END, sc.last_message_at DESC
    `)
    .all(...args) as any[];

  res.json({
    conversations: rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      registrationId: r.registration_id,
      registrationNumber: r.registration_number || null,
      participantName: r.participant_name,
      participantEmail: r.participant_email,
      category: r.category,
      subject: r.subject,
      status: r.status,
      assignedStaffId: r.assigned_staff_id,
      assignedStaffName: r.assigned_staff_name || null,
      internalNote: r.internal_note,
      lastMessageAt: r.last_message_at,
      createdAt: r.created_at,
      unreadCount: r.unread_count || 0,
    })),
  });
});

adminRouter.get('/support/conversations/:id/messages', requirePermission('aspirations_manage'), (req, res) => {
  purgeExpiredSupportMessages();
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM support_conversations WHERE id = ?').get(convId) as any;
  if (!conv) return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });

  db.prepare("UPDATE support_messages SET is_read = 1, read_at = COALESCE(read_at, datetime('now')) WHERE conversation_id = ? AND sender_type = 'participant' AND is_read = 0").run(convId);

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

adminRouter.post('/support/conversations/:id/messages', requirePermission('aspirations_manage'), chatUpload.single('file'), (req: AuthenticatedRequest, res) => {
  purgeExpiredSupportMessages();
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM support_conversations WHERE id = ?').get(convId) as any;
  if (!conv) return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });

  const messageText = String(req.body?.messageText || '').trim();
  if (!messageText && !req.file) {
    return res.status(400).json({ error: 'Isi balasan wajib diisi.' });
  }

  let attPath: string | null = null;
  let attName: string | null = null;
  let attMime: string | null = null;
  let attSize: number | null = null;

  if (req.file) {
    const ext = (req.file.originalname.split('.').pop() || '').toLowerCase();
    if (!['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext)) {
      return res.status(400).json({ error: 'Lampiran hanya mendukung gambar atau PDF.' });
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

  const staff = getStaffDisplay(req.auth!.userId)!;
  const ins = db
    .prepare(`
      INSERT INTO support_messages (
        conversation_id, sender_type, sender_user_id, sender_name, message_text,
        attachment_path, attachment_filename, attachment_mime, attachment_size_bytes, is_read, expires_at
      ) VALUES (?, 'admin', ?, ?, ?, ?, ?, ?, ?, 0, datetime('now', '+7 days'))
    `)
    .run(convId, staff.id, staff.full_name, messageText || '[Lampiran]', attPath, attName, attMime, attSize);

  db.prepare("UPDATE support_conversations SET status = 'dibalas', assigned_staff_id = COALESCE(assigned_staff_id, ?), last_message_at = datetime('now') WHERE id = ?").run(
    staff.id,
    convId
  );

  res.status(201).json({ id: Number(ins.lastInsertRowid), ok: true });
});

adminRouter.patch('/support/conversations/:id', requirePermission('aspirations_manage'), (req: AuthenticatedRequest, res) => {
  const convId = Number(req.params.id);
  const conv = db.prepare('SELECT * FROM support_conversations WHERE id = ?').get(convId) as any;
  if (!conv) return res.status(404).json({ error: 'Percakapan tidak ditemukan.' });

  const { status, internalNote, assignedStaffId } = req.body || {};
  const nextStatus = ['menunggu_balasan', 'dibalas', 'selesai', 'dialihkan'].includes(String(status)) ? String(status) : conv.status;

  db.prepare('UPDATE support_conversations SET status = ?, internal_note = ?, assigned_staff_id = ? WHERE id = ?').run(
    nextStatus,
    internalNote !== undefined ? String(internalNote) : conv.internal_note,
    assignedStaffId !== undefined ? (assignedStaffId ? Number(assignedStaffId) : null) : conv.assigned_staff_id,
    convId
  );
  res.json({ ok: true });
});

adminRouter.get('/support/attachments/:msgId', requirePermission('aspirations_manage'), (req, res) => {
  const row = db.prepare('SELECT * FROM support_messages WHERE id = ?').get(Number(req.params.msgId)) as any;
  if (!row || !row.attachment_path || !fs.existsSync(row.attachment_path)) {
    return res.status(404).json({ error: 'Lampiran tidak ditemukan atau sudah kedaluwarsa.' });
  }
  res.setHeader('Content-Type', row.attachment_mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `inline; filename="${String(row.attachment_filename || 'lampiran').replace(/"/g, '')}"`);
  return res.sendFile(row.attachment_path);
});
