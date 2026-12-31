import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import multer from 'multer';
import { BACKUPS_DIR, DB_PATH, PUBLIC_MEDIA_DIR, db } from '../db';
import { type AuthenticatedRequest, requirePermission, writeAuditLog } from '../auth';
import { ADMIN_ROLE_LABELS, ROLE_PERMISSIONS } from '../../src/lib/selectionEngine';
import { submitPersonaliaToSatu } from '../satuAdapter';
import type { AdminRoleKey } from '../../src/types';

export const adminCmsRouter = express.Router();

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function getStaffActor(userId: number) {
  return db
    .prepare('SELECT u.id, u.full_name, u.email, s.role_key FROM users u JOIN staff_accounts s ON s.user_id = u.id WHERE u.id = ?')
    .get(userId) as { id: number; full_name: string; email: string; role_key: AdminRoleKey } | undefined;
}

function getMediaUsageLocations(mediaId: number, fileUrl: string): string[] {
  const locations: string[] = [];
  const identity = db.prepare('SELECT logo_url, favicon_url FROM site_identity WHERE id = 1').get() as any;
  if (identity?.logo_url === fileUrl || identity?.favicon_url === fileUrl) {
    locations.push('Identitas Website (Logo/Favicon)');
  }
  const heroMedia = db.prepare("SELECT body_json FROM cms_contents WHERE section_key = 'hero_media'").get() as any;
  if (heroMedia) {
    try {
      const parsed = JSON.parse(heroMedia.body_json || '{}');
      if (parsed.heroImageUrl === fileUrl) locations.push('Foto Utama Hero Beranda');
      if (parsed.cultureImageUrl === fileUrl) locations.push('Foto Pilar Budaya Beranda');
      if (parsed.forumImageUrl === fileUrl) locations.push('Foto Forum Pelajar Beranda');
    } catch {
      // ignore
    }
  }
  const albums = db.prepare('SELECT title FROM gallery_albums WHERE cover_media_id = ?').all(mediaId) as Array<{ title: string }>;
  for (const a of albums) locations.push(`Sampul Album Galeri: ${a.title}`);
  const photos = db
    .prepare('SELECT ga.title FROM gallery_photos gp JOIN gallery_albums ga ON ga.id = gp.album_id WHERE gp.media_id = ?')
    .all(mediaId) as Array<{ title: string }>;
  for (const p of photos) locations.push(`Foto Album Galeri: ${p.title}`);
  const arts = db.prepare('SELECT title FROM cms_articles WHERE cover_media_id = ?').all(mediaId) as Array<{ title: string }>;
  for (const ar of arts) locations.push(`Artikel: ${ar.title}`);
  return locations;
}

// 1. Site Identity CMS
adminCmsRouter.get('/identity', requirePermission('overview'), (_req, res) => {
  const row = db.prepare('SELECT * FROM site_identity WHERE id = 1').get() as any;
  res.json({ identity: row || null });
});

adminCmsRouter.put('/identity', requirePermission('cms_manage'), (req: AuthenticatedRequest, res) => {
  const existing = db.prepare('SELECT * FROM site_identity WHERE id = 1').get() as any;
  if (!existing) return res.status(404).json({ error: 'Identitas situs tidak ditemukan.' });
  const b = req.body || {};

  const staff = getStaffActor(req.auth!.userId)!;
  db.prepare('INSERT INTO cms_revisions (entity_type, entity_id, snapshot_json, edited_by) VALUES (?, ?, ?, ?)').run(
    'site_identity',
    '1',
    JSON.stringify(existing),
    staff.full_name
  );

  db.prepare(`
    UPDATE site_identity SET
      site_name = ?, short_name = ?, tagline = ?, logo_url = ?, favicon_url = ?,
      primary_gold = ?, accent_brown = ?, satu_portal_url = ?,
      footer_ecosystem_text = ?, footer_satu_text = ?, footer_powered_text = ?,
      social_instagram = ?, social_youtube = ?, social_tiktok = ?,
      contact_email = ?, contact_phone = ?, contact_address = ?,
      seo_title = ?, seo_description = ?, updated_at = datetime('now')
    WHERE id = 1
  `).run(
    String(b.site_name ?? existing.site_name).trim(),
    String(b.short_name ?? existing.short_name).trim(),
    String(b.tagline ?? existing.tagline).trim(),
    String(b.logo_url ?? existing.logo_url).trim(),
    String(b.favicon_url ?? existing.favicon_url).trim(),
    String(b.primary_gold ?? existing.primary_gold).trim(),
    String(b.accent_brown ?? existing.accent_brown).trim(),
    String(b.satu_portal_url ?? existing.satu_portal_url).trim(),
    String(b.footer_ecosystem_text ?? existing.footer_ecosystem_text).trim(),
    String(b.footer_satu_text ?? existing.footer_satu_text).trim(),
    String(b.footer_powered_text ?? existing.footer_powered_text).trim(),
    String(b.social_instagram ?? existing.social_instagram).trim(),
    String(b.social_youtube ?? existing.social_youtube).trim(),
    String(b.social_tiktok ?? existing.social_tiktok).trim(),
    String(b.contact_email ?? existing.contact_email).trim(),
    String(b.contact_phone ?? existing.contact_phone).trim(),
    String(b.contact_address ?? existing.contact_address).trim(),
    String(b.seo_title ?? existing.seo_title).trim(),
    String(b.seo_description ?? existing.seo_description).trim()
  );

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'SITE_IDENTITY_UPDATED',
    entityType: 'site_identity',
    entityId: 1,
    req,
  });

  res.json({ ok: true });
});

