import { useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  Award,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Database,
  Download,
  Eye,
  FileCheck2,
  FileEdit,
  FileSpreadsheet,
  FolderKanban,
  Headset,
  Image as ImageIcon,
  Images,
  LayoutDashboard,
  Link2,
  ListChecks,
  LogOut,
  Megaphone,
  MessageCircle,
  MessageSquare,
  Palette,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Video,
} from 'lucide-react';
import { apiFetch, downloadWithAuth, setStaffToken } from '../api/client';
import {
  CmsContentArticlesPanel,
  FeaturedProgramsCmsPanel,
  GalleryManagerPanel,
  MediaLibraryPanel,
  SiteIdentityPanel,
  TestimonialsCmsPanel,
} from './admin/AdminCmsPanels';
import { AdminParticipantDetail } from './admin/AdminParticipantDetail';
import { AdminSupportPanel } from './admin/AdminSupportPanel';
import {
  AspirationsPanel,
  BackupAuditPanel,
  SatuIntegrationPanel,
  StaffRolesPanel,
  SystemSettingsPanel,
} from './admin/AdminSystemPanels';
import type { ChangeRequestItem, PermissionKey } from '../types';

type AdminTab =
  | 'overview'
  | 'programs'
  | 'form_builder'
  | 'verifikasi'
  | 'change_requests'
  | 'cbt'
  | 'video'
  | 'finalisasi'
  | 'pengumuman'
  | 'whatsapp'
  | 'notifikasi'
  | 'live_chat'
  | 'aspirasi'
  | 'cms_konten'
  | 'cms_program'
  | 'media_library'
  | 'galeri'
  | 'identitas'
  | 'laporan'
  | 'staff_roles'
  | 'integrasi_satu'
  | 'system_settings'
  | 'backup_audit';

interface StaffProfile {
  userId: number;
  fullName: string;
  email: string;
  roleKey: string;
  roleLabel: string;
  permissions: PermissionKey[];
}

