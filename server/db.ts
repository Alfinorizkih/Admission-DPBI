import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const PRIVATE_VAULT_DIR = path.resolve(DATA_DIR, 'private_vault');
export const PUBLIC_MEDIA_DIR = path.resolve(DATA_DIR, 'public_media');
export const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');

for (const dir of [DATA_DIR, PRIVATE_VAULT_DIR, PUBLIC_MEDIA_DIR, BACKUPS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export const DB_PATH = path.resolve(DATA_DIR, 'dpbi.sqlite');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPasswordSync(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPasswordSync(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS programs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      batch_name TEXT NOT NULL,
      theme TEXT NOT NULL,
      description TEXT NOT NULL,
      objectives TEXT NOT NULL,
      target_participants TEXT NOT NULL,
      quota INTEGER NOT NULL DEFAULT 100,
      region_scope TEXT NOT NULL DEFAULT '38 Provinsi Indonesia',
      requirements_json TEXT NOT NULL DEFAULT '[]',
      benefits_json TEXT NOT NULL DEFAULT '[]',
      schedules_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'dibuka',
      registration_open_at TEXT NOT NULL,
      registration_close_at TEXT NOT NULL,
      announcement_date_at TEXT NOT NULL,
      cbt_weight REAL NOT NULL DEFAULT 50,
      video_weight REAL NOT NULL DEFAULT 50,
      announcement_published INTEGER NOT NULL DEFAULT 0,
      publish_scores_json TEXT NOT NULL DEFAULT '{"showAdminStatus":true,"showCbtScore":true,"showVideoScore":true,"showWeightedBreakdown":true,"showTotalScore":true,"showRank":true,"showPublicNote":true,"allowDownloadProof":true}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS form_fields (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      step_number INTEGER NOT NULL DEFAULT 1,
      field_key TEXT NOT NULL,
      label TEXT NOT NULL,
      field_type TEXT NOT NULL,
      placeholder TEXT DEFAULT '',
      help_text TEXT DEFAULT '',
      options_json TEXT DEFAULT '[]',
      is_required INTEGER NOT NULL DEFAULT 1,
      is_core_identity INTEGER NOT NULL DEFAULT 0,
      validation_regex TEXT DEFAULT '',
      condition_json TEXT DEFAULT NULL,
      sort_order INTEGER NOT NULL DEFAULT 1,
      UNIQUE(program_id, field_key)
    );

    CREATE TABLE IF NOT EXISTS document_requirements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      doc_key TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      instructions TEXT NOT NULL DEFAULT '',
      is_required INTEGER NOT NULL DEFAULT 1,
      allowed_formats_json TEXT NOT NULL DEFAULT '["pdf","jpg","jpeg","png"]',
      max_size_mb REAL NOT NULL DEFAULT 5,
      template_url TEXT DEFAULT NULL,
      allow_revision INTEGER NOT NULL DEFAULT 1,
      deadline_at TEXT DEFAULT NULL,
      sort_order INTEGER NOT NULL DEFAULT 1,
      UNIQUE(program_id, doc_key)
    );

    CREATE TABLE IF NOT EXISTS selection_stages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      stage_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      schedule_start TEXT DEFAULT NULL,
      schedule_end TEXT DEFAULT NULL,
      instructions TEXT NOT NULL DEFAULT '',
      scoring_mode TEXT NOT NULL DEFAULT 'numeric',
      weight_percent REAL NOT NULL DEFAULT 0,
      external_url TEXT DEFAULT NULL,
      external_access_notes TEXT DEFAULT NULL,
      video_rules_json TEXT DEFAULT NULL,
      UNIQUE(program_id, stage_key)
    );

    CREATE TABLE IF NOT EXISTS video_rubric_criteria (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      criterion_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      weight_percent REAL NOT NULL DEFAULT 20,
      max_score REAL NOT NULL DEFAULT 100,
      sort_order INTEGER NOT NULL DEFAULT 1,
      UNIQUE(program_id, criterion_key)
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      user_type TEXT NOT NULL DEFAULT 'participant',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS staff_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      role_key TEXT NOT NULL,
      program_scope_id INTEGER DEFAULT NULL REFERENCES programs(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      registration_number TEXT NOT NULL UNIQUE,
      verification_code TEXT NOT NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      whatsapp TEXT NOT NULL,
      birth_place TEXT NOT NULL DEFAULT '',
      birth_date TEXT NOT NULL DEFAULT '',
      gender TEXT NOT NULL DEFAULT '',
      province TEXT NOT NULL,
      city TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      school_or_institution TEXT NOT NULL DEFAULT '',
      education_level TEXT NOT NULL DEFAULT '',
      motivation TEXT NOT NULL DEFAULT '',
      guardian_consent_required INTEGER NOT NULL DEFAULT 0,
      guardian_name TEXT DEFAULT NULL,
      guardian_phone TEXT DEFAULT NULL,
      guardian_consent_accepted INTEGER NOT NULL DEFAULT 0,
      account_active INTEGER NOT NULL DEFAULT 0,
      is_locked INTEGER NOT NULL DEFAULT 0,
      admin_status TEXT NOT NULL DEFAULT 'draft',
      admin_note TEXT DEFAULT NULL,
      revision_deadline TEXT DEFAULT NULL,
      submitted_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(program_id, email),
      UNIQUE(program_id, whatsapp)
    );

    CREATE TABLE IF NOT EXISTS form_answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      answer_value TEXT NOT NULL DEFAULT '',
      UNIQUE(registration_id, field_key)
    );

    CREATE TABLE IF NOT EXISTS participant_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      requirement_id INTEGER NOT NULL REFERENCES document_requirements(id) ON DELETE CASCADE,
      storage_provider TEXT NOT NULL DEFAULT 'private_vault',
      storage_object_id TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'uploaded',
      revision_note TEXT DEFAULT NULL,
      verified_by INTEGER DEFAULT NULL,
      verified_at TEXT DEFAULT NULL,
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(registration_id, requirement_id)
    );

    CREATE TABLE IF NOT EXISTS cbt_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL UNIQUE REFERENCES registrations(id) ON DELETE CASCADE,
      participation_status TEXT NOT NULL DEFAULT 'belum_dijadwalkan',
      score REAL DEFAULT NULL,
      passed INTEGER DEFAULT NULL,
      official_note TEXT DEFAULT NULL,
      updated_by INTEGER DEFAULT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS video_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL UNIQUE REFERENCES registrations(id) ON DELETE CASCADE,
      portal_storage_provider TEXT DEFAULT NULL,
      portal_object_id TEXT DEFAULT NULL,
      portal_file_path TEXT DEFAULT NULL,
      portal_filename TEXT DEFAULT NULL,
      external_video_url TEXT DEFAULT NULL,
      instagram_post_url TEXT DEFAULT NULL,
      collab_account_claimed INTEGER NOT NULL DEFAULT 0,
      collab_proof_object_id TEXT DEFAULT NULL,
      collab_proof_path TEXT DEFAULT NULL,
      collab_proof_filename TEXT DEFAULT NULL,
      submission_status TEXT NOT NULL DEFAULT 'belum_mengirim',
      reviewer_note TEXT DEFAULT NULL,
      reviewed_by INTEGER DEFAULT NULL,
      reviewed_at TEXT DEFAULT NULL,
      submitted_at TEXT DEFAULT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS video_rubric_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      evaluator_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      criterion_id INTEGER NOT NULL REFERENCES video_rubric_criteria(id) ON DELETE CASCADE,
      score REAL NOT NULL,
      internal_note TEXT DEFAULT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(registration_id, evaluator_id, criterion_id)
    );

    CREATE TABLE IF NOT EXISTS final_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL UNIQUE REFERENCES registrations(id) ON DELETE CASCADE,
      cbt_score REAL DEFAULT NULL,
      video_score REAL DEFAULT NULL,
      weighted_cbt REAL DEFAULT NULL,
      weighted_video REAL DEFAULT NULL,
      total_score REAL DEFAULT NULL,
      rank_order INTEGER DEFAULT NULL,
      final_decision TEXT NOT NULL DEFAULT 'belum_ditetapkan',
      public_note TEXT DEFAULT NULL,
      internal_note TEXT DEFAULT NULL,
      certificate_code TEXT DEFAULT NULL,
      synced_personalia_at TEXT DEFAULT NULL,
      finalized_by INTEGER DEFAULT NULL,
      finalized_at TEXT DEFAULT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS whatsapp_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      batch_label TEXT NOT NULL DEFAULT 'Umum',
      invite_url TEXT NOT NULL,
      instructions TEXT NOT NULL DEFAULT 'Gunakan nama lengkap dan nomor registrasi saat memperkenalkan diri di grup.',
      eligible_status TEXT NOT NULL DEFAULT 'lolos_administrasi',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      program_id INTEGER DEFAULT NULL REFERENCES programs(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Resmi',
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      audience TEXT NOT NULL DEFAULT 'publik',
      attachment_url TEXT DEFAULT NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      published_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_by INTEGER DEFAULT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      registration_id INTEGER DEFAULT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      channel TEXT NOT NULL DEFAULT 'in_app',
      template_key TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'delivered_in_app',
      error_detail TEXT DEFAULT NULL,
      retry_count INTEGER NOT NULL DEFAULT 0,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notification_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_key TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      body_template TEXT NOT NULL,
      email_enabled INTEGER NOT NULL DEFAULT 1,
      in_app_enabled INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS cms_contents (
      section_key TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      body_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER DEFAULT NULL,
      actor_name TEXT NOT NULL DEFAULT 'System',
      actor_role TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      before_json TEXT DEFAULT NULL,
      after_json TEXT DEFAULT NULL,
      ip_address TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_identity (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      site_name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      logo_url TEXT NOT NULL,
      favicon_url TEXT NOT NULL,
      primary_gold TEXT NOT NULL DEFAULT '#D4A017',
      accent_brown TEXT NOT NULL DEFAULT '#6E4F2A',
      satu_portal_url TEXT NOT NULL DEFAULT 'https://satu.dutapelajarberbudaya.web.id/',
      footer_ecosystem_text TEXT NOT NULL,
      footer_satu_text TEXT NOT NULL,
      footer_powered_text TEXT NOT NULL DEFAULT 'Powered by SATU DPBI.',
      social_instagram TEXT NOT NULL DEFAULT '@dutapelajarberbudaya',
      social_youtube TEXT NOT NULL DEFAULT '',
      social_tiktok TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT 'sekretariat@dutapelajarberbudaya.web.id',
      contact_phone TEXT NOT NULL DEFAULT '+62 811-0000-2027',
      contact_address TEXT NOT NULL DEFAULT 'Sekretariat Nasional DPBI, Jakarta Pusat, Indonesia',
      seo_title TEXT NOT NULL,
      seo_description TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS media_library (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Kegiatan DPBI',
      file_url TEXT NOT NULL,
      storage_path TEXT NOT NULL DEFAULT '',
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      alt_text TEXT NOT NULL DEFAULT '',
      caption TEXT NOT NULL DEFAULT '',
      focal_position TEXT NOT NULL DEFAULT 'center center',
      sort_order INTEGER NOT NULL DEFAULT 1,
      is_featured INTEGER NOT NULL DEFAULT 0,
      uploaded_by INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gallery_albums (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      activity_date TEXT NOT NULL DEFAULT '',
      cover_media_id INTEGER DEFAULT NULL REFERENCES media_library(id) ON DELETE SET NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS gallery_photos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      album_id INTEGER NOT NULL REFERENCES gallery_albums(id) ON DELETE CASCADE,
      media_id INTEGER NOT NULL REFERENCES media_library(id) ON DELETE CASCADE,
      caption TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(album_id, media_id)
    );

    CREATE TABLE IF NOT EXISTS cms_articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Berita',
      summary TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      cover_media_id INTEGER DEFAULT NULL REFERENCES media_library(id) ON DELETE SET NULL,
      seo_title TEXT NOT NULL DEFAULT '',
      seo_description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published',
      publish_at TEXT DEFAULT NULL,
      author_id INTEGER DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS cms_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      edited_by TEXT NOT NULL DEFAULT 'Admin',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS aspirations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER DEFAULT NULL REFERENCES registrations(id) ON DELETE SET NULL,
      sender_name TEXT NOT NULL,
      sender_email TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Pertanyaan',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'baru',
      admin_reply TEXT DEFAULT NULL,
      replied_by INTEGER DEFAULT NULL,
      replied_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS satu_sync_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER DEFAULT NULL REFERENCES registrations(id) ON DELETE SET NULL,
      sync_type TEXT NOT NULL DEFAULT 'personalia',
      status TEXT NOT NULL DEFAULT 'failed',
      request_payload_json TEXT DEFAULT NULL,
      response_json TEXT DEFAULT NULL,
      error_message TEXT DEFAULT NULL,
      triggered_by TEXT NOT NULL DEFAULT 'System',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS backup_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      backup_type TEXT NOT NULL DEFAULT 'full_sqlite',
      filename TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT 'Admin',
      notes TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS registration_drafts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      draft_token TEXT NOT NULL UNIQUE,
      program_slug TEXT NOT NULL,
      step_number INTEGER NOT NULL DEFAULT 1,
      answers_json TEXT NOT NULL DEFAULT '{}',
      guardian_name TEXT DEFAULT '',
      guardian_phone TEXT DEFAULT '',
      guardian_consent_accepted INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS email_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      verified_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS document_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      requirement_id INTEGER NOT NULL REFERENCES document_requirements(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL DEFAULT 1,
      storage_provider TEXT NOT NULL DEFAULT 'private_vault',
      storage_object_id TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      verification_status TEXT NOT NULL DEFAULT 'uploaded',
      revision_note TEXT DEFAULT NULL,
      uploaded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      registration_id INTEGER DEFAULT NULL REFERENCES registrations(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'Lainnya',
      subject TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'menunggu_balasan',
      assigned_staff_id INTEGER DEFAULT NULL REFERENCES users(id) ON DELETE SET NULL,
      internal_note TEXT DEFAULT NULL,
      last_message_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS support_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
      sender_type TEXT NOT NULL,
      sender_user_id INTEGER NOT NULL,
      sender_name TEXT NOT NULL,
      message_text TEXT NOT NULL,
      attachment_path TEXT DEFAULT NULL,
      attachment_filename TEXT DEFAULT NULL,
      attachment_mime TEXT DEFAULT NULL,
      attachment_size_bytes INTEGER DEFAULT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      read_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL DEFAULT (datetime('now', '+7 days'))
    );

    CREATE TABLE IF NOT EXISTS change_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
      field_key TEXT NOT NULL,
      current_value TEXT NOT NULL DEFAULT '',
      requested_value TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'menunggu',
      admin_note TEXT DEFAULT NULL,
      reviewed_by INTEGER DEFAULT NULL,
      reviewed_at TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      setting_key TEXT PRIMARY KEY,
      setting_value TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS featured_programs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      tagline TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      objectives TEXT NOT NULL DEFAULT '',
      target_audience TEXT NOT NULL DEFAULT '',
      activity_format TEXT NOT NULL DEFAULT '',
      sample_activities_json TEXT NOT NULL DEFAULT '[]',
      contribution_info TEXT NOT NULL DEFAULT '',
      cover_media_id INTEGER DEFAULT NULL REFERENCES media_library(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS testimonials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_name TEXT NOT NULL,
      role_or_batch TEXT NOT NULL,
      province TEXT NOT NULL,
      quote TEXT NOT NULL,
      avatar_url TEXT DEFAULT NULL,
      is_published INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData();
  runNonDestructiveMigrations();
  purgeExpiredSupportMessages();
}

export function purgeExpiredSupportMessages() {
  try {
    const expired = db
      .prepare("SELECT id, attachment_path FROM support_messages WHERE expires_at <= datetime('now')")
      .all() as Array<{ id: number; attachment_path: string | null }>;
    if (expired.length > 0) {
      for (const row of expired) {
        if (row.attachment_path && fs.existsSync(row.attachment_path)) {
          fs.unlinkSync(row.attachment_path);
        }
      }
      db.prepare("DELETE FROM support_messages WHERE expires_at <= datetime('now')").run();
    }
    db.prepare(`
      DELETE FROM support_conversations
      WHERE id NOT IN (SELECT DISTINCT conversation_id FROM support_messages)
        AND created_at <= datetime('now', '-7 days')
    `).run();
  } catch {
    // Non-fatal cleanup
  }
}

function ensureColumn(table: string, column: string, colDef: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${colDef}`);
  }
}

function runNonDestructiveMigrations() {
  // Safe column additions on users
  ensureColumn('users', 'email_verified_at', 'TEXT DEFAULT NULL');
  ensureColumn('users', 'token_version', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('users', 'failed_login_attempts', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('users', 'locked_until', 'TEXT DEFAULT NULL');
  ensureColumn('users', 'notification_prefs_json', "TEXT NOT NULL DEFAULT '{\"email\":true,\"inApp\":true,\"announcements\":true}'");

  // Ensure existing seeded users remain verified
  db.prepare("UPDATE users SET email_verified_at = COALESCE(email_verified_at, created_at) WHERE email LIKE '%@dpbi.test'").run();

  // Safe column additions on registrations
  ensureColumn('registrations', 'district', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'school_grade', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'school_major', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'education_year', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'org_experience', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'achievements', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'talents', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'contribution_plan', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'data_consent_accepted', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('registrations', 'draft_step', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn('registrations', 'nisn', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'featured_programs_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('registrations', 'dpbi_knowledge', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('registrations', 'org_details_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('registrations', 'achievement_details_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('registrations', 'availability_status', "TEXT NOT NULL DEFAULT 'Siap dan Sanggup'");
  ensureColumn('registrations', 'docs_submitted_at', 'TEXT DEFAULT NULL');
  ensureColumn('registrations', 'consent_privacy_terms', 'INTEGER NOT NULL DEFAULT 0');

  ensureColumn('satu_sync_logs', 'idempotency_key', 'TEXT DEFAULT NULL');

  // Seed default system settings
  const insSetting = db.prepare('INSERT OR IGNORE INTO system_settings (setting_key, setting_value) VALUES (?, ?)');
  insSetting.run('require_email_verification', '1');
  insSetting.run('satu_endpoint_url', process.env.SATU_API_BASE_URL || 'https://satu.dutapelajarberbudaya.web.id/api/v1');
  insSetting.run('chat_retention_days', '7');

  // Seed Site Identity if missing
  const hasIdentity = db.prepare('SELECT id FROM site_identity WHERE id = 1').get();
  if (!hasIdentity) {
    db.prepare(`
      INSERT INTO site_identity (
        id, site_name, short_name, tagline, logo_url, favicon_url,
        primary_gold, accent_brown, satu_portal_url,
        footer_ecosystem_text, footer_satu_text, footer_powered_text,
        social_instagram, social_youtube, social_tiktok,
        contact_email, contact_phone, contact_address, seo_title, seo_description
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'Duta Pelajar Berbudaya Indonesia',
      'DPBI',
      'Berbudaya, Bergerak, Berdampak untuk Negeri.',
      '/assets/dpbi/dpbi-logo.png',
      '/favicon.png',
      '#D4A017',
      '#6E4F2A',
      'https://satu.dutapelajarberbudaya.web.id/',
      'Portal Pendaftaran ini merupakan bagian dari ekosistem digital Duta Pelajar Berbudaya Indonesia.',
      'Terhubung dengan SATU DPBI — Sistem Administrasi Terpadu Duta Pelajar Berbudaya Indonesia.',
      'Powered by SATU DPBI.',
      '@dutapelajarberbudaya',
      '@dutapelajarberbudaya',
      '@dutapelajarberbudaya',
      'sekretariat@dutapelajarberbudaya.web.id',
      '+62 811-0000-2027',
      'Sekretariat Nasional DPBI, Jakarta Pusat, Indonesia',
      'Portal Pendaftaran & Seleksi Duta Pelajar Berbudaya Indonesia (DPBI)',
      'Portal resmi pendaftaran, seleksi berjenjang, dan verifikasi kelulusan Duta Pelajar Berbudaya Indonesia (DPBI) yang terhubung dengan ekosistem SATU DPBI.'
    );
  }

  // Seed Media Library with genuine official DPBI assets if empty
  const mediaCount = (db.prepare('SELECT COUNT(*) as cnt FROM media_library').get() as { cnt: number }).cnt;
  if (mediaCount === 0) {
    const insMedia = db.prepare(`
      INSERT INTO media_library (title, category, file_url, storage_path, filename, mime_type, file_size_bytes, alt_text, caption, focal_position, sort_order, is_featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const m1 = Number(insMedia.run(
      'Delegasi Duta Pelajar Berbudaya Indonesia Nasional',
      'Hero',
      '/src/assets/images/hero_dpbi_ambassadors_1798627660100.jpg',
      '',
      'hero_dpbi_ambassadors.jpg',
      'image/jpeg',
      245000,
      'Para pelajar Duta Pelajar Berbudaya Indonesia mengenakan busana batik dan kebanggaan nasional',
      'Generasi pelajar penjaga warisan budaya Nusantara dari 38 provinsi Indonesia.',
      'center center',
      1,
      1
    ).lastInsertRowid);
    const m2 = Number(insMedia.run(
      'Pelestarian Seni & Batik Nusantara',
      'Kegiatan DPBI',
      '/src/assets/images/stage_cultural_heritage_1798627661076.jpg',
      '',
      'stage_cultural_heritage.jpg',
      'image/jpeg',
      210000,
      'Pelajar mendokumentasikan batik dan kerajinan budaya Nusantara',
      'Aksi budaya pelajar dalam merawat seni tradisional, wastra, dan bahasa daerah.',
      'center center',
      2,
      1
    ).lastInsertRowid);
    const m3 = Number(insMedia.run(
      'Forum Kepemimpinan & Diplomasi Pelajar',
      'Galeri',
      '/src/assets/images/stage_youth_forum_1798627661250.jpg',
      '',
      'stage_youth_forum.jpg',
      'image/jpeg',
      198000,
      'Diskusi delegasi pelajar lintas provinsi pada Forum Kepemimpinan DPBI',
      'Musyawarah gagasan pelajar lintas 38 provinsi untuk penguatan karakter kebangsaan.',
      'center center',
      3,
      1
    ).lastInsertRowid);
    insMedia.run(
      'Logo Resmi Duta Pelajar Berbudaya Indonesia',
      'Dokumentasi',
      '/assets/dpbi/dpbi-logo.png',
      '',
      'dpbi-logo.png',
      'image/png',
      69000,
      'Logo resmi Duta Pelajar Berbudaya Indonesia (DPBI)',
      'Identitas visual resmi DPBI — Berbudaya, Bergerak, Berdampak untuk Negeri.',
      'center center',
      4,
      0
    );

    // Seed Gallery Albums
    const insAlbum = db.prepare(`
      INSERT INTO gallery_albums (title, description, activity_date, cover_media_id, is_published, sort_order)
      VALUES (?, ?, ?, ?, 1, ?)
    `);
    const a1 = Number(insAlbum.run(
      'Pengukuhan & Pembekalan Nasional DPBI',
      'Momen pengukuhan delegasi pelajar terbaik dari berbagai provinsi dalam rangkaian pembekalan kepemimpinan budaya.',
      '2026-10-28',
      m1,
      1
    ).lastInsertRowid);
    const a2 = Number(insAlbum.run(
      'Ekspedisi Wastra & Aksi Budaya Daerah',
      'Kegiatan lapangan pelajar dalam mendokumentasikan batik, tenun, dan kearifan lokal di lingkungan sekolah dan masyarakat.',
      '2026-11-15',
      m2,
      2
    ).lastInsertRowid);
    const a3 = Number(insAlbum.run(
      'Forum Gagasan Pelajar Berbudaya 38 Provinsi',
      'Sesi diskusi panel dan penyusunan proyek kolaborasi pelajar lintas provinsi bersama pembina nasional.',
      '2026-12-05',
      m3,
      3
    ).lastInsertRowid);

    const insPhoto = db.prepare('INSERT INTO gallery_photos (album_id, media_id, caption, sort_order) VALUES (?, ?, ?, ?)');
    insPhoto.run(a1, m1, 'Delegasi utama pada pembukaan Forum Nasional DPBI.', 1);
    insPhoto.run(a1, m3, 'Sesi orientasi dan pembacaan ikrar pelajar berbudaya.', 2);
    insPhoto.run(a2, m2, 'Praktik dokumentasi wastra dan literasi seni daerah.', 1);
    insPhoto.run(a2, m1, 'Kolaborasi lintas daerah dalam Festival Budaya Pelajar.', 2);
    insPhoto.run(a3, m3, 'Pemaparan rencana aksi pelestarian budaya di era digital.', 1);
    insPhoto.run(a3, m2, 'Lokakarya konten edukatif budaya untuk generasi muda.', 2);
  }

  // Seed CMS additional content keys non-destructively
  const upsertDefaultCms = db.prepare('INSERT OR IGNORE INTO cms_contents (section_key, title, subtitle, body_json) VALUES (?, ?, ?, ?)');
  upsertDefaultCms.run(
    'hero_media',
    'Visual Hero & CTA Portal',
    'Pengaturan foto utama hero dan tautan tombol ajakan',
    JSON.stringify({
      heroImageUrl: '/src/assets/images/hero_dpbi_ambassadors_1798627660100.jpg',
      heroImageAlt: 'Delegasi Duta Pelajar Berbudaya Indonesia',
      heroFocal: 'center center',
      cultureImageUrl: '/src/assets/images/stage_cultural_heritage_1798627661076.jpg',
      forumImageUrl: '/src/assets/images/stage_youth_forum_1798627661250.jpg',
    })
  );
  upsertDefaultCms.run(
    'partners',
    'Ekosistem & Mitra Pendukung',
    'Lembaga, komunitas pendidikan, dan mitra ekosistem SATU DPBI',
    JSON.stringify([
      { name: 'SATU DPBI', role: 'Sistem Administrasi Terpadu DPBI', url: 'https://satu.dutapelajarberbudaya.web.id/' },
      { name: 'Forum Pelajar Nusantara', role: 'Jejaring Pelajar 38 Provinsi', url: 'https://www.dutapelajarberbudaya.web.id/' },
      { name: 'Sanggar Literasi Budaya', role: 'Mitra Edukasi & Pelestarian', url: 'https://www.dutapelajarberbudaya.web.id/' },
    ])
  );
  upsertDefaultCms.run(
    'privacy_policy',
    'Kebijakan Privasi Portal Pendaftaran DPBI',
    'Perlindungan data pribadi peserta sesuai prinsip kehati-hatian dan persetujuan terinformasi.',
    JSON.stringify({
      effectiveDate: '1 Desember 2026',
      sections: [
        'Data pribadi peserta (nama, kontak, alamat, dokumen identitas pelajar, dan persetujuan wali bagi peserta <18 tahun) hanya digunakan untuk verifikasi administrasi, pelaksanaan seleksi DPBI, dan integrasi data delegasi terpilih ke SATU DPBI.',
        'Berkas dokumen yang diunggah peserta disimpan dalam penyimpanan privat terotorisasi dan tidak dapat diakses oleh publik.',
        'Pengumuman hasil seleksi hanya dapat diakses secara privat menggunakan kombinasi Nomor Registrasi dan Kode Verifikasi resmi.',
      ],
    })
  );
  upsertDefaultCms.run(
    'terms_conditions',
    'Syarat dan Ketentuan Pendaftaran DPBI',
    'Ketentuan kepesertaan, keaslian dokumen, dan etika publikasi seleksi.',
    JSON.stringify({
      effectiveDate: '1 Desember 2026',
      sections: [
        'Calon peserta wajib memberikan data dan dokumen asli yang dapat dipertanggungjawabkan.',
        'Satu peserta hanya diperkenankan mendaftar satu kali pada setiap batch program yang sama.',
        'Peserta di bawah usia 18 tahun wajib melampirkan izin orang tua/wali sebelum pengajuan dikunci.',
        'Panitia berhak melakukan peninjauan ulang apabila ditemukan ketidaksesuaian dokumen atau pelanggaran etika selama masa seleksi.',
      ],
    })
  );

  // Seed CMS Articles if empty
  const artCount = (db.prepare('SELECT COUNT(*) as cnt FROM cms_articles').get() as { cnt: number }).cnt;
  if (artCount === 0) {
    const mRows = db.prepare('SELECT id FROM media_library ORDER BY id ASC').all() as Array<{ id: number }>;
    const insArt = db.prepare(`
      INSERT INTO cms_articles (slug, title, category, summary, content, cover_media_id, seo_title, seo_description, status, publish_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', datetime('now'))
    `);
    insArt.run(
      'panduan-lengkap-seleksi-tiga-tahap-dpbi-2027',
      'Panduan Lengkap Seleksi Tiga Tahap Duta Pelajar Berbudaya Indonesia 2027',
      'Panduan Seleksi',
      'Pelajari alur seleksi Administrasi, CBT Eksternal, dan Video Profil agar persiapan pendaftaran Anda optimal.',
      'Pemilihan Duta Pelajar Berbudaya Indonesia (DPBI) dilaksanakan melalui tiga tahapan berjenjang yang transparan: Seleksi Administrasi untuk memverifikasi kelengkapan identitas dan izin wali, Seleksi CBT Eksternal untuk mengukur wawasan kebangsaan serta budaya Nusantara, dan Seleksi Video Profil dengan publikasi kolaboratif bersama @dutapelajarberbudaya.',
      mRows[0]?.id ?? null,
      'Panduan Seleksi Tiga Tahap DPBI 2027',
      'Ketentuan lengkap Administrasi, CBT, dan Video Profil DPBI 2027.'
    );
    insArt.run(
      'peran-pelajar-dalam-pelestarian-budaya-era-digital',
      'Peran Pelajar dalam Pelestarian Budaya Nusantara di Era Digital',
      'Wawasan Budaya',
      'Bagaimana delegasi pelajar mengemas nilai luhur tradisi daerah menjadi karya digital yang menginspirasi.',
      'Pelajar masa kini memiliki posisi strategis sebagai jembatan antara warisan tradisi daerah dan ekosistem digital modern. Melalui DPBI, peserta didorong untuk merancang aksi nyata yang membumi di sekolah sekaligus mudah diakses generasi muda lintas provinsi.',
      mRows[1]?.id ?? null,
      'Pelajar & Pelestarian Budaya Nusantara Era Digital',
      'Inspirasi peran pelajar dalam diplomasi budaya Indonesia.'
    );
  }

  // Ensure active program has structured form fields for District, Class/Major/Year, Org, Achievements, Talents, Contribution Plan, Data Consent
  const activeProg = db.prepare('SELECT id FROM programs ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
  if (activeProg) {
    const pid = activeProg.id;
    const hasDistrict = db.prepare("SELECT id FROM form_fields WHERE program_id = ? AND field_key = 'district'").get(pid);
    if (!hasDistrict) {
      // Organize existing step numbers neatly into 5 structured steps:
      // Step 1: Identitas | Step 2: Domisili (province, city, district, address) | Step 3: Pendidikan | Step 4: Tambahan & Gagasan | Step 5: Persetujuan
      db.prepare("UPDATE form_fields SET step_number = 2 WHERE program_id = ? AND field_key IN ('province','city','address')").run(pid);
      db.prepare("UPDATE form_fields SET step_number = 3 WHERE program_id = ? AND field_key IN ('schoolOrInstitution','educationLevel')").run(pid);
      db.prepare("UPDATE form_fields SET step_number = 4 WHERE program_id = ? AND field_key IN ('hasCulturalExperience','culturalExperienceDetail','motivation')").run(pid);
      db.prepare("UPDATE form_fields SET step_number = 5 WHERE program_id = ? AND field_key = 'integrityAgreement'").run(pid);

      const insF = db.prepare(`
        INSERT OR IGNORE INTO form_fields (
          program_id, step_number, field_key, label, field_type, placeholder, help_text,
          options_json, is_required, is_core_identity, condition_json, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insF.run(pid, 2, 'district', 'Kecamatan', 'text', 'Contoh: Coblong', 'Isi kecamatan sesuai domisili saat ini.', '[]', 1, 0, null, 9);
      insF.run(pid, 3, 'schoolGrade', 'Kelas / Semester Saat Ini', 'text', 'Contoh: Kelas XI atau Semester 2', '', '[]', 1, 0, null, 12);
      insF.run(pid, 3, 'schoolMajor', 'Jurusan / Program Studi', 'text', 'Contoh: IPA / IPS / Teknik Informatika (opsional untuk SMP)', '', '[]', 0, 0, null, 13);
      insF.run(pid, 3, 'educationYear', 'Tahun Masuk / Tahun Pendidikan', 'text', 'Contoh: 2025', '', '[]', 1, 0, null, 14);
      insF.run(pid, 4, 'orgExperience', 'Pengalaman Organisasi (OSIS / Pramuka / Komunitas)', 'textarea', 'Tuliskan organisasi dan jabatan yang pernah/sedang diikuti (opsional)', '', '[]', 0, 0, null, 15);
      insF.run(pid, 4, 'achievements', 'Prestasi & Penghargaan (Akademik / Non-Akademik / Budaya)', 'textarea', 'Cantumkan prestasi tingkat sekolah, daerah, maupun nasional jika ada', '', '[]', 0, 0, null, 16);
      insF.run(pid, 4, 'talents', 'Minat, Bakat & Keahlian Budaya', 'text', 'Contoh: Tari tradisional, public speaking, penulisan esai, fotografi budaya', '', '[]', 0, 0, null, 17);
      insF.run(pid, 4, 'contributionPlan', 'Rencana Kontribusi Jika Terpilih sebagai Duta DPBI', 'textarea', 'Jelaskan program/kegiatan konkret yang ingin Anda jalankan di sekolah/daerah.', '', '[]', 1, 0, null, 19);
      insF.run(pid, 5, 'dataProcessingConsent', 'Saya menyetujui pemrosesan data pribadi saya untuk keperluan seleksi dan administrasi ekosistem SATU DPBI sesuai Kebijakan Privasi.', 'consent', '', '', '[]', 1, 0, null, 22);
    }

    // Seed ADMISSION DPBI 6 document checklist items non-destructively
    const insDoc = db.prepare(`
      INSERT OR IGNORE INTO document_requirements (
        program_id, doc_key, name, description, instructions, is_required, allowed_formats_json, max_size_mb, allow_revision, deadline_at, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, '2027-02-28T23:59:59+07:00', ?)
    `);
    insDoc.run(pid, 'bukti_ig_story', 'Bukti Membagikan Poster (Instagram Story)', 'Tangkapan layar bukti membagikan poster resmi ADMISSION DPBI melalui Instagram Story.', 'Pastikan nama akun Instagram terlihat jelas dan poster tidak terpotong.', 1, JSON.stringify(['jpg', 'jpeg', 'png', 'pdf']), 5, 6);
    insDoc.run(pid, 'bukti_ig_feed', 'Bukti Membagikan Poster (Instagram Feed)', 'Tangkapan layar bukti membagikan poster resmi ADMISSION DPBI pada Instagram Feed pribadi.', 'Pastikan akun Instagram tidak dikunci (private) selama proses verifikasi.', 1, JSON.stringify(['jpg', 'jpeg', 'png', 'pdf']), 5, 7);
    insDoc.run(pid, 'bukti_follow_medsos', 'Bukti Mengikuti Media Sosial Resmi DPBI', 'Tangkapan layar bukti mengikuti akun media sosial resmi @dutapelajarberbudaya.', 'Lampirkan tangkapan layar status Mengikuti (Following) pada akun resmi DPBI.', 1, JSON.stringify(['jpg', 'jpeg', 'png', 'pdf']), 5, 8);
  }

  // Seed Featured Cultural Programs (Behind The Culture, Sedapnya Warisanku, Budaya Masuk Sekolah)
  const fpCount = (db.prepare('SELECT COUNT(*) as cnt FROM featured_programs').get() as { cnt: number }).cnt;
  if (fpCount === 0) {
    const mRows = db.prepare('SELECT id FROM media_library ORDER BY id ASC').all() as Array<{ id: number }>;
    const insFp = db.prepare(`
      INSERT INTO featured_programs (
        slug, title, tagline, description, objectives, target_audience, activity_format,
        sample_activities_json, contribution_info, cover_media_id, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insFp.run(
      'behind-the-culture',
      'Behind The Culture',
      'Eksplorasi Cerita & Nilai Luhur di Balik Tradisi Nusantara',
      'Program dokumentasi kreatif yang mengajak pelajar menggali sejarah, filosofi, dan kisah para penjaga tradisi lokal di daerah masing-masing.',
      'Menumbuhkan kepekaan riset budaya dan kemampuan bercerita digital pelajar terhadap warisan takbenda Nusantara.',
      'Pelajar SMP/SMA/SMK/MA & Mahasiswa tahun awal yang tertarik pada jurnalisme budaya, fotografi, dan konten dokumenter.',
      'Riset lapangan mini, wawancara tokoh adat/seniman lokal, dan publikasi konten dokumenter edukatif.',
      JSON.stringify(['Dokumenter pendek pengrajin batik/tenun daerah', 'Arsip cerita rakyat lokal dalam format visual', 'Kampanye literasi bahasa daerah di media sosial']),
      'Peserta menyusun minimal 1 karya dokumentasi budaya daerah selama masa aksi 3 bulan.',
      mRows[0]?.id ?? null,
      1
    );
    insFp.run(
      'sedapnya-warisanku',
      'Sedapnya Warisanku',
      'Diplomasi Kuliner & Pangan Lokal Kebanggaan Daerah',
      'Gerakan pelestarian gastronomi dan pangan tradisional Nusantara sebagai identitas budaya yang hidup dan berkelanjutan.',
      'Memperkenalkan kembali kekayaan kuliner tradisional, resep keluarga, serta nilai filosofis sajian khas daerah kepada generasi muda.',
      'Pelajar yang memiliki minat pada pelestarian kuliner daerah, edukasi pangan lokal, dan ekonomi kreatif.',
      'Konten edukasi asal-usul kuliner daerah, festival pangan sekolah, dan kampanye bangga jajanan tradisional.',
      JSON.stringify(['Video narasi sejarah kuliner khas kabupaten/kota', 'Direktori resep jajanan tradisional pelajar', 'Aksi kuliner ramah lingkungan bersama komunitas']),
      'Peserta mempromosikan minimal 2 kekayaan kuliner tradisional dari provinsi/kabupaten asalnya.',
      mRows[1]?.id ?? null,
      2
    );
    insFp.run(
      'budaya-masuk-sekolah',
      'Budaya Masuk Sekolah',
      'Gerakan Edukasi Karakter & Aksi Budaya di Lingkungan Sekolah',
      'Inisiatif turun langsung ke sekolah untuk menghidupkan kegiatan literasi budaya, permainan tradisional, wastra, dan etika berbudaya antarpelajar.',
      'Membangun ruang belajar yang akrab dengan budaya lokal agar pelajar bangga mengenakan dan merawat tradisi di keseharian.',
      'Pelajar penggerak OSIS, ekstrakurikuler seni/budaya, dan duta literasi sekolah.',
      'Lokakarya interaktif, pekan budaya pelajar, dan sosialisasi nilai kebhinekaan di sekolah.',
      JSON.stringify(['Pekan Permainan Tradisional di sekolah', 'Lokakarya membatik atau aksara daerah', 'Pojok Literasi Budaya Nusantara di perpustakaan sekolah']),
      'Peserta merancang dan melaksanakan minimal 1 kegiatan edukasi budaya bersama siswa di sekolah.',
      mRows[2]?.id ?? null,
      3
    );
  }

  // Seed Testimonials
  const testCount = (db.prepare('SELECT COUNT(*) as cnt FROM testimonials').get() as { cnt: number }).cnt;
  if (testCount === 0) {
    const insT = db.prepare('INSERT INTO testimonials (person_name, role_or_batch, province, quote, is_published, sort_order) VALUES (?, ?, ?, ?, 1, ?)');
    insT.run('Nadia Kusuma Wardani', 'Delegasi DPBI Batch IV', 'DI Yogyakarta', 'Melalui ADMISSION DPBI, proses pendaftaran terasa sangat jelas dan terpandu. Pembekalan nasionalnya mempertemukan saya dengan sahabat pelajar dari Sabang sampai Merauke.', 1);
    insT.run('M. Fajar Pratama', 'Delegasi DPBI Batch IV', 'Sumatera Barat', 'Program Budaya Masuk Sekolah memberi ruang nyata bagi pelajar daerah untuk mengangkat tradisi Minangkabau menjadi kegiatan seru di sekolah.', 2);
    insT.run('Ni Luh Putu Ayu', 'Finalis Nasional DPBI', 'Bali', 'Sistem pelengkapan berkas yang terpisah membuat saya bisa mengisi formulir dengan tenang tanpa takut data hilang saat menyiapkan dokumen.', 3);
  }

  // Seed extra CMS pages (Tentang DPBI detailed, Parent Consent Policy, Contact Info)
  const insExtraCms = db.prepare('INSERT OR IGNORE INTO cms_contents (section_key, title, subtitle, body_json) VALUES (?, ?, ?, ?)');
  insExtraCms.run(
    'tentang_dpbi',
    'Tentang ADMISSION DPBI & Ekosistem SATU DPBI',
    'Mengenal misi pelestarian budaya, kepemimpinan pelajar, dan kolaborasi nasional.',
    JSON.stringify({
      background: 'Duta Pelajar Berbudaya Indonesia (DPBI) hadir sebagai wadah resmi bagi pelajar Indonesia untuk menjadi penjaga warisan budaya Nusantara yang adaptif di era digital.',
      vision: 'Mewujudkan generasi pelajar Indonesia yang berkarakter, bangga akan identitas budaya daerah, serta berdaya saing melalui kepemimpinan kolaboratif.',
      missions: [
        'Menyelenggarakan penjaringan dan pembinaan pelajar berbudaya dari 38 provinsi secara terbuka dan akuntabel.',
        'Menghadirkan program aksi budaya berdampak melalui Behind The Culture, Sedapnya Warisanku, dan Budaya Masuk Sekolah.',
        'Mengintegrasikan rekam jejak dan pendataan delegasi secara terpadu melalui ekosistem SATU DPBI.',
      ],
      values: ['Berbudaya', 'Bergerak', 'Berdampak', 'Berintegritas', 'Inklusif'],
      organizer: 'Dewan Pengurus Nasional Duta Pelajar Berbudaya Indonesia — Terhubung dengan SATU DPBI.',
    })
  );
  insExtraCms.run(
    'parent_consent_policy',
    'Kebijakan Persetujuan Orang Tua / Wali & Perlindungan Peserta Di Bawah Umur',
    'Transparansi pengumpulan, penggunaan, penyimpanan, dan hak koreksi data peserta berusia di bawah 18 tahun.',
    JSON.stringify({
      purpose: 'Data pribadi peserta berusia di bawah 18 tahun dikumpulkan semata-mata untuk keperluan verifikasi status pelajar, pelaksanaan seleksi DPBI, komunikasi resmi panitia, dan administrasi kepesertaan.',
      accessRights: 'Hanya panitia verifikator dan administrator berwenang pada sistem ADMISSION DPBI yang dapat mengakses berkas pribadi peserta melalui ruang penyimpanan privat terotorisasi.',
      retentionPeriod: 'Dokumen persyaratan seleksi disimpan selama siklus batch aktif dan arsip administrasi resmi sesuai kebijakan DPBI; pesan live chat bantuan dihapus otomatis setiap 7 hari.',
      correctionMechanism: 'Peserta atau orang tua/wali dapat mengajukan permohonan koreksi data melalui menu Formulir Saya / Permohonan Koreksi Data di Portal Peserta atau menghubungi Pusat Bantuan.',
    })
  );
}

function seedInitialData() {
  const existingProgram = db.prepare('SELECT id FROM programs LIMIT 1').get();
  if (existingProgram) return;

  const insertProgram = db.prepare(`
    INSERT INTO programs (
      slug, name, batch_name, theme, description, objectives, target_participants,
      quota, region_scope, requirements_json, benefits_json, schedules_json,
      status, registration_open_at, registration_close_at, announcement_date_at,
      cbt_weight, video_weight, announcement_published
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const progRes = insertProgram.run(
    'dpbi-2027-nasional',
    'Pemilihan Duta Pelajar Berbudaya Indonesia 2027',
    'Batch Nasional V · 2027',
    'Pelajar Berkarakter, Merawat Warisan Budaya Nusantara di Era Digital',
    'Program penjaringan nasional putra-putri pelajar terbaik dari 38 provinsi Indonesia untuk menjadi representasi kepemimpinan pelajar yang berakar pada nilai luhur budaya Nusantara, literasi kebangsaan, dan diplomasi kreatif.',
    'Membentuk kader pelajar berintegritas sebagai duta pelestarian budaya daerah, penggerak literasi sejarah, serta jejaring kolaborasi antarpelajar tingkat nasional.',
    'Pelajar aktif SMP/SMA/SMK/MA sederajat & Mahasiswa tahun awal berusia 14–22 tahun dari 38 provinsi di Indonesia.',
    114,
    '38 Provinsi Indonesia',
    JSON.stringify([
      'Warga Negara Indonesia (WNI) berstatus pelajar aktif atau mahasiswa tingkat awal (usia 14–22 tahun).',
      'Memiliki komitmen tinggi terhadap pelestarian budaya lokal dan pengembangan karakter pelajar.',
      'Melampirkan dokumen identitas pelajar, foto diri resmi, dan surat pernyataan integritas.',
      'Bagi peserta berusia di bawah 18 tahun wajib melampirkan persetujuan orang tua/wali.',
      'Bersedia mengikuti seluruh 3 tahapan seleksi resmi: Administrasi, CBT Eksternal, dan Video Profil.',
    ]),
    JSON.stringify([
      'Pengukuhan resmi sebagai Duta Pelajar Berbudaya Indonesia Angkatan 2027.',
      'Pembinaan kepemimpinan, public speaking, dan diplomasi budaya tingkat nasional.',
      'Sertifikat penghargaan nasional, selempang kehormatan, dan surat tugas kelembagaan.',
      'Pendampingan proyek Aksi Budaya Pelajar di provinsi masing-masing.',
      'Jejaring kolaborasi delegasi pelajar dari 38 provinsi bersama ekosistem DPBI.',
    ]),
    JSON.stringify([
      { label: 'Pendaftaran & Unggah Berkas', dateRange: '1 Jan – 28 Feb 2027', status: 'Berlangsung' },
      { label: 'Verifikasi Administrasi', dateRange: '1 – 10 Mar 2027', status: 'Terjadwal' },
      { label: 'Seleksi CBT Eksternal', dateRange: '15 – 17 Mar 2027', status: 'Terjadwal' },
      { label: 'Seleksi Video Profil & IG Collab', dateRange: '20 – 31 Mar 2027', status: 'Terjadwal' },
      { label: 'Pengumuman Kelulusan Final', dateRange: '10 Apr 2027', status: 'Terjadwal' },
    ]),
    'dibuka',
    '2026-12-01T00:00:00+07:00',
    '2027-02-28T23:59:59+07:00',
    '2027-04-10T16:00:00+07:00',
    50,
    50,
    1
  );

  const programId = Number(progRes.lastInsertRowid);

  // Form fields (dynamic, step 1-3)
  const insertField = db.prepare(`
    INSERT INTO form_fields (
      program_id, step_number, field_key, label, field_type, placeholder, help_text,
      options_json, is_required, is_core_identity, condition_json, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const fields: Array<[number, string, string, string, string, string, string[], number, number, string | null, number]> = [
    [1, 'fullName', 'Nama Lengkap Sesuai Identitas', 'text', 'Contoh: Nadia Kusuma Wardani', 'Gunakan nama lengkap resmi untuk keperluan sertifikat.', [], 1, 1, null, 1],
    [1, 'email', 'Email Aktif', 'email', 'nama@email.com', 'Digunakan untuk login portal peserta dan pemberitahuan resmi.', [], 1, 1, null, 2],
    [1, 'whatsapp', 'Nomor WhatsApp Aktif', 'phone', '081234567890', 'Pastikan nomor terhubung ke WhatsApp untuk undangan grup resmi.', [], 1, 1, null, 3],
    [1, 'birthPlace', 'Tempat Lahir', 'text', 'Contoh: Yogyakarta', '', [], 1, 1, null, 4],
    [1, 'birthDate', 'Tanggal Lahir', 'date', '', 'Peserta di bawah 18 tahun akan otomatis diminta data persetujuan wali.', [], 1, 1, null, 5],
    [1, 'gender', 'Jenis Kelamin', 'select', '', '', ['Laki-laki', 'Perempuan'], 1, 1, null, 6],
    [2, 'province', 'Provinsi Perwakilan', 'select', '', 'Pilih provinsi domisili atau provinsi asal sekolah/institusi.', [
      'Aceh','Sumatera Utara','Sumatera Barat','Riau','Kepulauan Riau','Jambi','Sumatera Selatan','Bangka Belitung','Bengkulu','Lampung',
      'DKI Jakarta','Jawa Barat','Banten','Jawa Tengah','DI Yogyakarta','Jawa Timur',
      'Bali','Nusa Tenggara Barat','Nusa Tenggara Timur',
      'Kalimantan Barat','Kalimantan Tengah','Kalimantan Selatan','Kalimantan Timur','Kalimantan Utara',
      'Sulawesi Utara','Gorontalo','Sulawesi Tengah','Sulawesi Barat','Sulawesi Selatan','Sulawesi Tenggara',
      'Maluku','Maluku Utara','Papua','Papua Barat','Papua Selatan','Papua Tengah','Papua Pegunungan','Papua Barat Daya'
    ], 1, 1, null, 7],
    [2, 'city', 'Kabupaten / Kota', 'text', 'Contoh: Kota Bandung', '', [], 1, 1, null, 8],
    [2, 'address', 'Alamat Domisili Lengkap', 'textarea', 'Jalan, RT/RW, Kelurahan, Kecamatan', 'Data alamat dijaga privat hanya untuk verifikasi panitia.', [], 1, 1, null, 9],
    [2, 'schoolOrInstitution', 'Nama Sekolah / Perguruan Tinggi', 'text', 'Contoh: SMA Negeri 3 Bandung', '', [], 1, 1, null, 10],
    [2, 'educationLevel', 'Jenjang Pendidikan Saat Ini', 'select', '', '', ['SMP / MTs Sederajat', 'SMA / SMK / MA Sederajat', 'Perguruan Tinggi (D3/D4/S1)'], 1, 1, null, 11],
    [3, 'hasCulturalExperience', 'Apakah Anda pernah aktif dalam kegiatan/komunitas budaya?', 'radio', '', '', ['Ya', 'Tidak'], 1, 0, null, 12],
    [3, 'culturalExperienceDetail', 'Uraikan Pengalaman Kegiatan Budaya Anda', 'textarea', 'Ceritakan peran dan dampak kegiatan yang pernah diikuti', '', [], 1, 0, JSON.stringify({ fieldKey: 'hasCulturalExperience', operator: 'equals', value: 'Ya' }), 13],
    [3, 'motivation', 'Motivasi & Gagasan Pelestarian Budaya', 'textarea', 'Tuliskan motivasi dan rencana aksi nyata Anda sebagai Duta Pelajar Berbudaya Indonesia (minimal 100 karakter).', '', [], 1, 1, null, 14],
    [3, 'integrityAgreement', 'Saya menyatakan seluruh data yang diisi adalah benar dan siap mematuhi aturan seleksi DPBI.', 'consent', '', '', [], 1, 0, null, 15],
  ];

  for (const f of fields) {
    insertField.run(programId, f[0], f[1], f[2], f[3], f[4], f[5], JSON.stringify(f[6]), f[7], f[8], f[9], f[10]);
  }

  // Dynamic document requirements
  const insertDocReq = db.prepare(`
    INSERT INTO document_requirements (
      program_id, doc_key, name, description, instructions, is_required,
      allowed_formats_json, max_size_mb, template_url, allow_revision, deadline_at, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const docReqs: Array<[string, string, string, string, number, string[], number, string | null, number, string, number]> = [
    ['foto_diri', 'Pas Foto Resmi Terbaru', 'Foto setengah badan berpakaian formal atau batik rapi berlatar belakang polos.', 'Unggah format JPG/PNG beresolusi jelas tanpa filter berlebihan.', 1, ['jpg', 'jpeg', 'png'], 3, null, 1, '2027-02-28T23:59:59+07:00', 1],
    ['kartu_pelajar', 'Kartu Pelajar / Kartu Tanda Mahasiswa', 'Identitas resmi yang membuktikan status pelajar/mahasiswa aktif.', 'Pastikan nama, foto, dan nama sekolah/kampus terbaca jelas.', 1, ['pdf', 'jpg', 'jpeg', 'png'], 5, null, 1, '2027-02-28T23:59:59+07:00', 2],
    ['surat_pernyataan', 'Surat Pernyataan Komitmen & Orisinalitas', 'Surat pernyataan kesanggupan mengikuti rangkaian seleksi hingga masa tugas.', 'Unduh format surat pernyataan resmi, tanda tangani di atas meterai/tandatangan basah, lalu pindai ke PDF.', 1, ['pdf'], 5, '#template-surat-pernyataan', 1, '2027-02-28T23:59:59+07:00', 3],
    ['surat_izin_wali', 'Surat Izin Orang Tua / Wali (Khusus < 18 Tahun)', 'Wajib bagi calon peserta berusia di bawah 18 tahun; opsional untuk usia 18 tahun ke atas.', 'Lampirkan tanda tangan orang tua/wali beserta nomor kontak yang dapat dihubungi.', 0, ['pdf', 'jpg', 'jpeg', 'png'], 5, '#template-izin-wali', 1, '2027-02-28T23:59:59+07:00', 4],
    ['sertifikat_pendukung', 'Portofolio / Sertifikat Prestasi Budaya (Opsional)', 'Gabungan maksimal 3 sertifikat atau bukti keterlibatan kegiatan budaya/kepemimpinan.', 'Gabungkan ke dalam satu berkas PDF maksimal 8 MB.', 0, ['pdf'], 8, null, 1, '2027-02-28T23:59:59+07:00', 5],
  ];

  for (const d of docReqs) {
    insertDocReq.run(programId, d[0], d[1], d[2], d[3], d[4], JSON.stringify(d[5]), d[6], d[7], d[8], d[9], d[10]);
  }

  // 3 Mandatory Selection Stages
  const insertStage = db.prepare(`
    INSERT INTO selection_stages (
      program_id, stage_key, title, description, schedule_start, schedule_end,
      instructions, scoring_mode, weight_percent, external_url, external_access_notes, video_rules_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertStage.run(
    programId,
    'administrasi',
    'Tahap 1 — Seleksi Administrasi',
    'Pemeriksaan kelengkapan biodata, validitas status pelajar, serta dokumen persyaratan oleh tim verifikator resmi.',
    '2027-03-01T08:00:00+07:00',
    '2027-03-10T23:59:59+07:00',
    'Pastikan seluruh berkas wajib telah diunggah dan pengajuan pendaftaran dikunci sebelum batas akhir. Jika mendapat status Perlu Perbaikan, segera perbaiki dokumen sebelum tenggat.',
    'eligibility',
    0,
    null,
    null,
    null
  );

  insertStage.run(
    programId,
    'cbt',
    'Tahap 2 — Seleksi Computer Based Test (CBT)',
    'Uji wawasan kebudayaan Nusantara, sejarah bangsa, kepemimpinan pelajar, dan penalaran kritis melalui platform ujian eksternal resmi DPBI.',
    '2027-03-15T09:00:00+07:00',
    '2027-03-17T17:00:00+07:00',
    '1. Gunakan perangkat laptop/ponsel dengan koneksi stabil.\n2. Masuk ke platform CBT menggunakan Nomor Registrasi dan email terdaftar.\n3. Dilarang membuka tab lain atau bekerja sama selama ujian berlangsung.\n4. Nilai CBT direkap dan diverifikasi oleh Tim CBT DPBI setelah sesi berakhir.',
    'numeric',
    50,
    'https://cbt.dutapelajarberbudaya.web.id',
    'Gunakan Nomor Registrasi sebagai ID Peserta dan tanggal lahir (YYYYMMDD) sebagai token masuk awal di platform CBT eksternal.',
    null
  );

  insertStage.run(
    programId,
    'video_profil',
    'Tahap 3 — Seleksi Video Profil & Publikasi Instagram',
    'Penyampaian gagasan pelestarian budaya daerah dalam video berdurasi 90–180 detik yang dikumpulkan melalui portal dan dipublikasikan di Instagram.',
    '2027-03-20T08:00:00+07:00',
    '2027-03-31T23:59:59+07:00',
    'Peserta wajib mengunggah video atau tautan video asli ke portal sekaligus memublikasikan video di Instagram dengan fitur Collab bersama @dutapelajarberbudaya dan melampirkan tautan postingan serta tangkapan layar bukti publikasi.',
    'numeric',
    50,
    null,
    null,
    JSON.stringify({
      durationLimit: '90 – 180 detik',
      formatResolution: 'MP4 / MOV, rasio 9:16 atau 16:9, minimal 720p HD',
      maxSizeMb: 50,
      instagramCollabAccount: '@dutapelajarberbudaya',
      requireCollab: true,
      allowPortalUpload: true,
      allowExternalVideoLink: true,
      contentGuidelines: [
        'Memperkenalkan diri, asal provinsi, dan identitas budaya daerah secara autentik.',
        'Memaparkan 1 isu budaya lokal dan rencana aksi nyata yang relevan bagi pelajar.',
        'Menggunakan busana rapi bernuansa budaya/batik tanpa unsur SARA atau pelanggaran hak cipta musik.',
        'Akun Instagram tidak boleh dikunci (private) selama masa penilaian.',
      ],
    })
  );

  // Video Rubric Criteria
  const insertRubric = db.prepare(`
    INSERT INTO video_rubric_criteria (
      program_id, criterion_key, title, description, weight_percent, max_score, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const rubrics: Array<[string, string, string, number, number, number]> = [
    ['kesesuaian_tema', 'Kesesuaian dengan Tema', 'Relevansi konten dengan tema pelestarian budaya Nusantara dan peran pelajar.', 20, 100, 1],
    ['kejelasan_penyampaian', 'Kejelasan Penyampaian & Retorika', 'Artikulasi, alur bicara, intonasi, dan kemampuan berkomunikasi secara meyakinkan.', 15, 100, 2],
    ['karakter_kepribadian', 'Karakter, Etika & Kepribadian', 'Sikap keteladanan, pembawaan diri, dan keautentikan sebagai calon duta.', 15, 100, 3],
    ['kreativitas', 'Kreativitas & Narasi Visual', 'Pendekatan penyampaian yang segar, orisinal, dan mampu menarik minat generasi muda.', 15, 100, 4],
    ['gagasan_kontribusi', 'Gagasan & Dampak Kontribusi', 'Kualitas solusi serta kelayakan rencana aksi nyata di lingkungan pelajar/daerah.', 20, 100, 5],
    ['kualitas_penyajian', 'Kualitas Audio-Visual & Kepatuhan Format', 'Kejernihan suara, pencahayaan, kepatuhan durasi, dan kelengkapan Collab Instagram.', 15, 100, 6],
  ];
  for (const r of rubrics) {
    insertRubric.run(programId, r[0], r[1], r[2], r[3], r[4], r[5]);
  }

  // WhatsApp Group
  db.prepare(`
    INSERT INTO whatsapp_groups (program_id, title, batch_label, invite_url, instructions, eligible_status, is_active)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    programId,
    'Grup Koordinasi Peserta Lolos Administrasi — DPBI 2027',
    'Batch Nasional V',
    'https://chat.whatsapp.com/DPBI2027OfficialInvite',
    'Hanya diperuntukkan bagi peserta berstatus Lolos Administrasi. Wajib mengubah nama profil dengan format: [Nomor Registrasi] - [Nama Lengkap] - [Provinsi].',
    'lolos_administrasi',
    1
  );

  // CMS Content
  const upsertCms = db.prepare(`INSERT INTO cms_contents (section_key, title, subtitle, body_json) VALUES (?, ?, ?, ?)`);
  upsertCms.run(
    'hero',
    'Membentuk Generasi Pelajar Penjaga Peradaban & Budaya Bangsa',
    'Portal Resmi Pendaftaran & Seleksi Duta Pelajar Berbudaya Indonesia (DPBI)',
    JSON.stringify({
      eyebrow: 'Pendaftaran Nasional Terbuka · 38 Provinsi',
      ctaPrimary: 'Daftar Sekarang',
      ctaSecondary: 'Cek Hasil Seleksi',
      contactEmail: 'sekretariat@dutapelajarberbudaya.web.id',
      contactInstagram: '@dutapelajarberbudaya',
      contactAddress: 'Sekretariat Nasional DPBI, Jakarta Pusat, Indonesia',
    })
  );
  upsertCms.run(
    'about_dpbi',
    'Tentang Duta Pelajar Berbudaya Indonesia',
    'Ruang kaderisasi pelajar berkarakter dan duta pelestarian budaya Nusantara.',
    JSON.stringify({
      paragraphs: [
        'Duta Pelajar Berbudaya Indonesia (DPBI) adalah platform penggerak kepemimpinan pelajar tingkat nasional yang memadukan kecerdasan intelektual, kepedulian terhadap warisan budaya daerah, dan kecakapan komunikasi di ruang publik modern.',
        'Melalui sistem seleksi tiga tahap yang transparan—Administrasi, Computer Based Test (CBT), dan Video Profil—DPBI menyeleksi delegasi pelajar dari 38 provinsi untuk berkolaborasi merancang aksi nyata pelestarian budaya di sekolah dan komunitas masing-masing.',
      ],
      pillars: [
        { title: 'Pelestarian Tradisi & Adat', desc: 'Mendokumentasikan dan mempromosikan kekayaan seni, bahasa daerah, dan kearifan lokal Nusantara.' },
        { title: 'Kepemimpinan Pelajar Berkarakter', desc: 'Menumbuhkan integritas, etika publik, serta jejaring kolaborasi antarpelajar lintas provinsi.' },
        { title: 'Diplomasi Budaya Digital', desc: 'Mengolah narasi budaya menjadi karya kreatif dan edukatif yang relevan bagi generasi muda.' },
      ],
    })
  );
  upsertCms.run(
    'faqs',
    'Pertanyaan yang Sering Diajukan',
    'Panduan teknis pendaftaran, berkas persyaratan, seleksi CBT, hingga pengumuman kelulusan.',
    JSON.stringify([
      {
        q: 'Apakah saya harus membuat akun terlebih dahulu sebelum mengisi formulir pendaftaran?',
        a: 'Tidak perlu. Anda dapat langsung menekan tombol Daftar Sekarang pada program yang sedang dibuka, mengisi biodata secara lengkap, dan sistem akan otomatis membuat Nomor Registrasi serta akses Portal Peserta Anda setelah formulir dikirim.',
      },
      {
        q: 'Bagaimana ketentuan berkas bagi peserta yang berusia di bawah 18 tahun?',
        a: 'Ketika tanggal lahir menunjukkan usia di bawah 18 tahun, sistem akan menampilkan bagian persetujuan orang tua/wali dan mengarahkan Anda untuk melampirkan Surat Izin Orang Tua/Wali pada tahap kelengkapan berkas.',
      },
      {
        q: 'Apakah ujian CBT dikerjakan langsung di dalam website ini?',
        a: 'Tidak. Seleksi CBT dilaksanakan melalui platform ujian eksternal resmi DPBI. Portal ini menyediakan jadwal, panduan teknis, tombol akses menuju halaman CBT eksternal, serta rekap nilai resmi dari panitia.',
      },
      {
        q: 'Bagaimana aturan publikasi Video Profil di Instagram?',
        a: 'Selain mengunggah video atau tautan pada portal peserta, peserta mengunggah video profil ke akun Instagram publik pribadi, mengundang kolaborasi (Collab) ke @dutapelajarberbudaya sesuai ketentuan periode, lalu mengirimkan tautan postingan dan bukti publikasi untuk diperiksa panitia.',
      },
      {
        q: 'Bagaimana cara mengecek hasil kelulusan secara resmi?',
        a: 'Kunjungi halaman Hasil Seleksi (/hasil-seleksi), kemudian masukkan Nomor Registrasi dan Kode Verifikasi Anda atau masuk melalui Portal Peserta untuk melihat keputusan resmi beserta rincian nilai yang dipublikasikan.',
      },
    ])
  );
  upsertCms.run(
    'guides',
    'Panduan Alur Pendaftaran & Seleksi DPBI',
    'Empat langkah terstruktur dari pendaftaran langsung hingga pengumuman kelulusan.',
    JSON.stringify([
      { step: '01', title: 'Isi Formulir Langsung', desc: 'Klik Daftar Sekarang, lengkapi biodata diri, pendidikan, dan motivasi Anda tanpa perlu registrasi akun terpisah.' },
      { step: '02', title: 'Lengkapi & Kunci Berkas', desc: 'Unggah seluruh dokumen persyaratan secara privat, tinjau ringkasan, lalu kirim pengajuan untuk diverifikasi panitia.' },
      { step: '03', title: 'Ikuti Seleksi CBT & Video Profil', desc: 'Peserta yang lolos administrasi memperoleh akses grup WhatsApp resmi, jadwal CBT eksternal, dan pengumpulan Video Profil.' },
      { step: '04', title: 'Cek Pengumuman Kelulusan', desc: 'Pantau hasil final dan rincian nilai berbobot secara transparan menggunakan Nomor Registrasi dan Kode Verifikasi Anda.' },
    ])
  );

  // Notification templates
  const insertTpl = db.prepare(`INSERT INTO notification_templates (template_key, title, body_template) VALUES (?, ?, ?)`);
  const templates: Array<[string, string, string]> = [
    ['form_submitted', 'Formulir Pendaftaran Berhasil Dikirim', 'Halo {{name}}, formulir pendaftaran Anda dengan nomor {{regNo}} telah tercatat. Silakan lengkapi dokumen persyaratan.'],
    ['application_submitted', 'Pengajuan Pendaftaran Diterima', 'Pengajuan pendaftaran {{regNo}} telah dikunci dan sedang menunggu verifikasi administrasi oleh panitia.'],
    ['revision_requested', 'Berkas Memerlukan Perbaikan', 'Panitia meminta perbaikan pada berkas Anda ({{regNo}}). Catatan: {{note}}. Tenggat: {{deadline}}.'],
    ['admin_approved', 'Lolos Seleksi Administrasi & Akun Aktif', 'Selamat {{name}}! Anda dinyatakan Lolos Seleksi Administrasi. Akses CBT, Video Profil, dan Grup WhatsApp Resmi telah terbuka di portal.'],
    ['admin_rejected', 'Hasil Verifikasi Administrasi', 'Terima kasih telah mendaftar ({{regNo}}). Pengajuan Anda belum memenuhi persyaratan administrasi pada periode ini.'],
    ['cbt_recorded', 'Nilai Seleksi CBT Telah Dicatat', 'Nilai CBT Anda untuk nomor registrasi {{regNo}} telah diperbarui oleh Tim CBT.'],
    ['video_reviewed', 'Status Video Profil Diperbarui', 'Status pemeriksaan Video Profil Anda ({{regNo}}) kini: {{status}}.'],
    ['result_published', 'Pengumuman Hasil Seleksi DPBI Telah Terbit', 'Hasil final seleksi untuk nomor registrasi {{regNo}} telah resmi dibuka. Kunjungi halaman Hasil Seleksi untuk melihat keputusan.'],
  ];
  for (const t of templates) {
    insertTpl.run(t[0], t[1], t[2]);
  }

  // Announcements
  const insertAnn = db.prepare(`
    INSERT INTO announcements (program_id, title, category, summary, content, audience, is_published)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertAnn.run(
    programId,
    'Pembukaan Pendaftaran Nasional Duta Pelajar Berbudaya Indonesia 2027',
    'Resmi',
    'Pendaftaran peserta dari 38 provinsi resmi dibuka secara langsung melalui portal tanpa biaya pendaftaran.',
    'Dewan Pengurus Nasional DPBI resmi membuka pendaftaran Pemilihan Duta Pelajar Berbudaya Indonesia 2027 (Batch Nasional V). Calon peserta dapat langsung mengisi formulir pendaftaran melalui tombol Daftar Sekarang, melengkapi dokumen secara privat, dan memantau seluruh proses seleksi melalui Portal Peserta.',
    'publik',
    1
  );
  insertAnn.run(
    programId,
    'Pedoman Teknis Pelaksanaan CBT Eksternal & Ketentuan Instagram Collab',
    'Teknis Seleksi',
    'Panduan bagi peserta lolos administrasi terkait jadwal CBT dan format Video Profil @dutapelajarberbudaya.',
    'Peserta yang berstatus Lolos Administrasi wajib membaca petunjuk teknis CBT eksternal di menu Status Seleksi dan menyiapkan Video Profil berdurasi 90–180 detik dengan fitur Collab bersama akun resmi @dutapelajarberbudaya sebelum tenggat berakhir.',
    'peserta_aktif',
    1
  );

  // Seed 3 representative sample registrations across lifecycle states for operational evaluation
  // Passwords for sample participants: "DpbiPeserta2027!" (strictly for seeded preview records)
  const samplePassHash = hashPasswordSync('DpbiPeserta2027!');
  const insertUser = db.prepare(`INSERT INTO users (email, password_hash, full_name, user_type) VALUES (?, ?, ?, 'participant')`);
  const insertReg = db.prepare(`
    INSERT INTO registrations (
      user_id, program_id, registration_number, verification_code, full_name, email, whatsapp,
      birth_place, birth_date, gender, province, city, address, school_or_institution,
      education_level, motivation, guardian_consent_required, guardian_consent_accepted,
      account_active, is_locked, admin_status, submitted_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `);

  // Sample 1: LULUS final (for testing /hasil-seleksi LULUS journey immediately)
  const u1 = Number(insertUser.run('ratih.prameswari@dpbi.test', samplePassHash, 'Ratih Prameswari').lastInsertRowid);
  const r1 = Number(insertReg.run(
    u1, programId, 'DPBI-2027-00001', 'VER-2701', 'Ratih Prameswari', 'ratih.prameswari@dpbi.test', '081230001001',
    'Surakarta', '2007-08-17', 'Perempuan', 'Jawa Tengah', 'Kota Surakarta', 'Jl. Slamet Riyadi No. 45',
    'SMA Negeri 1 Surakarta', 'SMA / SMK / MA Sederajat',
    'Mengembangkan program literasi aksara Jawa dan tari klasik bagi pelajar tingkat menengah di Jawa Tengah.',
    0, 0, 1, 1, 'lolos'
  ).lastInsertRowid);
  db.prepare(`INSERT INTO cbt_records (registration_id, participation_status, score, passed, official_note) VALUES (?, 'selesai_dinilai', 92, 1, 'Memenuhi ambang batas nasional CBT.')`).run(r1);
  db.prepare(`INSERT INTO video_submissions (registration_id, external_video_url, instagram_post_url, collab_account_claimed, submission_status, reviewer_note) VALUES (?, 'https://video.example.id/dpbi-ratih', 'https://www.instagram.com/reel/DPBI2027Ratih', 1, 'diterima', 'Konten autentik, Collab @dutapelajarberbudaya terverifikasi.')`).run(r1);
  db.prepare(`INSERT INTO final_results (registration_id, cbt_score, video_score, weighted_cbt, weighted_video, total_score, rank_order, final_decision, public_note, certificate_code, finalized_at) VALUES (?, 92, 94, 46, 47, 93, 1, 'lulus', 'Selamat! Anda terpilih sebagai Delegasi Utama Duta Pelajar Berbudaya Indonesia Provinsi Jawa Tengah 2027. Silakan ikuti arahan orientasi nasional di Portal Peserta.', 'SK-DPBI-2027-001', datetime('now'))`).run(r1);

  // Sample 2: TIDAK LULUS final (for testing dignified TIDAK LULUS reveal)
  const u2 = Number(insertUser.run('bagas.santoso@dpbi.test', samplePassHash, 'Bagas Santoso').lastInsertRowid);
  const r2 = Number(insertReg.run(
    u2, programId, 'DPBI-2027-00002', 'VER-2702', 'Bagas Santoso', 'bagas.santoso@dpbi.test', '081230001002',
    'Bandung', '2007-04-12', 'Laki-laki', 'Jawa Barat', 'Kota Bandung', 'Jl. Dago Asri No. 18',
    'SMA Negeri 5 Bandung', 'SMA / SMK / MA Sederajat',
    'Ingin mempopulerkan seni angklung dan musik tradisional Sunda melalui konten digital pelajar.',
    0, 0, 1, 1, 'lolos'
  ).lastInsertRowid);
  db.prepare(`INSERT INTO cbt_records (registration_id, participation_status, score, passed, official_note) VALUES (?, 'selesai_dinilai', 72, 1, 'Telah menyelesaikan CBT.')`).run(r2);
  db.prepare(`INSERT INTO video_submissions (registration_id, external_video_url, instagram_post_url, collab_account_claimed, submission_status, reviewer_note) VALUES (?, 'https://video.example.id/dpbi-bagas', 'https://www.instagram.com/reel/DPBI2027Bagas', 1, 'diterima', 'Video diterima dan dinilai oleh panel juri.')`).run(r2);
  db.prepare(`INSERT INTO final_results (registration_id, cbt_score, video_score, weighted_cbt, weighted_video, total_score, rank_order, final_decision, public_note, finalized_at) VALUES (?, 72, 74, 36, 37, 73, 84, 'tidak_lulus', 'Terima kasih atas dedikasi Anda. Nilai akumulasi belum memenuhi kuota delegasi terpilih tahun ini, tetaplah berkarya untuk budaya Indonesia.', datetime('now'))`).run(r2);

  // Sample 3: Menunggu Verifikasi Administrasi (for admin verification workflow)
  const u3 = Number(insertUser.run('siti.humaira@dpbi.test', samplePassHash, 'Siti Humaira').lastInsertRowid);
  const r3 = Number(insertReg.run(
    u3, programId, 'DPBI-2027-00003', 'VER-2703', 'Siti Humaira', 'siti.humaira@dpbi.test', '081230001003',
    'Makassar', '2009-11-05', 'Perempuan', 'Sulawesi Selatan', 'Kota Makassar', 'Jl. Andi Pangeran Pettarani No. 12',
    'SMA Negeri 2 Makassar', 'SMA / SMK / MA Sederajat',
    'Menginisiasi klub bahasa daerah dan tenun sutera Bugis-Makassar di kalangan pelajar SMA.',
    1, 1, 0, 1, 'menunggu_verifikasi'
  ).lastInsertRowid);
  db.prepare(`INSERT INTO cbt_records (registration_id, participation_status) VALUES (?, 'belum_dijadwalkan')`).run(r3);
  db.prepare(`INSERT INTO video_submissions (registration_id, submission_status) VALUES (?, 'belum_mengirim')`).run(r3);
  db.prepare(`INSERT INTO final_results (registration_id, final_decision) VALUES (?, 'belum_ditetapkan')`).run(r3);
}
