import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  HardDriveDownload,
  Link2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings,
  Shield,
  Users,
} from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../../api/client';
import type { PermissionKey } from '../../types';

const PERMISSION_LABELS: Record<PermissionKey, string> = {
  overview: 'Ringkasan',
  programs_manage: 'Kelola Program',
  form_builder: 'Form Builder',
  documents_config: 'Aturan Dokumen',
  participants_read: 'Lihat Pendaftar',
  registration_manage: 'Kelola Pendaftar',
  documents_review: 'Verifikasi Adm',
  cbt_manage: 'Kelola CBT',
  video_review: 'Periksa Video',
  video_score: 'Nilai Rubrik',
  scores_finalize: 'Finalisasi',
  result_publication: 'Terbitkan Hasil',
  announcements_manage: 'Pengumuman',
  whatsapp_manage: 'Grup WhatsApp',
  cms_manage: 'CMS Website',
  media_manage: 'Media Library',
  gallery_manage: 'Galeri Kegiatan',
  notifications_manage: 'Notifikasi',
  aspirations_manage: 'Aspirasi',
  export_reports: 'Ekspor Laporan',
  integrations_manage: 'Integrasi',
  personalia_sync: 'Sync SATU',
  staff_manage: 'Kelola Role',
  audit_read: 'Audit Log',
  backup_manage: 'Backup DB',
};