export function AdminDashboard() {
  const [authState, setAuthState] = useState<{ needsBootstrap: boolean; envPasscodeConfigured: boolean } | null>(null);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Login / Bootstrap inputs
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Workspace State
  const [tab, setTab] = useState<AdminTab>('overview');
  const [selectedProgramId, setSelectedProgramId] = useState<number>(1);
  const [programs, setPrograms] = useState<any[]>([]);
  const [overviewData, setOverviewData] = useState<any>(null);
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterProvince, setFilterProvince] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [selectedBulkIds, setSelectedBulkIds] = useState<number[]>([]);
  const [bulkConfirmMode, setBulkConfirmMode] = useState<'lolos' | 'tidak_lolos' | null>(null);

  // Inline Inspection Detail View
  const [detailReg, setDetailReg] = useState<any>(null);
  const [changeRequests, setChangeRequests] = useState<ChangeRequestItem[]>([]);
  const [selectedChatConvId, setSelectedChatConvId] = useState<number | null>(null);

  // Program / Stage / Form / Docs / Rubric
  const [newProgName, setNewProgName] = useState('');
  const [newProgBatch, setNewProgBatch] = useState('');
  const [formFields, setFormFields] = useState<any[]>([]);
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState('text');
  const [newFieldStep, setNewFieldStep] = useState(3);
  const [docReqs, setDocReqs] = useState<any[]>([]);
  const [newDocName, setNewDocName] = useState('');
  const [newDocRequired, setNewDocRequired] = useState(true);
  const [newDocFormats, setNewDocFormats] = useState('pdf,jpg,jpeg,png');
  const [newDocMaxMb, setNewDocMaxMb] = useState(5);
  const [stages, setStages] = useState<any[]>([]);
  const [rubricCriteria, setRubricCriteria] = useState<any[]>([]);
  const [cbtUrlEdit, setCbtUrlEdit] = useState('');
  const [cbtNotesEdit, setCbtNotesEdit] = useState('');

  // Video Scoring & Finalization
  const [scoringReg, setScoringReg] = useState<any>(null);
  const [rubricInputs, setRubricInputs] = useState<Record<string, number>>({});
  const [rubricInternalNote, setRubricInternalNote] = useState('');
  const [finalizeReg, setFinalizeReg] = useState<any>(null);
  const [finalDecisionInput, setFinalDecisionInput] = useState<'lulus' | 'tidak_lulus'>('lulus');
  const [finalPublicNote, setFinalPublicNote] = useState('');
  const [finalCertCode, setFinalCertCode] = useState('');

  // Announcements, WhatsApp, CMS, Staff, Audit, Integration
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [newAnnTitle, setNewAnnTitle] = useState('');
  const [newAnnContent, setNewAnnContent] = useState('');
  const [newAnnAudience, setNewAnnAudience] = useState('publik');
  const [waGroups, setWaGroups] = useState<any[]>([]);
  const [newWaTitle, setNewWaTitle] = useState('');
  const [newWaUrl, setNewWaUrl] = useState('');
  const [cmsSections, setCmsSections] = useState<any[]>([]);
  const [notifLogs, setNotifLogs] = useState<any[]>([]);
  const [staffList, setStaffList] = useState<any[]>([]);
  const [roleLabels, setRoleLabels] = useState<Record<string, string>>({});
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [satuStatus, setSatuStatus] = useState<any>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const can = (perm: PermissionKey) => staff?.permissions?.includes(perm) ?? false;

  const checkSession = async () => {
    setLoadingAuth(true);
    try {
      const state = await apiFetch<{
        needsBootstrap: boolean;
        envPasscodeConfigured: boolean;
        staff?: StaffProfile | null;
      }>('/api/admin/auth-state', { authScope: 'staff' });
      setAuthState(state);
      setStaff(state.staff || null);
    } catch {
      setStaff(null);
    } finally {
      setLoadingAuth(false);
    }
  };

  useEffect(() => {
    checkSession();
  }, []);

  const loadWorkspaceData = async () => {
    if (!staff) return;
    try {
      const [progsRes, ovRes] = await Promise.all([
        apiFetch<{ programs: any[] }>('/api/admin/programs', { authScope: 'staff' }),
        apiFetch<any>(`/api/admin/overview?programId=${selectedProgramId}`, { authScope: 'staff' }),
      ]);
      setPrograms(progsRes.programs);
      setOverviewData(ovRes);

      const progId = progsRes.programs.some((p) => p.id === selectedProgramId)
        ? selectedProgramId
        : progsRes.programs[0]?.id || 1;
      if (progId !== selectedProgramId) setSelectedProgramId(progId);

      const [regRes, ffRes, drRes, stRes, annRes, waRes] = await Promise.all([
        apiFetch<{ registrations: any[] }>(
          `/api/admin/registrations?programId=${progId}&status=${encodeURIComponent(filterStatus)}&province=${encodeURIComponent(
            filterProvince
          )}&q=${encodeURIComponent(searchQ)}`,
          { authScope: 'staff' }
        ),
        apiFetch<{ fields: any[] }>(`/api/admin/programs/${progId}/form-fields`, { authScope: 'staff' }),
        apiFetch<{ requirements: any[] }>(`/api/admin/programs/${progId}/document-requirements`, { authScope: 'staff' }),
        apiFetch<{ stages: any[]; rubricCriteria: any[] }>(`/api/admin/programs/${progId}/stages`, { authScope: 'staff' }),
        apiFetch<{ announcements: any[] }>('/api/admin/announcements', { authScope: 'staff' }),
        apiFetch<{ groups: any[] }>('/api/admin/whatsapp-groups', { authScope: 'staff' }),
      ]);

      setRegistrations(regRes.registrations);
      setFormFields(ffRes.fields);
      setDocReqs(drRes.requirements);
      setStages(stRes.stages);
      setRubricCriteria(stRes.rubricCriteria);
      const cbtStage = stRes.stages.find((s) => s.stageKey === 'cbt');
      if (cbtStage) {
        setCbtUrlEdit(cbtStage.externalUrl || '');
        setCbtNotesEdit(cbtStage.externalAccessNotes || '');
      }
      setAnnouncements(annRes.announcements);
      setWaGroups(waRes.groups);

      if (can('cms_manage')) {
        const cmsRes = await apiFetch<{ sections: any[] }>('/api/admin/cms', { authScope: 'staff' });
        setCmsSections(cmsRes.sections);
      }
      if (can('notifications_manage')) {
        const nRes = await apiFetch<{ logs: any[] }>('/api/admin/notifications', { authScope: 'staff' });
        setNotifLogs(nRes.logs);
      }
      if (can('staff_manage')) {
        const sRes = await apiFetch<{ staff: any[]; roles: Record<string, string> }>('/api/admin/staff', { authScope: 'staff' });
        setStaffList(sRes.staff);
        setRoleLabels(sRes.roles);
      }
      if (can('audit_read')) {
        const aRes = await apiFetch<{ logs: any[] }>('/api/admin/audit-logs', { authScope: 'staff' });
        setAuditLogs(aRes.logs);
      }
      const satuRes = await apiFetch<any>('/api/admin/integrations/satu-status', { authScope: 'staff' });
      setSatuStatus(satuRes);
      if (can('participants_read')) {
        const crRes = await apiFetch<{ changeRequests: ChangeRequestItem[] }>('/api/admin/change-requests', { authScope: 'staff' });
        setChangeRequests(crRes.changeRequests || []);
      }
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Gagal memuat data dashboard.');
    }
  };

  useEffect(() => {
    if (staff) loadWorkspaceData();
  }, [staff, selectedProgramId, filterStatus, filterProvince]);

  const handleBootstrap = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; staff: StaffProfile }>('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password }),
      });
      setStaffToken(res.token);
      setStaff(res.staff);
      setAuthState({ needsBootstrap: false, envPasscodeConfigured: false });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Gagal mengklaim Super Admin.');
    }
  };

  const handleStaffLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; staff: StaffProfile }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStaffToken(res.token);
      setStaff(res.staff);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login gagal.');
    }
  };

  const openRegDetail = async (regId: number) => {
    const res = await apiFetch<any>(`/api/admin/registrations/${regId}`, { authScope: 'staff' });
    setDetailReg(res);
  };

  if (loadingAuth) {
    return <div className="max-w-md mx-auto py-20 text-center text-sm text-[#636675]">Memeriksa akses panitia...</div>;
  }

  if (!staff) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm">
          <div className="flex items-center gap-3">
            <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-10 h-10 object-contain" />
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#B8860B]">
                {authState?.needsBootstrap ? 'Inisialisasi Awal Sistem' : 'Dashboard Panitia & Admin'}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#1A1A24] mt-0.5">
                {authState?.needsBootstrap ? 'Klaim Akun Super Admin Pertama' : 'Masuk Console Panitia'}
              </h1>
            </div>
          </div>

          <p className="text-xs text-[#4B4E5C] leading-relaxed">
            {authState?.needsBootstrap
              ? 'Belum ada akun Super Admin terdaftar. Buat kredensial Super Admin pertama untuk mengaktifkan manajemen panitia dan 10 role RBAC.'
              : 'Akses terbatas bagi panitia DPBI sesuai role dan cakupan program masing-masing.'}
          </p>

          {authError && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
              {authError}
            </div>
          )}

          <form onSubmit={authState?.needsBootstrap ? handleBootstrap : handleStaffLogin} className="space-y-4">
            {authState?.needsBootstrap && (
              <div>
                <label htmlFor="adminFullName" className="block text-xs font-semibold text-[#1A1A24] mb-1">
                  Nama Lengkap Super Admin
                </label>
                <input
                  id="adminFullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl"
                />
              </div>
            )}

            <div>
              <label htmlFor="adminEmail" className="block text-xs font-semibold text-[#1A1A24] mb-1">
                Email Resmi Panitia
              </label>
              <input
                id="adminEmail"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@dutapelajarberbudaya.web.id"
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl"
              />
            </div>

            <div>
              <label htmlFor="adminPassword" className="block text-xs font-semibold text-[#1A1A24] mb-1">
                Kata Sandi {authState?.needsBootstrap ? '(min. 8 karakter)' : ''}
              </label>
              <input
                id="adminPassword"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-[#E4E6EC] rounded-xl"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 text-sm font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl transition-colors cursor-pointer"
            >
              {authState?.needsBootstrap ? 'Klaim & Aktifkan Super Admin' : 'Masuk Dashboard Panitia'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const activeProg = programs.find((p) => p.id === selectedProgramId) || programs[0];

  const navGroups: Array<{
    group: string;
    items: Array<{ id: AdminTab; label: string; icon: any; show: boolean }>;
  }> = [
    {
      group: 'DASHBOARD',
      items: [{ id: 'overview', label: 'Ringkasan Utama', icon: LayoutDashboard, show: can('overview') }],
    },
    {
      group: 'PENDAFTARAN',
      items: [
        { id: 'programs', label: 'Program & Batch', icon: FolderKanban, show: can('programs_manage') },
        { id: 'form_builder', label: 'Form Builder', icon: ListChecks, show: can('form_builder') },
        { id: 'verifikasi', label: 'Pendaftar & Berkas', icon: ClipboardCheck, show: can('participants_read') },
        { id: 'change_requests', label: 'Koreksi Data', icon: FileCheck2, show: can('participants_read') },
      ],
    },
    {
      group: 'SELEKSI',
      items: [
        { id: 'cbt', label: 'CBT Eksternal & Skor', icon: Activity, show: can('cbt_manage') },
        { id: 'video', label: 'Video & Rubrik', icon: Video, show: can('video_review') || can('video_score') },
        { id: 'finalisasi', label: 'Akumulasi & Finalisasi', icon: Award, show: can('scores_finalize') },
      ],
    },
    {
      group: 'KOMUNIKASI',
      items: [
        { id: 'live_chat', label: 'Live Chat Bantuan', icon: Headset, show: can('aspirations_manage') },
        { id: 'pengumuman', label: 'Pengumuman & Hasil', icon: Megaphone, show: can('announcements_manage') || can('result_publication') },
        { id: 'whatsapp', label: 'Grup WhatsApp', icon: MessageCircle, show: can('whatsapp_manage') },
        { id: 'notifikasi', label: 'Antrean Notifikasi', icon: Bell, show: can('notifications_manage') },
        { id: 'aspirasi', label: 'Aspirasi Publik', icon: MessageSquare, show: can('aspirations_manage') },
      ],
    },
    {
      group: 'WEBSITE CMS',
      items: [
        { id: 'cms_konten', label: 'Konten & Artikel', icon: FileEdit, show: can('cms_manage') },
        { id: 'cms_program', label: 'Program & Testimoni', icon: Sparkles, show: can('cms_manage') },
        { id: 'media_library', label: 'Media Library', icon: ImageIcon, show: can('media_manage') },
        { id: 'galeri', label: 'Galeri Kegiatan', icon: Images, show: can('gallery_manage') },
        { id: 'identitas', label: 'Identitas Website', icon: Palette, show: can('cms_manage') },
      ],
    },
    {
      group: 'LAPORAN',
      items: [{ id: 'laporan', label: 'Laporan & Ekspor', icon: FileSpreadsheet, show: can('export_reports') }],
    },
    {
      group: 'SISTEM',
      items: [
        { id: 'staff_roles', label: 'Role & Panitia', icon: Shield, show: can('overview') },
        { id: 'integrasi_satu', label: 'Integrasi SATU DPBI', icon: Link2, show: can('overview') },
        { id: 'system_settings', label: 'Pengaturan Sistem', icon: Settings, show: can('integrations_manage') },
        { id: 'backup_audit', label: 'Backup & Audit Log', icon: Database, show: can('backup_manage') || can('audit_read') },
      ],
    },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Grouped Sidebar */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="bg-[#1A1A24] text-white rounded-2xl p-5 space-y-2 border-b-4 border-[#D4A017] shadow-sm">
            <div className="flex items-center gap-2.5 pb-2 border-b border-white/10">
              <img src="/assets/dpbi/dpbi-logo.png" alt="Logo DPBI" className="w-8 h-8 object-contain" />
              <p className="text-[11px] uppercase tracking-widest text-[#F5D98F] font-semibold">{staff.roleLabel}</p>
            </div>
            <p className="text-base font-bold pt-1">{staff.fullName}</p>
            <p className="text-xs text-[#D8DAE3] truncate">{staff.email}</p>
            <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2">
              <select
                aria-label="Pilih Program Aktif"
                value={selectedProgramId}
                onChange={(e) => setSelectedProgramId(Number(e.target.value))}
                className="text-xs bg-[#262635] text-white border border-white/20 rounded-lg px-2 py-1.5 max-w-[175px]"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.batchName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
                  setStaffToken(null);
                  setStaff(null);
                }}
                className="inline-flex items-center gap-1 text-xs text-[#F5D98F] hover:underline cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Keluar
              </button>
            </div>
          </div>

          <nav aria-label="Menu Admin" className="bg-white border border-[#E4E6EC] rounded-2xl p-3 space-y-4 shadow-sm overflow-x-auto">
            {navGroups.map((g) => {
              const visibleItems = g.items.filter((i) => i.show);
              if (visibleItems.length === 0) return null;
              return (
                <div key={g.group} className="space-y-1">
                  <p className="px-3 text-[10px] font-bold tracking-[0.16em] text-[#B8860B] uppercase">{g.group}</p>
                  <div className="flex lg:flex-col gap-1">
                    {visibleItems.map((item) => {
                      const Icon = item.icon;
                      const active = tab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setTab(item.id);
                            if (item.id !== 'verifikasi') setDetailReg(null);
                          }}
                          className={`flex items-center gap-2.5 px-3 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            active ? 'bg-[#1A1A24] text-white' : 'text-[#4B4E5C] hover:bg-[#FDFBF7]'
                          }`}
                        >
                          <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#F5D98F]' : ''}`} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>
        </aside>

        {/* Main Workspace */}
        <div className="lg:col-span-9 space-y-6">
          {actionMsg && (
            <div className="p-3.5 bg-[#FDF5E6] border border-[#D4A017]/60 rounded-xl text-xs font-semibold text-[#1A1A24] flex items-center justify-between">
              <span>{actionMsg}</span>
              <button type="button" onClick={() => setActionMsg(null)} className="text-[#6E4F2A] hover:underline cursor-pointer">
                Tutup
              </button>
            </div>
          )}

          {/* OVERVIEW */}
          {tab === 'overview' && overviewData && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { label: 'Total Pendaftar', val: overviewData.counts.totalApplicants || 0 },
                  { label: 'Peserta Aktif', val: overviewData.counts.totalActive || 0 },
                  { label: 'Menunggu Verifikasi', val: overviewData.counts.pendingVerification || 0 },
                  { label: 'Perlu Perbaikan', val: overviewData.counts.needsRevision || 0 },
                  { label: 'Lolos Administrasi', val: overviewData.counts.passedAdmin || 0 },
                  { label: 'CBT Dinilai', val: overviewData.counts.completedCbt || 0 },
                  { label: 'Video Terkumpul', val: overviewData.counts.submittedVideo || 0 },
                  { label: 'Finalisasi Lulus', val: overviewData.counts.graduatedCount || 0 },
                ].map((k) => (
                  <div key={k.label} className="bg-white border border-[#E4E6EC] rounded-2xl p-4 shadow-sm">
                    <p className="text-xs text-[#636675]">{k.label}</p>
                    <p className="font-mono-num text-2xl font-bold text-[#1A1A24] mt-1">{k.val}</p>
                  </div>
                ))}
              </div>

              {/* SVG Analytics Charts */}
              {(() => {
                const funnel = [
                  { label: 'Pendaftar', val: overviewData.counts.totalApplicants || 0, color: '#1A1A24' },
                  { label: 'Menunggu Adm', val: overviewData.counts.pendingVerification || 0, color: '#B8860B' },
                  { label: 'Lolos Adm', val: overviewData.counts.passedAdmin || 0, color: '#D4A017' },
                  { label: 'CBT Dinilai', val: overviewData.counts.completedCbt || 0, color: '#6E4F2A' },
                  { label: 'Video Masuk', val: overviewData.counts.submittedVideo || 0, color: '#8A6436' },
                  { label: 'Lulus Final', val: overviewData.counts.graduatedCount || 0, color: '#15803D' },
                ];
                const maxFunnel = Math.max(1, ...funnel.map((f) => f.val));
                const topProvs = (overviewData.byProvince || []).slice(0, 6);
                const maxProv = Math.max(1, ...topProvs.map((p: any) => p.total || 0));
                return (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-[#E4E6EC] rounded-2xl p-5 shadow-sm space-y-3">
                      <h2 className="font-display text-lg font-bold text-[#1A1A24]">Grafik Corong Tahapan Seleksi</h2>
                      <svg viewBox="0 0 420 175" className="w-full h-44" role="img" aria-label="Grafik Corong Seleksi DPBI">
                        {funnel.map((item, idx) => {
                          const x = 14 + idx * 67;
                          const barH = Math.max(6, Math.round((item.val / maxFunnel) * 112));
                          const y = 132 - barH;
                          return (
                            <g key={item.label}>
                              <rect x={x} y={y} width={44} height={barH} rx={6} fill={item.color} />
                              <text x={x + 22} y={y - 6} textAnchor="middle" fontSize="11" fontWeight="700" fill="#1A1A24">
                                {item.val}
                              </text>
                              <text x={x + 22} y={152} textAnchor="middle" fontSize="9.5" fill="#4B4E5C">
                                {item.label}
                              </text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>

                    <div className="bg-white border border-[#E4E6EC] rounded-2xl p-5 shadow-sm space-y-3">
                      <h2 className="font-display text-lg font-bold text-[#1A1A24]">Grafik Top Provinsi Pendaftar</h2>
                      {topProvs.length === 0 ? (
                        <p className="text-xs text-[#636675]">Belum ada data pendaftaran.</p>
                      ) : (
                        <div className="space-y-2.5 text-xs">
                          {topProvs.map((row: any) => {
                            const pct = Math.max(4, Math.round(((row.total || 0) / maxProv) * 100));
                            return (
                              <div key={row.province} className="space-y-1">
                                <div className="flex justify-between font-medium text-[#1A1A24]">
                                  <span>{row.province}</span>
                                  <span className="font-mono-num text-[#636675]">
                                    {row.total} pendaftar ({row.lolos_admin} lolos adm)
                                  </span>
                                </div>
                                <div className="w-full h-2.5 bg-[#FDF5E6] rounded-full overflow-hidden">
                                  <div className="h-full bg-[#D4A017] rounded-full" style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E4E6EC] rounded-2xl p-5 shadow-sm">
                  <h2 className="font-display text-lg font-bold text-[#1A1A24] mb-3">Sebaran per Provinsi</h2>
                  <div className="divide-y divide-[#E4E6EC] max-h-64 overflow-y-auto text-xs">
                    {(overviewData.byProvince || []).map((row: any) => (
                      <div key={row.province} className="py-2 flex items-center justify-between">
                        <span className="font-medium text-[#1A1A24]">{row.province}</span>
                        <span className="font-mono-num text-[#4B4E5C]">
                          {row.total} pendaftar · {row.lolos_admin} lolos adm
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-[#E4E6EC] rounded-2xl p-5 shadow-sm">
                  <h2 className="font-display text-lg font-bold text-[#1A1A24] mb-3">Aktivitas Panitia Terbaru</h2>
                  <div className="divide-y divide-[#E4E6EC] max-h-64 overflow-y-auto text-xs">
                    {(overviewData.recentActivity || []).map((act: any) => (
                      <div key={act.id} className="py-2 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[#1A1A24]">{act.action}</p>
                          <p className="text-[#636675]">
                            {act.actor_name} ({act.actor_role})
                          </p>
                        </div>
                        <span className="font-mono-num text-[#636675] shrink-0">{act.created_at.slice(0, 16)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PROGRAMS & STAGES */}
          {tab === 'programs' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Buat Program / Batch Rekrutmen Baru</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Nama Program Baru"
                    value={newProgName}
                    onChange={(e) => setNewProgName(e.target.value)}
                    className="px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                  />
                  <input
                    type="text"
                    placeholder="Nama Batch (mis. Batch VI 2028)"
                    value={newProgBatch}
                    onChange={(e) => setNewProgBatch(e.target.value)}
                    className="px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      await apiFetch('/api/admin/programs', {
                        method: 'POST',
                        authScope: 'staff',
                        body: JSON.stringify({ name: newProgName, batchName: newProgBatch }),
                      });
                      setNewProgName('');
                      setNewProgBatch('');
                      setActionMsg('Program baru berhasil dibuat.');
                      loadWorkspaceData();
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] hover:bg-[#B8860B] hover:text-white rounded-xl cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Buat Program
                  </button>
                </div>
              </div>

              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Daftar Program &amp; Status</h2>
                <div className="divide-y divide-[#E4E6EC]">
                  {programs.map((p) => (
                    <div key={p.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="font-bold text-sm text-[#1A1A24]">{p.name}</p>
                        <p className="text-xs text-[#636675]">
                          {p.batchName} · Kuota {p.quota} · Bobot CBT {p.cbtWeight}% / Video {p.videoWeight}%
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Status ${p.name}`}
                          value={p.status}
                          onChange={async (e) => {
                            await apiFetch(`/api/admin/programs/${p.id}`, {
                              method: 'PATCH',
                              authScope: 'staff',
                              body: JSON.stringify({ status: e.target.value }),
                            });
                            setActionMsg('Status program diperbarui.');
                            loadWorkspaceData();
                          }}
                          className="text-xs border border-[#E4E6EC] rounded-xl px-2.5 py-1.5 bg-white"
                        >
                          <option value="segera_dibuka">Segera Dibuka</option>
                          <option value="dibuka">Dibuka</option>
                          <option value="ditutup">Ditutup</option>
                          <option value="dalam_seleksi">Dalam Seleksi</option>
                          <option value="pengumuman">Pengumuman</option>
                          <option value="selesai">Selesai</option>
                          <option value="diarsipkan">Diarsipkan</option>
                        </select>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/programs/${p.id}/duplicate`, {
                              method: 'POST',
                              authScope: 'staff',
                            });
                            setActionMsg('Program berhasil diduplikasi beserta formulir & syarat dokumennya.');
                            loadWorkspaceData();
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-[#E4E6EC] rounded-xl cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          Duplikasi
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* FORM BUILDER */}
          {tab === 'form_builder' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-6 shadow-sm">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Form Builder Dinamis</h2>
                <p className="text-xs text-[#4B4E5C] mt-1">
                  Kelola pertanyaan pendaftaran untuk {activeProg?.name}. Kolom inti identitas dilindungi agar tidak terhapus.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl p-4">
                <input
                  type="text"
                  placeholder="Label Pertanyaan Baru"
                  value={newFieldLabel}
                  onChange={(e) => setNewFieldLabel(e.target.value)}
                  className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                />
                <select
                  value={newFieldType}
                  onChange={(e) => setNewFieldType(e.target.value)}
                  className="px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                >
                  <option value="text">Isian Pendek</option>
                  <option value="textarea">Isian Panjang</option>
                  <option value="select">Dropdown</option>
                  <option value="radio">Pilihan Tunggal</option>
                  <option value="checkbox">Persetujuan</option>
                </select>
                <select
                  value={newFieldStep}
                  onChange={(e) => setNewFieldStep(Number(e.target.value))}
                  className="px-3 py-2 text-sm bg-white border border-[#E4E6EC] rounded-xl"
                >
                  {[1, 2, 3, 4, 5].map((s) => (
                    <option key={s} value={s}>
                      Langkah {s}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    if (!newFieldLabel.trim()) return;
                    await apiFetch(`/api/admin/programs/${selectedProgramId}/form-fields`, {
                      method: 'POST',
                      authScope: 'staff',
                      body: JSON.stringify({
                        label: newFieldLabel,
                        fieldKey: newFieldLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 32),
                        fieldType: newFieldType,
                        stepNumber: newFieldStep,
                        isRequired: false,
                        options: newFieldType === 'select' || newFieldType === 'radio' ? ['Opsi A', 'Opsi B'] : [],
                      }),
                    });
                    setNewFieldLabel('');
                    setActionMsg('Kolom pertanyaan baru ditambahkan ke formulir.');
                    loadWorkspaceData();
                  }}
                  className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                >
                  Tambah
                </button>
              </div>

              <div className="divide-y divide-[#E4E6EC]">
                {formFields.map((f) => (
                  <div key={f.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-bold text-[#1A1A24]">
                        Langkah {f.stepNumber} · {f.label}
                      </p>
                      <p className="text-[#636675]">
                        Key: <span className="font-mono-num">{f.fieldKey}</span> · Tipe: {f.fieldType} ·{' '}
                        {f.isRequired ? 'Wajib' : 'Opsional'}
                        {f.condition ? ` · Conditional (${f.condition.fieldKey} = ${f.condition.value})` : ''}
                      </p>
                    </div>
                    {!f.isCoreIdentity && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/form-fields/${f.id}`, { method: 'DELETE', authScope: 'staff' });
                          loadWorkspaceData();
                        }}
                        className="text-red-700 font-semibold hover:underline cursor-pointer"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* DOKUMEN & VERIFIKASI ADMINISTRASI */}
          {tab === 'verifikasi' && detailReg && (
            <AdminParticipantDetail
              detail={detailReg}
              canReviewDocs={can('documents_review')}
              canManageReg={can('registration_manage')}
              onBack={() => setDetailReg(null)}
              onRefresh={async () => {
                await openRegDetail(detailReg.registration.id);
                await loadWorkspaceData();
              }}
              onAction={setActionMsg}
              onOpenSupportChat={(convId) => {
                setSelectedChatConvId(convId);
                setTab('live_chat');
              }}
            />
          )}

          {tab === 'verifikasi' && !detailReg && (
            <div className="space-y-6">
              {can('documents_config') && (
                <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                  <h2 className="font-display text-lg font-bold text-[#1A1A24]">Manajemen Jenis Dokumen Persyaratan (Dinamis)</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 bg-[#FDFBF7] p-4 rounded-xl border border-[#E4E6EC]">
                    <input
                      type="text"
                      placeholder="Nama Jenis Dokumen"
                      value={newDocName}
                      onChange={(e) => setNewDocName(e.target.value)}
                      className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
                    />
                    <input
                      type="text"
                      placeholder="Format (pdf,jpg,png)"
                      value={newDocFormats}
                      onChange={(e) => setNewDocFormats(e.target.value)}
                      className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
                    />
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={newDocMaxMb}
                      onChange={(e) => setNewDocMaxMb(Number(e.target.value))}
                      className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
                    />
                    <label className="flex items-center gap-1.5 text-xs text-[#1A1A24]">
                      <input
                        type="checkbox"
                        checked={newDocRequired}
                        onChange={(e) => setNewDocRequired(e.target.checked)}
                      />
                      Wajib
                    </label>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!newDocName.trim()) return;
                        await apiFetch(`/api/admin/programs/${selectedProgramId}/document-requirements`, {
                          method: 'POST',
                          authScope: 'staff',
                          body: JSON.stringify({
                            name: newDocName,
                            isRequired: newDocRequired,
                            allowedFormats: newDocFormats.split(',').map((s) => s.trim().toLowerCase()),
                            maxSizeMb: newDocMaxMb,
                          }),
                        });
                        setNewDocName('');
                        setActionMsg('Jenis dokumen persyaratan ditambahkan.');
                        loadWorkspaceData();
                      }}
                      className="px-3 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                    >
                      Tambah
                    </button>
                  </div>
                  <div className="divide-y divide-[#E4E6EC] text-xs">
                    {docReqs.map((d) => (
                      <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <span className="font-bold text-[#1A1A24]">{d.name}</span>
                          <span className="text-[#636675] ml-2">
                            ({d.isRequired ? 'Wajib' : 'Opsional'} · {d.allowedFormats.join(', ').toUpperCase()} · Maks {d.maxSizeMb} MB)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/document-requirements/${d.id}`, {
                              method: 'DELETE',
                              authScope: 'staff',
                            });
                            loadWorkspaceData();
                          }}
                          className="text-red-700 font-semibold cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Verification Table */}
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-xl font-bold text-[#1A1A24]">Verifikasi Peserta &amp; Administrasi</h2>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      placeholder="Cari nama / no. reg..."
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && loadWorkspaceData()}
                      className="px-3 py-1.5 text-xs border border-[#E4E6EC] rounded-xl"
                    />
                    <select
                      aria-label="Filter Provinsi"
                      value={filterProvince}
                      onChange={(e) => setFilterProvince(e.target.value)}
                      className="px-3 py-1.5 text-xs border border-[#E4E6EC] rounded-xl bg-white"
                    >
                      <option value="">Semua Provinsi</option>
                      {Array.from(new Set(registrations.map((r) => r.province))).map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter Status"
                      value={filterStatus}
                      onChange={(e) => setFilterStatus(e.target.value)}
                      className="px-3 py-1.5 text-xs border border-[#E4E6EC] rounded-xl bg-white"
                    >
                      <option value="">Semua Status</option>
                      <option value="draft">Draft</option>
                      <option value="menunggu_verifikasi">Menunggu Verifikasi</option>
                      <option value="perlu_perbaikan">Perlu Perbaikan</option>
                      <option value="lolos">Lolos Administrasi</option>
                      <option value="tidak_lolos">Tidak Lolos</option>
                    </select>
                    <button
                      type="button"
                      onClick={loadWorkspaceData}
                      className="px-3.5 py-1.5 text-xs font-bold bg-[#1A1A24] text-white rounded-xl cursor-pointer"
                    >
                      Filter
                    </button>
                  </div>
                </div>

                {can('documents_review') && selectedBulkIds.length > 0 && (
                  <div className="p-3 bg-[#FDF5E6] border border-[#D4A017] rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-[#1A1A24]">{selectedBulkIds.length} peserta dipilih untuk verifikasi massal.</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setBulkConfirmMode('lolos')}
                        className="px-3 py-1.5 font-bold text-white bg-emerald-700 rounded-lg cursor-pointer"
                      >
                        Setujui Massal
                      </button>
                      <button
                        type="button"
                        onClick={() => setBulkConfirmMode('tidak_lolos')}
                        className="px-3 py-1.5 font-bold text-white bg-red-700 rounded-lg cursor-pointer"
                      >
                        Tolak Massal
                      </button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E4E6EC] text-left text-[#636675] uppercase">
                        <th className="py-2.5 pr-2">Pilih</th>
                        <th className="py-2.5 px-2">No. Registrasi</th>
                        <th className="py-2.5 px-2">Nama &amp; Sekolah</th>
                        <th className="py-2.5 px-2">Provinsi</th>
                        <th className="py-2.5 px-2">Berkas</th>
                        <th className="py-2.5 px-2">Status Adm</th>
                        <th className="py-2.5 pl-2 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E6EC]">
                      {registrations.map((r) => (
                        <tr key={r.id} className="hover:bg-[#FDFBF7]">
                          <td className="py-3 pr-2">
                            <input
                              type="checkbox"
                              checked={selectedBulkIds.includes(r.id)}
                              onChange={(e) =>
                                setSelectedBulkIds((prev) =>
                                  e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)
                                )
                              }
                            />
                          </td>
                          <td className="py-3 px-2 font-mono-num font-semibold text-[#1A1A24]">
                            <span>{r.registration_number}</span>
                            {r.duplicate_warning_count > 0 && (
                              <span
                                title={`${r.duplicate_warning_count} indikasi pendaftaran ganda`}
                                className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold"
                              >
                                <AlertTriangle className="w-3 h-3" />
                                Duplikat ({r.duplicate_warning_count})
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-2">
                            <p className="font-semibold text-[#1A1A24]">{r.full_name}</p>
                            <p className="text-[#636675]">{r.school_or_institution}</p>
                          </td>
                          <td className="py-3 px-2 text-[#4B4E5C]">{r.province}</td>
                          <td className="py-3 px-2 font-mono-num">{r.uploaded_doc_count} file</td>
                          <td className="py-3 px-2 font-semibold text-[#1A1A24]">{r.admin_status}</td>
                          <td className="py-3 pl-2 text-right">
                            <button
                              type="button"
                              onClick={() => openRegDetail(r.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-[#1A1A24] border border-[#E4E6EC] rounded-xl hover:bg-white cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Periksa Detail
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* PERMOHONAN KOREKSI DATA (CHANGE REQUESTS) */}
          {tab === 'change_requests' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Permohonan Koreksi Data Peserta</h2>
                <p className="text-xs text-[#636675]">
                  Tinjau permintaan perbaikan biodata yang diajukan peserta setelah formulir terkunci.
                </p>
              </div>
              {changeRequests.length === 0 ? (
                <p className="text-xs text-[#636675]">Belum ada permohonan koreksi data dari peserta.</p>
              ) : (
                <div className="space-y-3 text-xs">
                  {changeRequests.map((cr) => (
                    <div key={cr.id} className="p-4 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono-num font-bold text-[#B8860B]">{cr.registrationNumber}</span>
                          <span className="font-bold text-[#1A1A24] ml-2">{cr.participantName}</span>
                          <span className="ml-2 text-[#636675]">· Kolom: {cr.fieldKey}</span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded font-bold uppercase ${
                            cr.status === 'disetujui'
                              ? 'bg-emerald-50 text-emerald-800'
                              : cr.status === 'ditolak'
                                ? 'bg-red-50 text-red-800'
                                : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {cr.status}
                        </span>
                      </div>
                      <p className="text-[#4B4E5C]">
                        Nilai Sebelumnya: <span className="line-through">{cr.currentValue || '-'}</span> → Diminta Menjadi:{' '}
                        <strong className="text-[#1A1A24]">{cr.requestedValue}</strong>
                      </p>
                      <p className="text-[#636675]">Alasan Peserta: {cr.reason}</p>
                      {cr.status === 'menunggu' && can('registration_manage') && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/change-requests/${cr.id}/resolve`, {
                                method: 'POST',
                                authScope: 'staff',
                                body: JSON.stringify({ status: 'disetujui', adminNote: 'Disetujui sesuai data pendukung.' }),
                              });
                              setActionMsg(`Koreksi data ${cr.registrationNumber} disetujui.`);
                              loadWorkspaceData();
                            }}
                            className="px-3 py-1.5 bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Setujui &amp; Perbarui Data
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/change-requests/${cr.id}/resolve`, {
                                method: 'POST',
                                authScope: 'staff',
                                body: JSON.stringify({ status: 'ditolak', adminNote: 'Data belum sesuai bukti identitas resmi.' }),
                              });
                              setActionMsg(`Koreksi data ${cr.registrationNumber} ditolak.`);
                              loadWorkspaceData();
                            }}
                            className="px-3 py-1.5 bg-red-700 text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Tolak
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* CBT EKSTERNAL */}
          {tab === 'cbt' && (
            <div className="space-y-6">
              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pengaturan Tautan CBT Eksternal</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Tautan Website CBT Eksternal</label>
                    <input
                      type="url"
                      value={cbtUrlEdit}
                      onChange={(e) => setCbtUrlEdit(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#1A1A24] mb-1">Catatan Akses Ujian Peserta</label>
                    <input
                      type="text"
                      value={cbtNotesEdit}
                      onChange={(e) => setCbtNotesEdit(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const cbtStage = stages.find((s) => s.stageKey === 'cbt');
                    if (!cbtStage) return;
                    await apiFetch(`/api/admin/stages/${cbtStage.id}`, {
                      method: 'PATCH',
                      authScope: 'staff',
                      body: JSON.stringify({ externalUrl: cbtUrlEdit, externalAccessNotes: cbtNotesEdit }),
                    });
                    setActionMsg('Konfigurasi CBT eksternal diperbarui.');
                    loadWorkspaceData();
                  }}
                  className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                >
                  Simpan Tautan CBT
                </button>
              </div>

              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pencatatan &amp; Impor Nilai CBT</h2>
                    <p className="text-xs text-[#636675]">Hanya peserta berstatus Lolos Administrasi yang dapat dicatat nilainya.</p>
                  </div>
                  <label className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer">
                    Impor CSV / XLSX Nilai CBT
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      className="sr-only"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const fd = new FormData();
                        fd.append('file', f);
                        const res = await apiFetch<any>('/api/admin/cbt/import', {
                          method: 'POST',
                          authScope: 'staff',
                          body: fd,
                        });
                        setActionMsg(`Impor selesai: ${res.importedCount} nilai dicatat.`);
                        loadWorkspaceData();
                      }}
                    />
                  </label>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[#E4E6EC] text-left text-[#636675] uppercase">
                        <th className="py-2">No. Registrasi</th>
                        <th className="py-2">Nama Peserta</th>
                        <th className="py-2">Status CBT</th>
                        <th className="py-2">Nilai (0–100)</th>
                        <th className="py-2 text-right">Simpan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4E6EC]">
                      {registrations
                        .filter((r) => r.admin_status === 'lolos')
                        .map((r) => (
                          <CbtRowEditor
                            key={r.id}
                            reg={r}
                            onSave={async (score, passed, note) => {
                              await apiFetch(`/api/admin/cbt/${r.id}`, {
                                method: 'POST',
                                authScope: 'staff',
                                body: JSON.stringify({
                                  participationStatus: 'selesai_dinilai',
                                  score,
                                  passed,
                                  officialNote: note,
                                }),
                              });
                              setActionMsg(`Nilai CBT ${r.registration_number} tersimpan ke audit log.`);
                              loadWorkspaceData();
                            }}
                          />
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* VIDEO PROFIL & RUBRIK */}
          {tab === 'video' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Pemeriksaan Video Profil, Instagram Collab &amp; Penilaian</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E6EC] text-left text-[#636675] uppercase">
                      <th className="py-2">No. Registrasi</th>
                      <th className="py-2">Nama</th>
                      <th className="py-2">Instagram &amp; Video</th>
                      <th className="py-2">Status</th>
                      <th className="py-2">Nilai Rubrik</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6EC]">
                    {registrations
                      .filter((r) => r.admin_status === 'lolos')
                      .map((r) => (
                        <tr key={r.id}>
                          <td className="py-3 font-mono-num font-semibold text-[#1A1A24]">{r.registration_number}</td>
                          <td className="py-3">{r.full_name}</td>
                          <td className="py-3 space-y-1">
                            {r.instagram_post_url ? (
                              <a
                                href={r.instagram_post_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[#1A1A24] underline block"
                              >
                                Link Postingan IG
                              </a>
                            ) : (
                              <span className="text-[#636675]">Belum kirim</span>
                            )}
                            {r.collab_proof_filename && (
                              <button
                                type="button"
                                onClick={() =>
                                  downloadWithAuth(`/api/admin/video/${r.id}/file/proof`, r.collab_proof_filename, 'staff')
                                }
                                className="text-[#B8860B] underline cursor-pointer block"
                              >
                                Lihat Bukti Collab
                              </button>
                            )}
                          </td>
                          <td className="py-3 font-semibold">{r.video_status}</td>
                          <td className="py-3 font-mono-num font-bold">{r.final_video_score ?? '-'}</td>
                          <td className="py-3 text-right space-x-2">
                            {can('video_review') && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/video/${r.id}/review`, {
                                    method: 'POST',
                                    authScope: 'staff',
                                    body: JSON.stringify({ submissionStatus: 'diterima', reviewerNote: 'Collab & konten terverifikasi.' }),
                                  });
                                  setActionMsg(`Video ${r.registration_number} diterima.`);
                                  loadWorkspaceData();
                                }}
                                className="px-2.5 py-1 text-xs font-semibold text-emerald-800 border border-emerald-200 rounded-lg cursor-pointer"
                              >
                                Terima
                              </button>
                            )}
                            {can('video_score') && (
                              <button
                                type="button"
                                onClick={() => {
                                  const initScores: Record<string, number> = {};
                                  rubricCriteria.forEach((c) => {
                                    initScores[c.criterion_key] = 85;
                                  });
                                  setRubricInputs(initScores);
                                  setScoringReg(r);
                                }}
                                className="px-2.5 py-1 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-lg cursor-pointer"
                              >
                                Nilai Rubrik
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* AKUMULASI & FINALISASI */}
          {tab === 'finalisasi' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1A1A24]">Akumulasi Nilai &amp; Finalisasi Kelulusan</h2>
                  <p className="text-xs text-[#4B4E5C] mt-1">
                    Bobot saat ini: CBT {activeProg?.cbtWeight}% · Video Profil {activeProg?.videoWeight}%. Peringkat bersifat sementara; keputusan kelulusan wajib ditetapkan secara manual.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/admin/programs/${selectedProgramId}/recalculate-ranking`, {
                      method: 'POST',
                      authScope: 'staff',
                    });
                    setActionMsg('Akumulasi berbobot dan peringkat sementara diperbarui.');
                    loadWorkspaceData();
                  }}
                  className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                >
                  Hitung Ulang Akumulasi
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#E4E6EC] text-left text-[#636675] uppercase">
                      <th className="py-2">Rank</th>
                      <th className="py-2">No. Reg &amp; Nama</th>
                      <th className="py-2 text-right">CBT</th>
                      <th className="py-2 text-right">Video</th>
                      <th className="py-2 text-right">Total</th>
                      <th className="py-2">Keputusan Final</th>
                      <th className="py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E6EC]">
                    {registrations
                      .filter((r) => r.admin_status === 'lolos')
                      .map((r) => (
                        <tr key={r.id}>
                          <td className="py-3 font-mono-num font-bold">#{r.rank_order ?? '-'}</td>
                          <td className="py-3">
                            <p className="font-mono-num font-semibold text-[#1A1A24]">{r.registration_number}</p>
                            <p className="text-[#4B4E5C]">
                              {r.full_name} · {r.province}
                            </p>
                          </td>
                          <td className="py-3 text-right font-mono-num">{r.final_cbt_score ?? '-'}</td>
                          <td className="py-3 text-right font-mono-num">{r.final_video_score ?? '-'}</td>
                          <td className="py-3 text-right font-mono-num font-bold text-[#1A1A24]">{r.total_score ?? '-'}</td>
                          <td className="py-3 font-bold uppercase">{r.final_decision}</td>
                          <td className="py-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                setFinalizeReg(r);
                                setFinalDecisionInput(r.final_decision === 'tidak_lulus' ? 'tidak_lulus' : 'lulus');
                                setFinalPublicNote(r.public_note || '');
                                setFinalCertCode(r.certificate_code || `SK-${r.registration_number}`);
                              }}
                              className="px-3 py-1.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                            >
                              Tetapkan Hasil
                            </button>
                            {r.final_decision === 'lulus' && can('personalia_sync') && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/admin/results/${r.id}/sync-personalia`, {
                                      method: 'POST',
                                      authScope: 'staff',
                                    });
                                    setActionMsg(`Berhasil diajukan ke antrean Personalia SATU DPBI.`);
                                    loadWorkspaceData();
                                  } catch (err) {
                                    setActionMsg(err instanceof Error ? err.message : 'Sinkronisasi gagal.');
                                  }
                                }}
                                className="px-2.5 py-1.5 text-xs font-semibold border border-[#E4E6EC] rounded-xl cursor-pointer"
                              >
                                {r.synced_personalia_at ? 'Tersinkron' : 'Ajukan ke SATU'}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* PENGUMUMAN & PUBLIKASI HASIL */}
          {tab === 'pengumuman' && activeProg && (
            <div className="space-y-6">
              {can('result_publication') && (
                <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-xl font-bold text-[#1A1A24]">Kontrol Publikasi Halaman Kelulusan</h2>
                      <p className="text-xs text-[#4B4E5C] mt-0.5">
                        Atur pembukaan halaman /hasil-seleksi dan rincian nilai yang boleh dilihat peserta.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/programs/${activeProg.id}/publication`, {
                          method: 'PATCH',
                          authScope: 'staff',
                          body: JSON.stringify({
                            announcementPublished: !activeProg.announcementPublished,
                            publishScoresDetail: activeProg.publishScoresDetail,
                          }),
                        });
                        setActionMsg(
                          !activeProg.announcementPublished
                            ? 'Pengumuman kelulusan resmi DIBUKA!'
                            : 'Pengumuman kelulusan ditutup sementara.'
                        );
                        loadWorkspaceData();
                      }}
                      className={`px-5 py-2.5 text-xs font-bold rounded-xl cursor-pointer ${
                        activeProg.announcementPublished ? 'bg-emerald-700 text-white' : 'bg-[#1A1A24] text-white'
                      }`}
                    >
                      {activeProg.announcementPublished ? 'Status: TERBIT (Klik untuk Tutup)' : 'Terbitkan Pengumuman Kelulusan'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E4E6EC] text-xs">
                    {[
                      ['showAdminStatus', 'Status Administrasi'],
                      ['showCbtScore', 'Nilai CBT'],
                      ['showVideoScore', 'Nilai Video Profil'],
                      ['showWeightedBreakdown', 'Bobot & Nilai Berbobot'],
                      ['showTotalScore', 'Total Akumulasi'],
                      ['showRank', 'Peringkat Akhir'],
                      ['showPublicNote', 'Catatan Resmi'],
                      ['allowDownloadProof', 'Unduh Bukti PDF'],
                    ].map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 p-2.5 bg-[#FDFBF7] border border-[#E4E6EC] rounded-xl cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(activeProg.publishScoresDetail?.[key])}
                          onChange={async (e) => {
                            const updated = { ...activeProg.publishScoresDetail, [key]: e.target.checked };
                            await apiFetch(`/api/admin/programs/${activeProg.id}/publication`, {
                              method: 'PATCH',
                              authScope: 'staff',
                              body: JSON.stringify({ publishScoresDetail: updated }),
                            });
                            loadWorkspaceData();
                          }}
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Buat Pengumuman Baru</h2>
                <div className="space-y-3">
                  <input
                    type="text"
                    placeholder="Judul Pengumuman"
                    value={newAnnTitle}
                    onChange={(e) => setNewAnnTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                  />
                  <textarea
                    rows={3}
                    placeholder="Isi Pengumuman Resmi..."
                    value={newAnnContent}
                    onChange={(e) => setNewAnnContent(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
                  />
                  <div className="flex items-center gap-3">
                    <select
                      value={newAnnAudience}
                      onChange={(e) => setNewAnnAudience(e.target.value)}
                      className="px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl bg-white"
                    >
                      <option value="publik">Publik &amp; Semua Peserta</option>
                      <option value="peserta_aktif">Khusus Peserta Aktif (Lolos Adm)</option>
                    </select>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!newAnnTitle.trim() || !newAnnContent.trim()) return;
                        await apiFetch('/api/admin/announcements', {
                          method: 'POST',
                          authScope: 'staff',
                          body: JSON.stringify({
                            programId: selectedProgramId,
                            title: newAnnTitle,
                            content: newAnnContent,
                            audience: newAnnAudience,
                          }),
                        });
                        setNewAnnTitle('');
                        setNewAnnContent('');
                        setActionMsg('Pengumuman diterbitkan.');
                        loadWorkspaceData();
                      }}
                      className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                    >
                      Publikasikan Pengumuman
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-[#E4E6EC] pt-4">
                  {announcements.map((a) => (
                    <div key={a.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-bold text-[#1A1A24]">{a.title}</p>
                        <p className="text-[#636675]">
                          Target: {a.audience} · {a.published_at?.slice(0, 10)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/announcements/${a.id}`, { method: 'DELETE', authScope: 'staff' });
                          loadWorkspaceData();
                        }}
                        className="text-red-700 font-semibold cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* WHATSAPP */}
          {tab === 'whatsapp' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Manajemen Grup WhatsApp Resmi</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#FDFBF7] p-4 rounded-xl border border-[#E4E6EC]">
                <input
                  type="text"
                  placeholder="Nama Grup WhatsApp"
                  value={newWaTitle}
                  onChange={(e) => setNewWaTitle(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
                />
                <input
                  type="url"
                  placeholder="https://chat.whatsapp.com/..."
                  value={newWaUrl}
                  onChange={(e) => setNewWaUrl(e.target.value)}
                  className="px-3 py-2 text-xs bg-white border border-[#E4E6EC] rounded-xl"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newWaTitle.trim() || !newWaUrl.trim()) return;
                    await apiFetch('/api/admin/whatsapp-groups', {
                      method: 'POST',
                      authScope: 'staff',
                      body: JSON.stringify({ programId: selectedProgramId, title: newWaTitle, inviteUrl: newWaUrl }),
                    });
                    setNewWaTitle('');
                    setNewWaUrl('');
                    setActionMsg('Tautan grup WhatsApp ditambahkan.');
                    loadWorkspaceData();
                  }}
                  className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
                >
                  Tambah Grup
                </button>
              </div>
              <div className="divide-y divide-[#E4E6EC] text-xs">
                {waGroups.map((g) => (
                  <div key={g.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-bold text-[#1A1A24]">{g.title}</p>
                      <p className="text-[#636675] font-mono-num">{g.invite_url}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/whatsapp-groups/${g.id}`, {
                          method: 'PATCH',
                          authScope: 'staff',
                          body: JSON.stringify({ isActive: !g.is_active }),
                        });
                        loadWorkspaceData();
                      }}
                      className={`px-3 py-1.5 font-semibold rounded-xl cursor-pointer ${
                        g.is_active ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-[#FDFBF7] text-[#636675] border border-[#E4E6EC]'
                      }`}
                    >
                      {g.is_active ? 'Aktif (Nonaktifkan)' : 'Nonaktif (Aktifkan)'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ANTREAN NOTIFIKASI */}
          {tab === 'notifikasi' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-4 shadow-sm">
              <h2 className="font-display text-xl font-bold text-[#1A1A24]">Riwayat &amp; Antrean Notifikasi Email / In-App</h2>
              <div className="divide-y divide-[#E4E6EC] text-xs max-h-96 overflow-y-auto">
                {notifLogs.map((n) => (
                  <div key={n.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-[#1A1A24]">
                        [{n.channel}] {n.title}
                      </p>
                      <p className="text-[#636675]">
                        {n.email} · Status: <strong>{n.status}</strong> {n.error_detail ? `(${n.error_detail})` : ''}
                      </p>
                    </div>
                    {n.channel === 'email' && n.status !== 'sent' && (
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await apiFetch<any>(`/api/admin/notifications/${n.id}/retry`, {
                            method: 'POST',
                            authScope: 'staff',
                          });
                          setActionMsg(`Status kirim ulang: ${r.status}${r.errorDetail ? ' — ' + r.errorDetail : ''}`);
                          loadWorkspaceData();
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#E4E6EC] rounded-lg cursor-pointer shrink-0"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Retry
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* LIVE CHAT & ASPIRASI */}
          {tab === 'live_chat' && (
            <AdminSupportPanel initialConversationId={selectedChatConvId} onAction={setActionMsg} />
          )}
          {tab === 'aspirasi' && <AspirationsPanel onAction={setActionMsg} />}

          {/* WEBSITE CMS GROUP */}
          {tab === 'cms_konten' && (
            <CmsContentArticlesPanel cmsSections={cmsSections} onRefresh={loadWorkspaceData} onAction={setActionMsg} />
          )}
          {tab === 'cms_program' && (
            <div className="space-y-6">
              <FeaturedProgramsCmsPanel onAction={setActionMsg} />
              <TestimonialsCmsPanel onAction={setActionMsg} />
            </div>
          )}
          {tab === 'media_library' && <MediaLibraryPanel onAction={setActionMsg} canManage={can('media_manage')} />}
          {tab === 'galeri' && <GalleryManagerPanel onAction={setActionMsg} canManage={can('gallery_manage')} />}
          {tab === 'identitas' && <SiteIdentityPanel onAction={setActionMsg} />}

          {/* LAPORAN & EKSPOR */}
          {tab === 'laporan' && (
            <div className="bg-white border border-[#E4E6EC] rounded-2xl p-6 space-y-5 shadow-sm">
              <div>
                <h2 className="font-display text-xl font-bold text-[#1A1A24]">Laporan &amp; Ekspor Data Resmi</h2>
                <p className="text-xs text-[#4B4E5C] mt-1">
                  Unduh rekapitulasi peserta, administrasi, nilai CBT, video, akumulasi, dan kelulusan dalam format CSV, XLSX, atau PDF.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { format: 'csv', label: 'Ekspor CSV (.csv)' },
                  { format: 'xlsx', label: 'Ekspor Excel (.xlsx)' },
                  { format: 'pdf', label: 'Ekspor Laporan PDF (.pdf)' },
                ].map((opt) => (
                  <button
                    key={opt.format}
                    type="button"
                    onClick={() =>
                      downloadWithAuth(
                        `/api/admin/reports/export?programId=${selectedProgramId}&type=rekap&format=${opt.format}`,
                        `Laporan-DPBI.${opt.format}`,
                        'staff'
                      )
                    }
                    className="flex items-center justify-center gap-2 p-4 border border-[#E4E6EC] rounded-xl text-sm font-bold text-[#1A1A24] bg-[#FDFBF7] hover:bg-[#FDF5E6] cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-[#B8860B]" />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* SISTEM GROUP */}
          {tab === 'staff_roles' && (
            <StaffRolesPanel
              staffList={staffList}
              roleLabels={roleLabels}
              canManage={can('staff_manage')}
              onReload={loadWorkspaceData}
              onAction={setActionMsg}
            />
          )}
          {tab === 'integrasi_satu' && (
            <SatuIntegrationPanel satuStatus={satuStatus} canSync={can('personalia_sync')} onAction={setActionMsg} />
          )}
          {tab === 'system_settings' && <SystemSettingsPanel onAction={setActionMsg} />}
          {tab === 'backup_audit' && (
            <BackupAuditPanel
              auditLogs={auditLogs}
              canAudit={can('audit_read')}
              canBackup={can('backup_manage')}
              onAction={setActionMsg}
            />
          )}
        </div>
      </div>

      {/* BULK VERIFICATION CONFIRMATION MODAL */}
      {bulkConfirmMode && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-xl font-bold text-[#1A1A24]">Konfirmasi Verifikasi Massal</h3>
            <p className="text-xs text-[#4B4E5C]">
              Anda akan menetapkan status <strong>{bulkConfirmMode === 'lolos' ? 'Lolos Administrasi & Aktif' : 'Tidak Memenuhi Persyaratan'}</strong> untuk{' '}
              <strong>{selectedBulkIds.length} peserta</strong>. Semua perubahan tercatat dalam audit log.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setBulkConfirmMode(null)}
                className="px-4 py-2 text-xs font-semibold border border-[#E4E6EC] rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch('/api/admin/registrations/bulk-verify', {
                    method: 'POST',
                    authScope: 'staff',
                    body: JSON.stringify({
                      registrationIds: selectedBulkIds,
                      decision: bulkConfirmMode,
                    }),
                  });
                  setSelectedBulkIds([]);
                  setBulkConfirmMode(null);
                  setActionMsg('Verifikasi massal selesai diproses.');
                  loadWorkspaceData();
                }}
                className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
              >
                Ya, Proses Sekarang
              </button>
            </div>
          </div>
        </div>
      )}



      {/* VIDEO RUBRIC SCORING MODAL */}
      {scoringReg && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="font-display text-xl font-bold text-[#1A1A24]">
              Penilaian Rubrik Video · {scoringReg.registration_number}
            </h3>
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {rubricCriteria.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#1A1A24]">{c.title}</p>
                    <p className="text-[#636675]">
                      Bobot {c.weight_percent}% · Maks {c.max_score}
                    </p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    max={c.max_score}
                    value={rubricInputs[c.criterion_key] ?? 0}
                    onChange={(e) => setRubricInputs((prev) => ({ ...prev, [c.criterion_key]: Number(e.target.value) }))}
                    className="w-20 px-2.5 py-1.5 border border-[#E4E6EC] rounded-lg font-mono-num text-right"
                  />
                </div>
              ))}
            </div>
            <textarea
              rows={2}
              placeholder="Catatan internal juri (tidak ditampilkan ke publik)"
              value={rubricInternalNote}
              onChange={(e) => setRubricInternalNote(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setScoringReg(null)} className="px-4 py-2 text-xs border border-[#E4E6EC] rounded-xl cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/admin/video/${scoringReg.id}/score`, {
                    method: 'POST',
                    authScope: 'staff',
                    body: JSON.stringify({ scores: rubricInputs, internalNote: rubricInternalNote }),
                  });
                  setScoringReg(null);
                  setActionMsg('Nilai rubrik video tersimpan dan akumulasi diperbarui.');
                  loadWorkspaceData();
                }}
                className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
              >
                Simpan Penilaian Video
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FINALIZATION MODAL */}
      {finalizeReg && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <h3 className="font-display text-xl font-bold text-[#1A1A24]">
              Finalisasi Kelulusan · {finalizeReg.registration_number}
            </h3>
            <p className="text-xs text-[#4B4E5C]">
              Total nilai akumulasi: <strong className="font-mono-num">{finalizeReg.total_score ?? 'Belum lengkap'}</strong>
            </p>
            <select
              value={finalDecisionInput}
              onChange={(e) => setFinalDecisionInput(e.target.value as any)}
              className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl bg-white"
            >
              <option value="lulus">LULUS — Peserta Terpilih DPBI</option>
              <option value="tidak_lulus">TIDAK LULUS</option>
            </select>
            {finalDecisionInput === 'lulus' && (
              <input
                type="text"
                placeholder="Nomor Penetapan / SK"
                value={finalCertCode}
                onChange={(e) => setFinalCertCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E4E6EC] rounded-xl"
              />
            )}
            <textarea
              rows={3}
              placeholder="Catatan resmi untuk peserta (tampil di halaman pengumuman)"
              value={finalPublicNote}
              onChange={(e) => setFinalPublicNote(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E4E6EC] rounded-xl"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setFinalizeReg(null)} className="px-4 py-2 text-xs border border-[#E4E6EC] rounded-xl cursor-pointer">
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/admin/results/${finalizeReg.id}/finalize`, {
                    method: 'POST',
                    authScope: 'staff',
                    body: JSON.stringify({
                      finalDecision: finalDecisionInput,
                      publicNote: finalPublicNote,
                      certificateCode: finalCertCode,
                    }),
                  });
                  setFinalizeReg(null);
                  setActionMsg('Keputusan final kelulusan disimpan.');
                  loadWorkspaceData();
                }}
                className="px-4 py-2 text-xs font-bold text-[#1A1A24] bg-[#D4A017] rounded-xl cursor-pointer"
              >
                Simpan Finalisasi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CbtRowEditor({
  reg,
  onSave,
}: {
  reg: any;
  onSave: (score: number, passed: boolean, note: string) => Promise<void>;
}) {
  const [score, setScore] = useState<string>(reg.cbt_score !== null && reg.cbt_score !== undefined ? String(reg.cbt_score) : '');
  const [passed, setPassed] = useState<boolean>(reg.cbt_passed === 1);
  const [note] = useState<string>(reg.cbt_note || '');
  const [saving, setSaving] = useState(false);

  return (
    <tr>
      <td className="py-3 font-mono-num font-semibold text-[#1A1A24]">{reg.registration_number}</td>
      <td className="py-3">{reg.full_name}</td>
      <td className="py-3">{reg.cbt_status}</td>
      <td className="py-3">
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            max={100}
            value={score}
            onChange={(e) => setScore(e.target.value)}
            className="w-20 px-2 py-1 border border-[#E4E6EC] rounded-lg font-mono-num"
          />
          <label className="inline-flex items-center gap-1 text-[11px]">
            <input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} />
            Lulus CBT
          </label>
        </div>
      </td>
      <td className="py-3 text-right">
        <button
          type="button"
          disabled={saving || score === ''}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave(Number(score), passed, note || 'Dicatat oleh Tim CBT');
            } finally {
              setSaving(false);
            }
          }}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#1A1A24] bg-[#D4A017] disabled:opacity-50 rounded-xl cursor-pointer"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Simpan
        </button>
      </td>
    </tr>
  );
}
