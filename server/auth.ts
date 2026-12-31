import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db';
import { hasRolePermission } from '../src/lib/selectionEngine';
import type { AdminRoleKey, PermissionKey } from '../src/types';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
export const PARTICIPANT_COOKIE_NAME = 'dpbi_participant_session';
export const STAFF_COOKIE_NAME = 'dpbi_staff_session';

export interface SessionPayload {
  userId: number;
  userType: 'participant' | 'staff';
  roleKey?: AdminRoleKey;
  registrationId?: number;
  tokenVersion?: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  auth?: SessionPayload;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>, ttlSeconds = 60 * 60 * 12): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isRequestHttps(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return Boolean(req.secure || xfProto === 'https');
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  userType: 'participant' | 'staff' = 'participant',
  ttlSeconds = 60 * 60 * 12
) {
  const cookieName = userType === 'staff' ? STAFF_COOKIE_NAME : PARTICIPANT_COOKIE_NAME;
  const isHttps = isRequestHttps(req);
  const parts = [
    `${cookieName}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${ttlSeconds}`,
  ];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(
  req: Request,
  res: Response,
  userType: 'participant' | 'staff' = 'participant'
) {
  const cookieName = userType === 'staff' ? STAFF_COOKIE_NAME : PARTICIPANT_COOKIE_NAME;
  const isHttps = isRequestHttps(req);
  const parts = [`${cookieName}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (isHttps) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function validateTokenVersion(session: SessionPayload | null): SessionPayload | null {
  if (!session) return null;
  if (session.tokenVersion !== undefined) {
    const row = db.prepare('SELECT token_version FROM users WHERE id = ?').get(session.userId) as { token_version: number } | undefined;
    if (!row || Number(row.token_version) !== Number(session.tokenVersion)) {
      return null;
    }
  }
  return session;
}

export function extractAuthFromRequest(
  req: Request,
  expectedType?: 'participant' | 'staff'
): SessionPayload | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const verified = validateTokenVersion(verifySessionToken(token));
    if (verified && (!expectedType || verified.userType === expectedType)) {
      return verified;
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  if (expectedType === 'staff') {
    return cookies[STAFF_COOKIE_NAME] ? validateTokenVersion(verifySessionToken(cookies[STAFF_COOKIE_NAME])) : null;
  }
  if (expectedType === 'participant') {
    return cookies[PARTICIPANT_COOKIE_NAME] ? validateTokenVersion(verifySessionToken(cookies[PARTICIPANT_COOKIE_NAME])) : null;
  }
  if (cookies[PARTICIPANT_COOKIE_NAME]) {
    const p = validateTokenVersion(verifySessionToken(cookies[PARTICIPANT_COOKIE_NAME]));
    if (p) return p;
  }
  if (cookies[STAFF_COOKIE_NAME]) {
    return validateTokenVersion(verifySessionToken(cookies[STAFF_COOKIE_NAME]));
  }
  return null;
}

export function csrfGuard(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  // Require custom header or matching origin on state-changing requests
  const customHeader = req.headers['x-requested-with'];
  if (customHeader === 'DPBI-Portal') return next();
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // fall through
    }
  }
  if (req.headers.authorization?.startsWith('Bearer ')) {
    return next();
  }
  return res.status(403).json({ error: 'Validasi keamanan permintaan gagal.' });
}

export function requireParticipant(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = extractAuthFromRequest(req, 'participant');
  if (!session || session.userType !== 'participant' || !session.userId) {
    return res.status(401).json({ error: 'Sesi peserta tidak ditemukan atau telah berakhir.' });
  }
  let regId = session.registrationId;
  if (!regId) {
    const regRow = db
      .prepare('SELECT id FROM registrations WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(session.userId) as { id: number } | undefined;
    regId = regRow?.id;
  }
  req.auth = { ...session, registrationId: regId };
  return next();
}

export function requireStaff(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const session = extractAuthFromRequest(req, 'staff');
  if (!session || session.userType !== 'staff' || !session.roleKey) {
    return res.status(401).json({ error: 'Autentikasi panitia/admin diperlukan.' });
  }
  const staff = db
    .prepare('SELECT role_key, is_active, program_scope_id FROM staff_accounts WHERE user_id = ?')
    .get(session.userId) as { role_key: AdminRoleKey; is_active: number; program_scope_id: number | null } | undefined;
  if (!staff || !staff.is_active) {
    return res.status(403).json({ error: 'Akun panitia tidak aktif atau telah dicabut.' });
  }
  req.auth = { ...session, roleKey: staff.role_key };
  return next();
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.auth?.roleKey) {
      return res.status(401).json({ error: 'Autentikasi panitia diperlukan.' });
    }
    if (!hasRolePermission(req.auth.roleKey, permission)) {
      return res.status(403).json({ error: `Role Anda (${req.auth.roleKey}) tidak memiliki izin untuk aksi ini.` });
    }
    return next();
  };
}

// In-memory rate limiter for sensitive endpoints (login, result check, registration)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const bucketKey = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const current = rateBuckets.get(bucketKey);
    if (!current || current.resetAt < now) {
      rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (current.count >= maxRequests) {
      return res.status(429).json({ error: 'Terlalu banyak percobaan. Silakan tunggu beberapa saat sebelum mencoba lagi.' });
    }
    current.count += 1;
    return next();
  };
}

export function writeAuditLog(params: {
  actorId?: number | null;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | number;
  before?: unknown;
  after?: unknown;
  req?: Request;
}) {
  const ip = params.req
    ? String(params.req.headers['x-forwarded-for'] || params.req.socket.remoteAddress || '').split(',')[0].trim()
    : null;
  db.prepare(`
    INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, entity_type, entity_id, before_json, after_json, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.actorId ?? null,
    params.actorName,
    params.actorRole,
    params.action,
    params.entityType,
    String(params.entityId),
    params.before !== undefined ? JSON.stringify(params.before) : null,
    params.after !== undefined ? JSON.stringify(params.after) : null,
    ip
  );
}