// 2. Media Library (Upload, Metadata, Crop/Focal, Safe In-Use Delete Check)
adminCmsRouter.get('/media', requirePermission('overview'), (req, res) => {
  const category = req.query.category ? String(req.query.category) : '';
  const rows = (
    category
      ? db.prepare('SELECT * FROM media_library WHERE category = ? ORDER BY sort_order ASC, id DESC').all(category)
      : db.prepare('SELECT * FROM media_library ORDER BY sort_order ASC, id DESC').all()
  ) as any[];

  const items = rows.map((m) => ({
    id: m.id,
    title: m.title,
    category: m.category,
    fileUrl: m.file_url,
    filename: m.filename,
    mimeType: m.mime_type,
    fileSizeBytes: m.file_size_bytes,
    altText: m.alt_text,
    caption: m.caption,
    focalPosition: m.focal_position,
    sortOrder: m.sort_order,
    isFeatured: Boolean(m.is_featured),
    createdAt: m.created_at,
    inUseLocations: getMediaUsageLocations(m.id, m.file_url),
  }));
  res.json({ media: items });
});

adminCmsRouter.post('/media', requirePermission('media_manage'), mediaUpload.single('file'), (req: AuthenticatedRequest, res) => {
  if (!req.file) return res.status(400).json({ error: 'Pilih file gambar atau dokumen PDF terlebih dahulu.' });
  const ext = (req.file.originalname.split('.').pop() || '').toLowerCase();
  if (!['png', 'jpg', 'jpeg', 'webp', 'pdf'].includes(ext)) {
    return res.status(400).json({ error: 'Format Media Library mendukung PNG, JPG, JPEG, WEBP, dan PDF.' });
  }
  const safeBase = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${safeBase}`;
  const targetPath = path.resolve(PUBLIC_MEDIA_DIR, uniqueName);
  if (!targetPath.startsWith(PUBLIC_MEDIA_DIR + path.sep)) {
    return res.status(400).json({ error: 'Path penyimpanan media tidak valid.' });
  }
  fs.writeFileSync(targetPath, req.file.buffer);

  const b = req.body || {};
  const fileUrl = `/api/public/media-file/${uniqueName}`;
  const staff = getStaffActor(req.auth!.userId)!;

  const ins = db.prepare(`
    INSERT INTO media_library (title, category, file_url, storage_path, filename, mime_type, file_size_bytes, alt_text, caption, focal_position, sort_order, is_featured, uploaded_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(b.title || req.file.originalname).trim(),
    String(b.category || 'Kegiatan DPBI').trim(),
    fileUrl,
    uniqueName,
    req.file.originalname,
    req.file.mimetype,
    req.file.size,
    String(b.altText || b.title || req.file.originalname).trim(),
    String(b.caption || '').trim(),
    String(b.focalPosition || 'center center').trim(),
    Number(b.sortOrder || 10),
    b.isFeatured === 'true' || b.isFeatured === true ? 1 : 0,
    staff.id
  );

  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'MEDIA_UPLOADED',
    entityType: 'media_library',
    entityId: Number(ins.lastInsertRowid),
    after: { filename: req.file.originalname, category: b.category || 'Kegiatan DPBI' },
    req,
  });

  res.status(201).json({ id: Number(ins.lastInsertRowid), fileUrl });
});