export function AspirationsPanel({ onAction }: { onAction: (msg: string) => void }) {
  const [aspirations, setAspirations] = useState<any[]>([]);
  const [replyById, setReplyById] = useState<Record<number, string>>({});
  const [statusFilter, setStatusFilter] = useState('');

  const load = async () => {
    const res = await apiFetch<{ aspirations: any[] }>('/api/admin/aspirations', { authScope: 'staff' });
    setAspirations(res.aspirations);
  };

  useEffect(() => {
    load();
  }, []);

  const visible = statusFilter ? aspirations.filter((a) => a.status === statusFilter) : aspirations;

  return (
    <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-[#B8860B]" />
          <div>
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Aspirasi &amp; Pusat Bantuan</h2>
            <p className="text-xs text-[#636675]">Pesan masuk dari formulir Kontak Publik dan Tiket Bantuan Portal Peserta.</p>
          </div>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 text-xs border border-[#E4E6EC] rounded-xl bg-white"
        >
          <option value="">Semua Status</option>
          <option value="baru">Baru</option>
          <option value="diproses">Diproses</option>
          <option value="selesai">Selesai</option>
        </select>
      </div>

      {visible.length === 0 ? (
        <p className="text-xs text-[#636675]">Belum ada tiket aspirasi atau pertanyaan bantuan.</p>
      ) : (
        <div className="space-y-4">
          {visible.map((a) => (
            <div key={a.id} className="border border-[#E4E6EC] rounded-xl p-4 bg-[#FDFBF7] space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-bold text-[#1A1A24] text-sm">{a.subject}</span>
                  <span className="ml-2 px-2 py-0.5 rounded bg-white border border-[#E4E6EC] text-[#6E4F2A] font-semibold">
                    {a.category}
                  </span>
                </div>
                <select
                  value={a.status}
                  onChange={async (e) => {
                    await apiFetch(`/api/admin/aspirations/${a.id}`, {
                      method: 'PATCH',
                      authScope: 'staff',
                      body: JSON.stringify({ status: e.target.value }),
                    });
                    onAction(`Status tiket #${a.id} diubah ke ${e.target.value}.`);
                    load();
                  }}
                  className="px-2.5 py-1 text-xs font-semibold border border-[#E4E6EC] rounded-lg bg-white"
                >
                  <option value="baru">Baru</option>
                  <option value="diproses">Diproses</option>
                  <option value="selesai">Selesai</option>
                </select>
              </div>
              <p className="text-[#636675]">
                Pengirim: <strong className="text-[#1A1A24]">{a.sender_name}</strong> ({a.sender_email})
                {a.registration_number ? ` · No. Reg: ${a.registration_number}` : ''} · {a.created_at}
              </p>
              <p className="text-[#1A1A24] bg-white border border-[#E4E6EC] rounded-lg p-3 leading-relaxed">{a.message}</p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  placeholder={a.admin_reply ? `Balasan tersimpan: ${a.admin_reply}` : 'Tulis balasan resmi panitia...'}
                  value={replyById[a.id] ?? a.admin_reply ?? ''}
                  onChange={(e) => setReplyById((p) => ({ ...p, [a.id]: e.target.value }))}
                  className="flex-1 min-w-[220px] px-3 py-2 bg-white border border-[#E4E6EC] rounded-xl"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/aspirations/${a.id}`, {
                      method: 'PATCH',
                      authScope: 'staff',
                      body: JSON.stringify({
                        status: 'selesai',
                        adminReply: replyById[a.id] ?? a.admin_reply ?? '',
                      }),
                    });
                    onAction(`Balasan untuk "${a.subject}" tersimpan.`);
                    load();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Simpan Balasan &amp; Selesaikan
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function StaffRolesPanel({
  staffList,
  roleLabels,
  canManage,
  onReload,
  onAction,
}: {
  staffList: any[];
  roleLabels: Record<string, string>;
  canManage: boolean;
  onReload: () => Promise<void>;
  onAction: (msg: string) => void;
}) {
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPass, setNewStaffPass] = useState('');
  const [newStaffRole, setNewStaffRole] = useState('verifikator_administrasi');
  const [roleMatrix, setRoleMatrix] = useState<Record<string, PermissionKey[]>>({});
  const [labelsMap, setLabelsMap] = useState<Record<string, string>>(roleLabels);

  useEffect(() => {
    apiFetch<{ roleLabels: Record<string, string>; rolePermissions: Record<string, PermissionKey[]> }>(
      '/api/admin/staff/roles',
      { authScope: 'staff' }
    ).then((res) => {
      setRoleMatrix(res.rolePermissions);
      setLabelsMap(res.roleLabels);
    });
  }, []);

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#B8860B]" />
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Manajemen Akun &amp; Role Panitia</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 bg-[#FDFBF7] p-4 rounded-xl border border-[#E4E6EC]">
            <input
              type="text"
              placeholder="Nama Lengkap"
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
            />
            <input
              type="email"
              placeholder="Email"
              value={newStaffEmail}
              onChange={(e) => setNewStaffEmail(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
            />
            <input
              type="password"
              placeholder="Sandi min. 8 char"
              value={newStaffPass}
              onChange={(e) => setNewStaffPass(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
            />
            <select
              value={newStaffRole}
              onChange={(e) => setNewStaffRole(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
            >
              {Object.entries(labelsMap).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={async () => {
                try {
                  await apiFetch('/api/admin/staff', {
                    method: 'POST',
                    authScope: 'staff',
                    body: JSON.stringify({
                      fullName: newStaffName,
                      email: newStaffEmail,
                      password: newStaffPass,
                      roleKey: newStaffRole,
                    }),
                  });
                  setNewStaffName('');
                  setNewStaffEmail('');
                  setNewStaffPass('');
                  onAction('Akun panitia baru dibuat.');
                  await onReload();
                } catch (err) {
                  onAction(err instanceof Error ? err.message : 'Gagal membuat akun panitia.');
                }
              }}
              className="px-3 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
            >
              Tambah Panitia
            </button>
          </div>

          <div className="divide-y divide-[#E4E6EC] text-xs">
            {staffList.map((s) => (
              <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-bold text-[#1A1A24]">{s.full_name}</span>
                  <span className="text-[#636675] ml-2">{s.email}</span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={s.role_key}
                    onChange={async (e) => {
                      await apiFetch(`/api/admin/staff/${s.id}`, {
                        method: 'PATCH',
                        authScope: 'staff',
                        body: JSON.stringify({ roleKey: e.target.value }),
                      });
                      onAction(`Role ${s.full_name} diubah.`);
                      await onReload();
                    }}
                    className="px-2.5 py-1 border border-[#E4E6EC] rounded-lg bg-white font-semibold text-[#1A1A24]"
                  >
                    {Object.entries(labelsMap).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await apiFetch(`/api/admin/staff/${s.id}`, {
                          method: 'PATCH',
                          authScope: 'staff',
                          body: JSON.stringify({ isActive: !s.is_active }),
                        });
                        onAction(`Status akses ${s.full_name} diperbarui.`);
                        await onReload();
                      } catch (err) {
                        onAction(err instanceof Error ? err.message : 'Tidak dapat mengubah status.');
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                      s.is_active ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'
                    }`}
                  >
                    {s.is_active ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Full RBAC Permission Matrix */}
      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#B8860B]" />
          <h3 className="font-display text-lg font-bold text-[#1A1A24]">Matriks Hak Akses 10 Role RBAC</h3>
        </div>
        <div className="space-y-3">
          {Object.entries(roleMatrix).map(([rk, perms]) => (
            <div key={rk} className="border border-[#E4E6EC] rounded-xl p-3.5 bg-[#FDFBF7] text-xs">
              <p className="font-bold text-[#1A1A24]">{labelsMap[rk] || rk}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {perms.map((p) => (
                  <span key={p} className="px-2 py-0.5 bg-white border border-[#E4E6EC] rounded text-[11px] text-[#4B4E5C]">
                    {PERMISSION_LABELS[p] || p}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SatuIntegrationPanel({
  satuStatus,
  canSync,
  onAction,
}: {
  satuStatus: any;
  canSync: boolean;
  onAction: (msg: string) => void;
}) {
  const [logs, setLogs] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [batchRunning, setBatchRunning] = useState(false);

  const loadLogs = async () => {
    const res = await apiFetch<{ logs: any[]; summary: any }>('/api/admin/integrations/satu-logs', { authScope: 'staff' });
    setLogs(res.logs);
    setSummary(res.summary);
  };

  useEffect(() => {
    loadLogs();
  }, []);

  return (
    <div className="space-y-6">
      {satuStatus && (
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-5 h-5 text-[#B8860B]" />
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Integrasi Ekosistem SATU DPBI Gateway</h2>
            </div>
            {canSync && (
              <button
                type="button"
                disabled={batchRunning}
                onClick={async () => {
                  setBatchRunning(true);
                  try {
                    const res = await apiFetch<any>('/api/admin/integrations/satu-sync-batch', {
                      method: 'POST',
                      authScope: 'staff',
                    });
                    onAction(
                      res.eligibleCount === 0
                        ? 'Tidak ada delegasi LULUS baru yang menunggu sinkronisasi.'
                        : `Batch Sync selesai: ${res.synced} berhasil, ${res.failed} gagal.${res.lastError ? ' Catatan: ' + res.lastError : ''}`
                    );
                    await loadLogs();
                  } finally {
                    setBatchRunning(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${batchRunning ? 'animate-spin' : ''}`} />
                {batchRunning ? 'Menyinkronkan...' : 'Sinkronisasi Batch Delegasi Lulus'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl">
              <p className="text-[#636675]">Gateway API</p>
              <p className="font-mono-num font-bold text-[#1A1A24] mt-0.5">{satuStatus.gatewayBase}</p>
            </div>
            <div className="p-3.5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl">
              <p className="text-[#636675]">SATU_DPBI_API_KEY (Server)</p>
              <p className="font-bold text-[#1A1A24] mt-0.5">
                {satuStatus.apiKeyConfigured
                  ? satuStatus.appAuthorized
                    ? 'Terkonfigurasi & Terotorisasi'
                    : `Terkonfigurasi (${satuStatus.authError || 'Menunggu verifikasi'})`
                  : 'Belum Disetel (Mode Brankas Privat Lokal)'}
              </p>
            </div>
            <div className="p-3.5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl">
              <p className="text-[#636675]">Koneksi Gateway &amp; Statistik Sync</p>
              <p className="font-bold text-[#1A1A24] mt-0.5">
                {satuStatus.publicReachable ? 'Terhubung (HTTP 200)' : 'Tidak Terjangkau'} · {summary?.successCount || 0} OK /{' '}
                {summary?.failedCount || 0} Gagal
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 shadow-sm">
        <h3 className="font-display text-lg font-bold text-[#1A1A24]">Log Sinkronisasi Personalia SATU DPBI</h3>
        {logs.length === 0 ? (
          <p className="text-xs text-[#636675]">Belum ada riwayat sinkronisasi Personalia SATU DPBI.</p>
        ) : (
          <div className="divide-y divide-[#E4E6EC] text-xs max-h-80 overflow-y-auto">
            {logs.map((l) => (
              <div key={l.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#1A1A24]">
                    {l.registration_number || `Reg #${l.registration_id}`} · {l.full_name || '-'} ({l.sync_type})
                  </p>
                  <p className={l.status === 'success' ? 'text-emerald-700' : 'text-red-700'}>
                    Status: <strong>{l.status.toUpperCase()}</strong> {l.error_message ? `— ${l.error_message}` : ''}
                  </p>
                </div>
                <span className="font-mono-num text-[#636675] shrink-0">{l.created_at}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function BackupAuditPanel({
  auditLogs,
  canAudit,
  canBackup,
  onAction,
}: {
  auditLogs: any[];
  canAudit: boolean;
  canBackup: boolean;
  onAction: (msg: string) => void;
}) {
  const [backups, setBackups] = useState<any[]>([]);
  const [creating, setCreating] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<any | null>(null);
  const [restoring, setRestoring] = useState(false);

  const loadBackups = async () => {
    if (!canBackup) return;
    const res = await apiFetch<{ backups: any[] }>('/api/admin/backups', { authScope: 'staff' });
    setBackups(res.backups);
  };

  useEffect(() => {
    loadBackups();
  }, [canBackup]);

  return (
    <div className="space-y-6">
      {canBackup && (
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-[#B8860B]" />
              <div>
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Backup Database &amp; Pemulihan Snapshot</h2>
                <p className="text-xs text-[#636675]">Buat salinan snapshot database SQLite secara konsisten, unduh, atau pulihkan dengan snapshot pengaman otomatis.</p>
              </div>
            </div>
            <button
              type="button"
              disabled={creating}
              onClick={async () => {
                setCreating(true);
                try {
                  const res = await apiFetch<any>('/api/admin/backups', {
                    method: 'POST',
                    authScope: 'staff',
                    body: JSON.stringify({ notes: 'Manual Backup via Console Admin' }),
                  });
                  onAction(`Backup database "${res.filename}" berhasil dibuat.`);
                  await loadBackups();
                } finally {
                  setCreating(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
            >
              <HardDriveDownload className="w-4 h-4" />
              {creating ? 'Membuat Snapshot...' : 'Buat Backup Sekarang'}
            </button>
          </div>

          {backups.length === 0 ? (
            <p className="text-xs text-[#636675]">Belum ada snapshot backup tersimpan.</p>
          ) : (
            <div className="divide-y divide-[#E4E6EC] text-xs">
              {backups.map((b) => (
                <div key={b.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-mono-num font-bold text-[#1A1A24]">{b.filename}</p>
                    <p className="text-[#636675]">
                      {Math.round((b.file_size_bytes || 0) / 1024)} KB · Oleh {b.created_by} · {b.created_at} · {b.notes}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadWithAuth(`/api/admin/backups/${b.id}/download`, b.filename, 'staff')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl hover:bg-[#FDFBF7] cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Unduh .sqlite
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestoreTarget(b)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl hover:bg-amber-100 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Pulihkan
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {restoreTarget && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-amber-200 shadow-lg">
            <h3 className="font-display text-lg font-bold text-[#1A1A24]">Konfirmasi Pemulihan Database</h3>
            <p className="text-xs text-[#4B4E5C] leading-relaxed">
              Anda akan memulihkan database dari snapshot <strong className="font-mono-num">{restoreTarget.filename}</strong>.
              Sebelum pemulihan dijalankan, sistem otomatis membuat <strong>pre-restore safety snapshot</strong> untuk mencegah kehilangan data.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreTarget(null)}
                className="px-4 py-2 text-xs font-semibold border border-[#E4E6EC] rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={async () => {
                  setRestoring(true);
                  try {
                    const res = await apiFetch<any>(`/api/admin/backups/${restoreTarget.id}/restore`, {
                      method: 'POST',
                      authScope: 'staff',
                    });
                    setRestoreTarget(null);
                    onAction(`Database berhasil dipulihkan dari ${res.restoredFrom}. Snapshot pengaman: ${res.safetySnapshot}.`);
                    await loadBackups();
                  } catch (err) {
                    onAction(err instanceof Error ? err.message : 'Gagal memulihkan snapshot.');
                  } finally {
                    setRestoring(false);
                  }
                }}
                className="px-4 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-xl cursor-pointer"
              >
                {restoring ? 'Memulihkan...' : 'Ya, Pulihkan Sekarang'}
              </button>
            </div>
          </div>
        </div>
      )}

      {canAudit && (
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-3 shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-[#B8860B]" />
            <h2 className="font-display text-xl font-bold text-[#1A1A24]">Jejak Audit Log Aktivitas Sistem</h2>
          </div>
          <div className="divide-y divide-[#E4E6EC] text-xs max-h-80 overflow-y-auto">
            {auditLogs.map((l) => (
              <div key={l.id} className="py-2 flex items-center justify-between gap-4">
                <div>
                  <span className="font-bold text-[#1A1A24]">{l.action}</span>
                  <span className="text-[#636675] ml-2">
                    {l.actor_name} ({l.actor_role}) · {l.entity_type} #{l.entity_id}
                  </span>
                </div>
                <span className="font-mono-num text-[#636675] shrink-0">{l.created_at}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SystemSettingsPanel({ onAction }: { onAction: (msg: string) => void }) {
  const [settings, setSettings] = useState<Record<string, string>>({
    require_email_verification: 'true',
    satu_endpoint_url: 'https://satu.dutapelajarberbudaya.web.id/api/v1',
    chat_retention_days: '7',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch<{ settings: Record<string, string> }>('/api/admin/settings', { authScope: 'staff' }).then((res) => {
      setSettings((prev) => ({ ...prev, ...(res.settings || {}) }));
    });
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        authScope: 'staff',
        body: JSON.stringify(settings),
      });
      onAction('Pengaturan global sistem berhasil disimpan.');
    } catch (err) {
      onAction(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan sistem.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
      <div className="flex items-center gap-2 border-b border-[#E4E6EC] pb-4">
        <Settings className="w-5 h-5 text-[#B8860B]" />
        <div>
          <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pengaturan Keamanan &amp; Operasional Sistem</h2>
          <p className="text-xs text-[#636675]">
            Atur verifikasi OTP email pendaftar, endpoint gateway SATU DPBI, serta kebijakan retensi pesan Live Chat.
          </p>
        </div>
      </div>

      <div className="space-y-4 text-xs">
        <label className="flex items-start gap-3 p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl cursor-pointer">
          <input
            type="checkbox"
            checked={settings.require_email_verification === 'true'}
            onChange={(e) =>
              setSettings((p) => ({ ...p, require_email_verification: e.target.checked ? 'true' : 'false' }))
            }
            className="mt-0.5"
          />
          <div>
            <p className="font-bold text-[#1A1A24]">Wajibkan Verifikasi Email (OTP) Saat Pembuatan Akun Peserta</p>
            <p className="text-[#636675] mt-0.5">
              Jika aktif, peserta baru di /daftar-akun menerima kode OTP 6 digit untuk mengaktifkan akun sebelum mengisi formulir.
            </p>
          </div>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-[#1A1A24] mb-1">Endpoint API SATU DPBI</label>
            <input
              type="url"
              value={settings.satu_endpoint_url || ''}
              onChange={(e) => setSettings((p) => ({ ...p, satu_endpoint_url: e.target.value }))}
              className="w-full px-3 py-2 font-mono-num border border-[#E4E6EC] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#1A1A24] mb-1">Masa Retensi Chat Bantuan (Hari)</label>
            <input
              type="number"
              min={1}
              max={90}
              value={settings.chat_retention_days || '7'}
              onChange={(e) => setSettings((p) => ({ ...p, chat_retention_days: e.target.value }))}
              className="w-full px-3 py-2 font-mono-num border border-[#E4E6EC] rounded-xl"
            />
          </div>
        </div>
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={handleSave}
        className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
      >
        <Save className="w-3.5 h-3.5" />
        {saving ? 'Menyimpan...' : 'Simpan Pengaturan Sistem'}
      </button>
    </div>
  );
}
