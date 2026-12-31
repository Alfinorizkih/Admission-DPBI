import fs from 'node:fs';
import path from 'node:path';
import { PRIVATE_VAULT_DIR } from './db';

const SATU_BASE = (process.env.SATU_DPBI_API_BASE || 'https://satu.dutapelajarberbudaya.web.id/api/v1').replace(/\/+$/, '');
const SATU_BUCKET = process.env.SATU_DPBI_STORAGE_BUCKET || 'dpbi-rekrutmen-private';

export function isSatuApiConfigured(): boolean {
  const key = (process.env.SATU_DPBI_API_KEY || '').trim();
  return key.length > 10 && !key.includes('MY_');
}

function getAuthHeader(): Record<string, string> {
  const key = (process.env.SATU_DPBI_API_KEY || '').trim();
  return {
    Authorization: `Bearer ${key}`,
  };
}

export async function inspectSatuGatewayStatus() {
  const configured = isSatuApiConfigured();
  let publicStatus: unknown = null;
  let publicReachable = false;
  let appProfile: unknown = null;
  let appAuthorized = false;
  let authError: string | null = null;

  try {
    const pubRes = await fetch(`${SATU_BASE}/public/selection-status`, {
      signal: AbortSignal.timeout(5000),
    });
    if (pubRes.ok) {
      publicReachable = true;
      publicStatus = await pubRes.json();
    }
  } catch (err) {
    authError = err instanceof Error ? err.message : 'Gagal menghubungi gateway SATU DPBI';
  }

  if (configured) {
    try {
      const meRes = await fetch(`${SATU_BASE}/platform/app/me`, {
        headers: getAuthHeader(),
        signal: AbortSignal.timeout(5000),
      });
      const body = await meRes.json().catch(() => ({}));
      if (meRes.ok) {
        appAuthorized = true;
        appProfile = body;
      } else {
        authError = body?.error?.message || `HTTP ${meRes.status}`;
      }
    } catch (err) {
      authError = err instanceof Error ? err.message : 'Gagal memverifikasi API Key SATU DPBI';
    }
  }

  return {
    gatewayBase: SATU_BASE,
    apiKeyConfigured: configured,
    storageBucket: SATU_BUCKET,
    publicReachable,
    publicStatus,
    appAuthorized,
    appProfile,
    authError,
    verifiedEndpoints: [
      { path: '/public/selection-status', method: 'GET', auth: 'public', status: 'verified' },
      { path: '/platform/app/me', method: 'GET', auth: 'bearer', status: 'verified_route' },
      { path: '/tenant/files', method: 'GET/POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/storage/buckets', method: 'GET/POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/storage/objects/{objectId}/signed-url', method: 'POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/email/send', method: 'POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/selection/batches', method: 'GET', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/selection/participants', method: 'GET/POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/selection/stages/{stageKey}/results', method: 'POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/selection/announcements', method: 'GET/POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/satu/personalia', method: 'GET/POST', auth: 'bearer', status: 'verified_route' },
      { path: '/platform/storage/objects', method: 'GET/POST', auth: 'bearer', status: 'gateway_404_audit_note' },
    ],
  };
}

export async function storePrivateDocument(params: {
  programId: number;
  registrationNumber: string;
  folder: string;
  fileBuffer: Buffer;
  originalFilename: string;
  mimeType: string;
}): Promise<{
  provider: 'satu_tenant_files' | 'private_vault';
  objectId: string;
  storagePath: string;
}> {
  const safeName = params.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const structuredFolder = `program-${params.programId}/${params.registrationNumber}/${params.folder}`;

  // If SATU DPBI API Key IS configured, upload strictly to SATU DPBI Central Storage (/tenant/files).
  // Per Master Prompt rule: if configured remote storage fails, throw explicitly (never silent fallback).
  if (isSatuApiConfigured()) {
    const form = new FormData();
    const uint8 = new Uint8Array(params.fileBuffer);
    const blob = new Blob([uint8], { type: params.mimeType });
    form.append('file', blob, safeName);
    form.append('folder', structuredFolder);
    form.append('bucket', SATU_BUCKET);
    form.append('visibility', 'private');

    const res = await fetch(`${SATU_BASE}/tenant/files`, {
      method: 'POST',
      headers: getAuthHeader(),
      body: form,
      signal: AbortSignal.timeout(15000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        `SATU DPBI Storage menolak unggahan (${res.status}): ${data?.error?.message || data?.message || 'Layanan penyimpanan gagal'}`
      );
    }

    const fileId = String(data?.data?.id || data?.file?.id || data?.id || '');
    if (!fileId) {
      throw new Error('SATU DPBI Storage tidak mengembalikan ID objek berkas yang valid.');
    }

    return {
      provider: 'satu_tenant_files',
      objectId: fileId,
      storagePath: `${structuredFolder}/${safeName}`,
    };
  }

  // Independent private server vault (only when SATU_DPBI_API_KEY is not configured yet)
  const targetDir = path.resolve(PRIVATE_VAULT_DIR, `program-${params.programId}`, params.registrationNumber, params.folder);
  if (!targetDir.startsWith(PRIVATE_VAULT_DIR + path.sep)) {
    throw new Error('Lokasi penyimpanan berkas tidak valid.');
  }
  fs.mkdirSync(targetDir, { recursive: true });
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const diskFilename = `${uniquePrefix}-${safeName}`;
  const fullPath = path.resolve(targetDir, diskFilename);
  if (!fullPath.startsWith(targetDir + path.sep)) {
    throw new Error('Path berkas melampaui batas direktori aman.');
  }
  fs.writeFileSync(fullPath, params.fileBuffer);

  const relPath = path.relative(PRIVATE_VAULT_DIR, fullPath);
  return {
    provider: 'private_vault',
    objectId: `vault:${relPath}`,
    storagePath: relPath,
  };
}

export async function fetchPrivateDocumentStream(params: {
  provider: string;
  objectId: string;
  storagePath: string;
}): Promise<{ buffer: Buffer; sourceUrl?: string }> {
  if (params.provider === 'satu_tenant_files') {
    if (!isSatuApiConfigured()) {
      throw new Error('SATU_DPBI_API_KEY belum tersedia untuk mengunduh berkas dari SATU DPBI.');
    }
    const res = await fetch(`${SATU_BASE}/tenant/files/${encodeURIComponent(params.objectId)}?download=1`, {
      headers: getAuthHeader(),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`Gagal mengambil berkas dari SATU DPBI (${res.status}).`);
    }
    const ab = await res.arrayBuffer();
    return { buffer: Buffer.from(ab) };
  }

  const resolved = path.resolve(PRIVATE_VAULT_DIR, params.storagePath);
  if (!resolved.startsWith(PRIVATE_VAULT_DIR + path.sep) || !fs.existsSync(resolved)) {
    throw new Error('Berkas privat tidak ditemukan di server.');
  }
  return { buffer: fs.readFileSync(resolved) };
}

export async function dispatchEmailNotification(params: {
  to: string;
  subject: string;
  bodyText: string;
  templateKey: string;
}): Promise<{ status: 'sent' | 'queued_no_provider' | 'failed'; errorDetail?: string }> {
  if (!isSatuApiConfigured()) {
    // Strictly never claim email was sent when provider/API key isn't configured!
    return {
      status: 'queued_no_provider',
      errorDetail: 'SATU_DPBI_API_KEY belum dikonfigurasi; notifikasi tercatat dalam antrean lokal & portal.',
    };
  }

  try {
    const res = await fetch(`${SATU_BASE}/platform/email/send`, {
      method: 'POST',
      headers: {
        ...getAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        to: params.to,
        subject: params.subject,
        text: params.bodyText,
        templateKey: params.templateKey,
      }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        status: 'failed',
        errorDetail: data?.error?.message || `Email provider menolak permintaan (${res.status})`,
      };
    }
    return { status: 'sent' };
  } catch (err) {
    return {
      status: 'failed',
      errorDetail: err instanceof Error ? err.message : 'Koneksi ke layanan email gagal',
    };
  }
}

export async function submitPersonaliaToSatu(payload: {
  fullName: string;
  registrationNumber: string;
  province: string;
  schoolOrInstitution: string;
  programName: string;
  batchName: string;
  certificateCode: string | null;
}, idempotencyKey?: string) {
  if (!isSatuApiConfigured()) {
    return {
      synced: false,
      reason: 'SATU_DPBI_API_KEY belum dikonfigurasi di server.',
    };
  }
  const headers: Record<string, string> = {
    ...getAuthHeader(),
    'Content-Type': 'application/json',
  };
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  const res = await fetch(`${SATU_BASE}/platform/satu/personalia`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Sinkronisasi Personalia SATU DPBI gagal (${res.status})`);
  }
  return { synced: true, response: data };
}