adminCmsRouter.patch('/media/:id', requirePermission('media_manage'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM media_library WHERE id = ?').get(id) as any;
  if (!existing) return res.status(404).json({ error: 'Media tidak ditemukan.' });
  const b = req.body || {};
  db.prepare(`
    UPDATE media_library SET
      title = ?, category = ?, alt_text = ?, caption = ?, focal_position = ?, sort_order = ?, is_featured = ?
    WHERE id = ?
  `).run(
    b.title ?? existing.title,
    b.category ?? existing.category,
    b.altText ?? existing.alt_text,
    b.caption ?? existing.caption,
    b.focalPosition ?? existing.focal_position,
    b.sortOrder !== undefined ? Number(b.sortOrder) : existing.sort_order,
    b.isFeatured !== undefined ? (b.isFeatured ? 1 : 0) : existing.is_featured,
    id
  );
  res.json({ ok: true });
});

adminCmsRouter.delete('/media/:id', requirePermission('media_manage'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM media_library WHERE id = ?').get(id) as any;
  if (!existing) return res.status(404).json({ error: 'Media tidak ditemukan.' });

  const inUse = getMediaUsageLocations(id, existing.file_url);
  if (inUse.length > 0 && req.query.force !== 'true') {
    return res.status(409).json({
      error: `Media sedang digunakan di: ${inUse.join(', ')}. Hapus paksa hanya jika yakin.`,
      inUseLocations: inUse,
    });
  }

  db.prepare('DELETE FROM media_library WHERE id = ?').run(id);
  if (existing.storage_path) {
    const filePath = path.resolve(PUBLIC_MEDIA_DIR, path.basename(existing.storage_path));
    if (filePath.startsWith(PUBLIC_MEDIA_DIR + path.sep) && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
  const staff = getStaffActor(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'MEDIA_DELETED',
    entityType: 'media_library',
    entityId: id,
    before: { title: existing.title, inUse },
    req,
  });
  res.json({ ok: true });
});

// 3. Gallery Albums & Photos Management
adminCmsRouter.get('/gallery', requirePermission('overview'), (_req, res) => {
  const albums = db.prepare(`
    SELECT ga.*, m.file_url as cover_url
    FROM gallery_albums ga
    LEFT JOIN media_library m ON m.id = ga.cover_media_id
    ORDER BY ga.sort_order ASC, ga.id DESC
  `).all() as any[];

  const photos = db.prepare(`
    SELECT gp.*, m.file_url, m.alt_text, m.focal_position, m.title as media_title
    FROM gallery_photos gp
    JOIN media_library m ON m.id = gp.media_id
    ORDER BY gp.sort_order ASC, gp.id ASC
  `).all() as any[];

  const result = albums.map((a) => ({
    id: a.id,
    title: a.title,
    description: a.description,
    activityDate: a.activity_date,
    coverMediaId: a.cover_media_id,
    coverUrl: a.cover_url,
    isPublished: Boolean(a.is_published),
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
  res.json({ albums: result });
});

adminCmsRouter.post('/gallery/albums', requirePermission('gallery_manage'), (req, res) => {
  const b = req.body || {};
  if (!String(b.title || '').trim()) return res.status(400).json({ error: 'Judul album galeri wajib diisi.' });
  const ins = db.prepare(`
    INSERT INTO gallery_albums (title, description, activity_date, cover_media_id, is_published, sort_order)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    String(b.title).trim(),
    String(b.description || '').trim(),
    String(b.activityDate || new Date().toISOString().slice(0, 10)),
    b.coverMediaId ? Number(b.coverMediaId) : null,
    b.isPublished !== false ? 1 : 0,
    Number(b.sortOrder || 10)
  );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

adminCmsRouter.patch('/gallery/albums/:id', requirePermission('gallery_manage'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM gallery_albums WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Album tidak ditemukan.' });
  const b = req.body || {};
  db.prepare(`
    UPDATE gallery_albums SET title = ?, description = ?, activity_date = ?, cover_media_id = ?, is_published = ?, sort_order = ?
    WHERE id = ?
  `).run(
    b.title ?? ex.title,
    b.description ?? ex.description,
    b.activityDate ?? ex.activity_date,
    b.coverMediaId !== undefined ? (b.coverMediaId ? Number(b.coverMediaId) : null) : ex.cover_media_id,
    b.isPublished !== undefined ? (b.isPublished ? 1 : 0) : ex.is_published,
    b.sortOrder !== undefined ? Number(b.sortOrder) : ex.sort_order,
    id
  );
  res.json({ ok: true });
});

adminCmsRouter.delete('/gallery/albums/:id', requirePermission('gallery_manage'), (req, res) => {
  db.prepare('DELETE FROM gallery_albums WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

adminCmsRouter.post('/gallery/albums/:id/photos', requirePermission('gallery_manage'), (req, res) => {
  const albumId = Number(req.params.id);
  const { mediaId, caption, sortOrder } = req.body || {};
  if (!mediaId) return res.status(400).json({ error: 'Pilih media foto dari Media Library.' });
  db.prepare(`
    INSERT INTO gallery_photos (album_id, media_id, caption, sort_order)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(album_id, media_id) DO UPDATE SET caption = excluded.caption, sort_order = excluded.sort_order
  `).run(albumId, Number(mediaId), String(caption || '').trim(), Number(sortOrder || 10));
  res.status(201).json({ ok: true });
});

adminCmsRouter.delete('/gallery/photos/:photoId', requirePermission('gallery_manage'), (req, res) => {
  db.prepare('DELETE FROM gallery_photos WHERE id = ?').run(Number(req.params.photoId));
  res.json({ ok: true });
});

// 4. CMS Articles / Berita (with Revision History & Scheduling)
adminCmsRouter.get('/articles', requirePermission('overview'), (_req, res) => {
  const rows = db.prepare(`
    SELECT a.*, m.file_url as cover_url
    FROM cms_articles a
    LEFT JOIN media_library m ON m.id = a.cover_media_id
    ORDER BY a.id DESC
  `).all() as any[];
  res.json({
    articles: rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      category: r.category,
      summary: r.summary,
      content: r.content,
      coverMediaId: r.cover_media_id,
      coverUrl: r.cover_url,
      seoTitle: r.seo_title,
      seoDescription: r.seo_description,
      status: r.status,
      publishAt: r.publish_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

adminCmsRouter.post('/articles', requirePermission('cms_manage'), (req: AuthenticatedRequest, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  if (!title || !String(b.content || '').trim()) {
    return res.status(400).json({ error: 'Judul dan isi artikel wajib diisi.' });
  }
  const slugBase = String(b.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  const slug = db.prepare('SELECT id FROM cms_articles WHERE slug = ?').get(slugBase)
    ? `${slugBase}-${Date.now().toString().slice(-4)}`
    : slugBase;
  const staff = getStaffActor(req.auth!.userId)!;
  const ins = db.prepare(`
    INSERT INTO cms_articles (slug, title, category, summary, content, cover_media_id, seo_title, seo_description, status, publish_at, author_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    slug,
    title,
    String(b.category || 'Berita').trim(),
    String(b.summary || String(b.content).slice(0, 150)).trim(),
    String(b.content).trim(),
    b.coverMediaId ? Number(b.coverMediaId) : null,
    String(b.seoTitle || title).trim(),
    String(b.seoDescription || b.summary || '').trim(),
    String(b.status || 'published'),
    b.publishAt ? String(b.publishAt) : new Date().toISOString(),
    staff.id
  );
  res.status(201).json({ id: Number(ins.lastInsertRowid), slug });
});

adminCmsRouter.patch('/articles/:id', requirePermission('cms_manage'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM cms_articles WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Artikel tidak ditemukan.' });
  const staff = getStaffActor(req.auth!.userId)!;

  db.prepare('INSERT INTO cms_revisions (entity_type, entity_id, snapshot_json, edited_by) VALUES (?, ?, ?, ?)').run(
    'cms_article',
    String(id),
    JSON.stringify(ex),
    staff.full_name
  );

  const b = req.body || {};
  db.prepare(`
    UPDATE cms_articles SET
      title = ?, category = ?, summary = ?, content = ?, cover_media_id = ?,
      seo_title = ?, seo_description = ?, status = ?, publish_at = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(
    b.title ?? ex.title,
    b.category ?? ex.category,
    b.summary ?? ex.summary,
    b.content ?? ex.content,
    b.coverMediaId !== undefined ? (b.coverMediaId ? Number(b.coverMediaId) : null) : ex.cover_media_id,
    b.seoTitle ?? ex.seo_title,
    b.seoDescription ?? ex.seo_description,
    b.status ?? ex.status,
    b.publishAt !== undefined ? b.publishAt : ex.publish_at,
    id
  );
  res.json({ ok: true });
});

adminCmsRouter.get('/articles/:id/revisions', requirePermission('cms_manage'), (req, res) => {
  const revs = db
    .prepare("SELECT * FROM cms_revisions WHERE entity_type = 'cms_article' AND entity_id = ? ORDER BY id DESC LIMIT 15")
    .all(String(req.params.id));
  res.json({ revisions: revs });
});

adminCmsRouter.delete('/articles/:id', requirePermission('cms_manage'), (req, res) => {
  db.prepare('DELETE FROM cms_articles WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// 5. Aspirations / Help Center Management
adminCmsRouter.get('/aspirations', requirePermission('aspirations_manage'), (_req, res) => {
  const rows = db.prepare(`
    SELECT a.*, r.registration_number
    FROM aspirations a
    LEFT JOIN registrations r ON r.id = a.registration_id
    ORDER BY CASE WHEN a.status = 'baru' THEN 0 WHEN a.status = 'diproses' THEN 1 ELSE 2 END, a.id DESC
  `).all();
  res.json({ aspirations: rows });
});

adminCmsRouter.patch('/aspirations/:id', requirePermission('aspirations_manage'), (req: AuthenticatedRequest, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM aspirations WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Tiket aspirasi tidak ditemukan.' });
  const { status, adminReply } = req.body || {};
  const staff = getStaffActor(req.auth!.userId)!;
  db.prepare(`
    UPDATE aspirations SET status = ?, admin_reply = ?, replied_by = ?, replied_at = datetime('now') WHERE id = ?
  `).run(
    ['baru', 'diproses', 'selesai'].includes(String(status)) ? String(status) : ex.status,
    adminReply !== undefined ? String(adminReply).trim() : ex.admin_reply,
    staff.id,
    id
  );
  res.json({ ok: true });
});

// 6. Staff Roles Matrix & Toggle Active/Role
adminCmsRouter.get('/staff/roles', requirePermission('overview'), (_req, res) => {
  res.json({
    roleLabels: ADMIN_ROLE_LABELS,
    rolePermissions: ROLE_PERMISSIONS,
  });
});

adminCmsRouter.patch('/staff/:staffId', requirePermission('staff_manage'), (req: AuthenticatedRequest, res) => {
  const staffId = Number(req.params.staffId);
  const row = db.prepare('SELECT * FROM staff_accounts WHERE id = ?').get(staffId) as any;
  if (!row) return res.status(404).json({ error: 'Akun panitia tidak ditemukan.' });
  const { roleKey, isActive } = req.body || {};

  if (row.user_id === req.auth!.userId && isActive === false) {
    return res.status(400).json({ error: 'Anda tidak dapat menonaktifkan akun Super Admin yang sedang Anda gunakan.' });
  }
  const newRole = roleKey && ADMIN_ROLE_LABELS[roleKey as AdminRoleKey] ? roleKey : row.role_key;
  const newActive = isActive !== undefined ? (isActive ? 1 : 0) : row.is_active;

  db.prepare('UPDATE staff_accounts SET role_key = ?, is_active = ? WHERE id = ?').run(newRole, newActive, staffId);
  const actor = getStaffActor(req.auth!.userId)!;
  writeAuditLog({
    actorId: actor.id,
    actorName: actor.full_name,
    actorRole: actor.role_key,
    action: 'STAFF_ROLE_UPDATED',
    entityType: 'staff_account',
    entityId: staffId,
    before: { role_key: row.role_key, is_active: row.is_active },
    after: { role_key: newRole, is_active: newActive },
    req,
  });
  res.json({ ok: true });
});

// 7. SATU DPBI Sync Logs & Batch Reconcile
adminCmsRouter.get('/integrations/satu-logs', requirePermission('overview'), (_req, res) => {
  const logs = db.prepare(`
    SELECT s.*, r.registration_number, r.full_name
    FROM satu_sync_logs s
    LEFT JOIN registrations r ON r.id = s.registration_id
    ORDER BY s.id DESC LIMIT 60
  `).all();
  const summary = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as successCount,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failedCount,
      MAX(created_at) as lastSyncAt
    FROM satu_sync_logs
  `).get();
  res.json({ logs, summary });
});

adminCmsRouter.post('/integrations/satu-sync-batch', requirePermission('personalia_sync'), async (req: AuthenticatedRequest, res) => {
  const eligible = db.prepare(`
    SELECT r.*, p.name as program_name, p.batch_name, f.certificate_code
    FROM registrations r
    JOIN programs p ON p.id = r.program_id
    JOIN final_results f ON f.registration_id = r.id
    WHERE f.final_decision = 'lulus' AND r.account_active = 1 AND f.synced_personalia_at IS NULL
  `).all() as any[];

  const staff = getStaffActor(req.auth!.userId)!;
  let synced = 0;
  let failed = 0;
  let lastError: string | null = null;

  for (const row of eligible) {
    const idempotencyKey = `dpbi-batch-${row.id}-${row.registration_number}`;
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
      const syncRes = await submitPersonaliaToSatu(payload, idempotencyKey);
      if (syncRes.synced) {
        db.prepare("UPDATE final_results SET synced_personalia_at = datetime('now') WHERE registration_id = ?").run(row.id);
        db.prepare(
          'INSERT INTO satu_sync_logs (registration_id, sync_type, status, request_payload_json, response_json, triggered_by, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(row.id, 'personalia_batch', 'success', JSON.stringify(payload), JSON.stringify(syncRes.response), staff.full_name, idempotencyKey);
        synced += 1;
      } else {
        failed += 1;
        lastError = syncRes.reason || 'SATU_DPBI_API_KEY belum dikonfigurasi.';
        db.prepare(
          'INSERT INTO satu_sync_logs (registration_id, sync_type, status, request_payload_json, error_message, triggered_by, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)'
        ).run(row.id, 'personalia_batch', 'failed', JSON.stringify(payload), lastError, staff.full_name, idempotencyKey);
      }
    } catch (err) {
      failed += 1;
      lastError = err instanceof Error ? err.message : 'Gagal menghubungi SATU DPBI';
      db.prepare(
        'INSERT INTO satu_sync_logs (registration_id, sync_type, status, request_payload_json, error_message, triggered_by, idempotency_key) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(row.id, 'personalia_batch', 'failed', JSON.stringify(payload), lastError, staff.full_name, idempotencyKey);
    }
  }

  res.json({ ok: failed === 0 && eligible.length > 0, eligibleCount: eligible.length, synced, failed, lastError });
});

// 8. Backup & Recovery Snapshot Console (including Safe Restore)
adminCmsRouter.get('/backups', requirePermission('backup_manage'), (_req, res) => {
  const backups = db.prepare('SELECT * FROM backup_history ORDER BY id DESC LIMIT 30').all();
  res.json({ backups });
});

adminCmsRouter.post('/backups', requirePermission('backup_manage'), async (req: AuthenticatedRequest, res) => {
  const staff = getStaffActor(req.auth!.userId)!;
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `dpbi-backup-${stamp}.sqlite`;
  const destPath = path.resolve(BACKUPS_DIR, filename);
  if (!destPath.startsWith(BACKUPS_DIR + path.sep)) {
    return res.status(400).json({ error: 'Lokasi backup tidak valid.' });
  }

  try {
    await db.backup(destPath);
    const stat = fs.statSync(destPath);
    const ins = db.prepare(
      'INSERT INTO backup_history (backup_type, filename, file_path, file_size_bytes, created_by, notes) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('full_sqlite', filename, filename, stat.size, staff.full_name, String(req.body?.notes || 'Snapshot SQLite Konsisten'));

    writeAuditLog({
      actorId: staff.id,
      actorName: staff.full_name,
      actorRole: staff.role_key,
      action: 'SYSTEM_BACKUP_CREATED',
      entityType: 'backup',
      entityId: Number(ins.lastInsertRowid),
      after: { filename, bytes: stat.size },
      req,
    });
    res.status(201).json({ id: Number(ins.lastInsertRowid), filename, bytes: stat.size });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membuat backup database.' });
  }
});

adminCmsRouter.get('/backups/:id/download', requirePermission('backup_manage'), (req, res) => {
  const row = db.prepare('SELECT * FROM backup_history WHERE id = ?').get(Number(req.params.id)) as any;
  if (!row) return res.status(404).json({ error: 'File backup tidak ditemukan.' });
  const target = path.resolve(BACKUPS_DIR, path.basename(row.filename));
  if (!target.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(target)) {
    return res.status(404).json({ error: 'Berkas backup sudah tidak tersedia di disk.' });
  }
  res.download(target, row.filename);
});

adminCmsRouter.post('/backups/:id/restore', requirePermission('backup_manage'), async (req: AuthenticatedRequest, res) => {
  const row = db.prepare('SELECT * FROM backup_history WHERE id = ?').get(Number(req.params.id)) as any;
  if (!row) return res.status(404).json({ error: 'Snapshot backup tidak ditemukan.' });
  const sourcePath = path.resolve(BACKUPS_DIR, path.basename(row.filename));
  if (!sourcePath.startsWith(BACKUPS_DIR + path.sep) || !fs.existsSync(sourcePath)) {
    return res.status(404).json({ error: 'Berkas backup tidak ditemukan di penyimpanan.' });
  }

  const staff = getStaffActor(req.auth!.userId)!;
  try {
    // 1. Pre-restore safety snapshot
    const preStamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const preName = `dpbi-pre-restore-${preStamp}.sqlite`;
    const prePath = path.resolve(BACKUPS_DIR, preName);
    await db.backup(prePath);
    const preStat = fs.statSync(prePath);
    db.prepare(
      'INSERT INTO backup_history (backup_type, filename, file_path, file_size_bytes, created_by, notes) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('pre_restore_safety', preName, preName, preStat.size, staff.full_name, `Auto-snapshot sebelum restore ${row.filename}`);

    // 2. Restore backup cleanly via SQLite online backup API
    const srcDb = new Database(sourcePath, { readonly: true });
    await srcDb.backup(DB_PATH);
    srcDb.close();

    writeAuditLog({
      actorId: staff.id,
      actorName: staff.full_name,
      actorRole: staff.role_key,
      action: 'SYSTEM_BACKUP_RESTORED',
      entityType: 'backup',
      entityId: row.id,
      after: { restoredFrom: row.filename, safetySnapshot: preName },
      req,
    });
    return res.json({ ok: true, restoredFrom: row.filename, safetySnapshot: preName });
  } catch (err) {
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal memulihkan database dari snapshot.' });
  }
});

// 9. Featured Cultural Programs CMS (Behind The Culture, Sedapnya Warisanku, Budaya Masuk Sekolah)
adminCmsRouter.get('/featured-programs', requirePermission('overview'), (_req, res) => {
  const rows = db
    .prepare(`
      SELECT fp.*, m.file_url as cover_url
      FROM featured_programs fp
      LEFT JOIN media_library m ON m.id = fp.cover_media_id
      ORDER BY fp.sort_order ASC, fp.id ASC
    `)
    .all() as any[];
  res.json({
    featuredPrograms: rows.map((fp) => ({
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
    })),
  });
});

adminCmsRouter.post('/featured-programs', requirePermission('cms_manage'), (req, res) => {
  const b = req.body || {};
  const title = String(b.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Judul program unggulan wajib diisi.' });
  const slug = String(b.slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-')).replace(/^-|-$/g, '');
  const ins = db
    .prepare(`
      INSERT INTO featured_programs (
        slug, title, tagline, description, objectives, target_audience, activity_format,
        sample_activities_json, contribution_info, cover_media_id, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      slug,
      title,
      String(b.tagline || ''),
      String(b.description || ''),
      String(b.objectives || ''),
      String(b.targetAudience || ''),
      String(b.activityFormat || ''),
      JSON.stringify(Array.isArray(b.sampleActivities) ? b.sampleActivities : []),
      String(b.contributionInfo || ''),
      b.coverMediaId ? Number(b.coverMediaId) : null,
      b.isActive !== false ? 1 : 0,
      Number(b.sortOrder || 10)
    );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

adminCmsRouter.patch('/featured-programs/:id', requirePermission('cms_manage'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM featured_programs WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Program unggulan tidak ditemukan.' });
  const b = req.body || {};
  db.prepare(`
    UPDATE featured_programs SET
      title = ?, tagline = ?, description = ?, objectives = ?, target_audience = ?,
      activity_format = ?, sample_activities_json = ?, contribution_info = ?,
      cover_media_id = ?, is_active = ?, sort_order = ?
    WHERE id = ?
  `).run(
    b.title ?? ex.title,
    b.tagline ?? ex.tagline,
    b.description ?? ex.description,
    b.objectives ?? ex.objectives,
    b.targetAudience ?? ex.target_audience,
    b.activityFormat ?? ex.activity_format,
    b.sampleActivities ? JSON.stringify(b.sampleActivities) : ex.sample_activities_json,
    b.contributionInfo ?? ex.contribution_info,
    b.coverMediaId !== undefined ? (b.coverMediaId ? Number(b.coverMediaId) : null) : ex.cover_media_id,
    b.isActive !== undefined ? (b.isActive ? 1 : 0) : ex.is_active,
    b.sortOrder !== undefined ? Number(b.sortOrder) : ex.sort_order,
    id
  );
  res.json({ ok: true });
});

adminCmsRouter.delete('/featured-programs/:id', requirePermission('cms_manage'), (req, res) => {
  db.prepare('DELETE FROM featured_programs WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// 10. Testimonials CMS
adminCmsRouter.get('/testimonials', requirePermission('overview'), (_req, res) => {
  const rows = db.prepare('SELECT * FROM testimonials ORDER BY sort_order ASC, id ASC').all() as any[];
  res.json({
    testimonials: rows.map((t) => ({
      id: t.id,
      personName: t.person_name,
      roleOrBatch: t.role_or_batch,
      province: t.province,
      quote: t.quote,
      avatarUrl: t.avatar_url,
      isPublished: Boolean(t.is_published),
      sortOrder: t.sort_order,
    })),
  });
});

adminCmsRouter.post('/testimonials', requirePermission('cms_manage'), (req, res) => {
  const b = req.body || {};
  if (!String(b.personName || '').trim() || !String(b.quote || '').trim()) {
    return res.status(400).json({ error: 'Nama narasumber dan kutipan testimoni wajib diisi.' });
  }
  const ins = db
    .prepare('INSERT INTO testimonials (person_name, role_or_batch, province, quote, avatar_url, is_published, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      String(b.personName).trim(),
      String(b.roleOrBatch || 'Delegasi DPBI').trim(),
      String(b.province || 'Indonesia').trim(),
      String(b.quote).trim(),
      b.avatarUrl ? String(b.avatarUrl).trim() : null,
      b.isPublished !== false ? 1 : 0,
      Number(b.sortOrder || 10)
    );
  res.status(201).json({ id: Number(ins.lastInsertRowid) });
});

adminCmsRouter.patch('/testimonials/:id', requirePermission('cms_manage'), (req, res) => {
  const id = Number(req.params.id);
  const ex = db.prepare('SELECT * FROM testimonials WHERE id = ?').get(id) as any;
  if (!ex) return res.status(404).json({ error: 'Testimoni tidak ditemukan.' });
  const b = req.body || {};
  db.prepare('UPDATE testimonials SET person_name = ?, role_or_batch = ?, province = ?, quote = ?, is_published = ?, sort_order = ? WHERE id = ?').run(
    b.personName ?? ex.person_name,
    b.roleOrBatch ?? ex.role_or_batch,
    b.province ?? ex.province,
    b.quote ?? ex.quote,
    b.isPublished !== undefined ? (b.isPublished ? 1 : 0) : ex.is_published,
    b.sortOrder !== undefined ? Number(b.sortOrder) : ex.sort_order,
    id
  );
  res.json({ ok: true });
});

adminCmsRouter.delete('/testimonials/:id', requirePermission('cms_manage'), (req, res) => {
  db.prepare('DELETE FROM testimonials WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// 11. System Settings (Email OTP Verification Toggle, SATU Endpoint URL, Chat Retention)
adminCmsRouter.get('/settings', requirePermission('overview'), (_req, res) => {
  const rows = db.prepare('SELECT setting_key, setting_value, updated_at FROM system_settings').all() as Array<{
    setting_key: string;
    setting_value: string;
    updated_at: string;
  }>;
  const map: Record<string, string> = {};
  for (const r of rows) map[r.setting_key] = r.setting_value;
  res.json({ settings: map });
});

adminCmsRouter.put('/settings', requirePermission('integrations_manage'), (req: AuthenticatedRequest, res) => {
  const allowedKeys = ['require_email_verification', 'satu_endpoint_url', 'chat_retention_days'];
  const upsert = db.prepare("INSERT INTO system_settings (setting_key, setting_value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')");
  for (const k of allowedKeys) {
    if (req.body?.[k] !== undefined) {
      upsert.run(k, String(req.body[k]));
    }
  }
  const staff = getStaffActor(req.auth!.userId)!;
  writeAuditLog({
    actorId: staff.id,
    actorName: staff.full_name,
    actorRole: staff.role_key,
    action: 'SYSTEM_SETTINGS_UPDATED',
    entityType: 'system_settings',
    entityId: 'global',
    after: req.body,
    req,
  });
  res.json({ ok: true });
});
