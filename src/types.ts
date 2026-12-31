export type AdminRoleKey =
  | 'super_admin'
  | 'admin_program'
  | 'admin_pendaftaran'
  | 'verifikator_administrasi'
  | 'tim_cbt'
  | 'penilai_video'
  | 'tim_finalisasi'
  | 'pengelola_pengumuman'
  | 'admin_konten'
  | 'viewer';

export type PermissionKey =
  | 'overview'
  | 'programs_manage'
  | 'form_builder'
  | 'documents_config'
  | 'participants_read'
  | 'registration_manage'
  | 'documents_review'
  | 'cbt_manage'
  | 'video_review'
  | 'video_score'
  | 'scores_finalize'
  | 'announcements_manage'
  | 'result_publication'
  | 'whatsapp_manage'
  | 'cms_manage'
  | 'media_manage'
  | 'gallery_manage'
  | 'aspirations_manage'
  | 'notifications_manage'
  | 'export_reports'
  | 'staff_manage'
  | 'audit_read'
  | 'integrations_manage'
  | 'personalia_sync'
  | 'backup_manage';

export type ProgramStatus =
  | 'segera_dibuka'
  | 'dibuka'
  | 'ditutup'
  | 'dalam_seleksi'
  | 'pengumuman'
  | 'selesai'
  | 'diarsipkan';

export type AdminStageStatus =
  | 'draft'
  | 'menunggu_verifikasi'
  | 'perlu_perbaikan'
  | 'lolos'
  | 'tidak_lolos';

export type CbtParticipationStatus =
  | 'belum_dijadwalkan'
  | 'terbuka'
  | 'selesai_dinilai'
  | 'tidak_hadir';

export type VideoSubmissionStatus =
  | 'belum_mengirim'
  | 'sudah_mengirim'
  | 'menunggu_pemeriksaan'
  | 'perlu_perbaikan'
  | 'diterima'
  | 'tidak_memenuhi_ketentuan';

export type FinalDecision = 'belum_ditetapkan' | 'lulus' | 'tidak_lulus';

export interface FormCondition {
  fieldKey: string;
  operator: 'equals' | 'not_equals' | 'contains';
  value: string;
}

export interface FormFieldConfig {
  id: number;
  programId: number;
  stepNumber: number;
  fieldKey: string;
  label: string;
  fieldType: 'text' | 'textarea' | 'email' | 'phone' | 'date' | 'select' | 'radio' | 'checkbox' | 'consent';
  placeholder?: string;
  helpText?: string;
  options?: string[];
  isRequired: boolean;
  isCoreIdentity?: boolean;
  validationRegex?: string;
  condition?: FormCondition | null;
  sortOrder: number;
}

export interface DocumentRequirement {
  id: number;
  programId: number;
  docKey: string;
  name: string;
  description: string;
  instructions: string;
  isRequired: boolean;
  allowedFormats: string[];
  maxSizeMb: number;
  templateUrl?: string | null;
  allowRevision: boolean;
  deadlineAt?: string | null;
  sortOrder: number;
}

export interface RubricCriterion {
  id: number;
  programId: number;
  criterionKey: string;
  title: string;
  description: string;
  weightPercent: number;
  maxScore: number;
  sortOrder: number;
}

export interface SelectionStageConfig {
  id: number;
  programId: number;
  stageKey: 'administrasi' | 'cbt' | 'video_profil';
  title: string;
  description: string;
  scheduleStart: string | null;
  scheduleEnd: string | null;
  instructions: string;
  scoringMode: 'eligibility' | 'numeric';
  weightPercent: number;
  externalUrl?: string | null;
  externalAccessNotes?: string | null;
  videoRulesJson?: {
    durationLimit: string;
    formatResolution: string;
    maxSizeMb: number;
    instagramCollabAccount: string;
    requireCollab: boolean;
    contentGuidelines: string[];
    allowPortalUpload: boolean;
    allowExternalVideoLink: boolean;
  } | null;
}

export interface ProgramItem {
  id: number;
  slug: string;
  name: string;
  batchName: string;
  theme: string;
  description: string;
  objectives: string;
  targetParticipants: string;
  quota: number;
  regionScope: string;
  requirementsSummary: string[];
  benefitsSummary: string[];
  schedulesSummary: { label: string; dateRange: string; status: string }[];
  status: ProgramStatus;
  registrationOpenAt: string;
  registrationCloseAt: string;
  announcementDateAt: string;
  cbtWeight: number;
  videoWeight: number;
  announcementPublished: boolean;
  publishScoresDetail: {
    showAdminStatus: boolean;
    showCbtScore: boolean;
    showVideoScore: boolean;
    showWeightedBreakdown: boolean;
    showTotalScore: boolean;
    showRank: boolean;
    showPublicNote: boolean;
    allowDownloadProof: boolean;
  };
}

export interface ParticipantSummary {
  id: number;
  userId: number;
  programId: number;
  registrationNumber: string;
  verificationCode: string;
  fullName: string;
  email: string;
  whatsapp: string;
  birthPlace: string;
  birthDate: string;
  gender: string;
  province: string;
  city: string;
  district?: string;
  address: string;
  schoolOrInstitution: string;
  educationLevel: string;
  schoolGrade?: string;
  schoolMajor?: string;
  educationYear?: string;
  orgExperience?: string;
  achievements?: string;
  talents?: string;
  contributionPlan?: string;
  motivation: string;
  guardianConsentRequired: boolean;
  guardianName?: string | null;
  guardianPhone?: string | null;
  guardianConsentAccepted: boolean;
  accountActive: boolean;
  isLocked: boolean;
  adminStatus: AdminStageStatus;
  adminNote?: string | null;
  revisionDeadline?: string | null;
  submittedAt?: string | null;
  createdAt: string;
}

export interface ResultVisibilityPolicy {
  showAdminStatus: boolean;
  showCbtScore: boolean;
  showVideoScore: boolean;
  showWeightedBreakdown: boolean;
  showTotalScore: boolean;
  showRank: boolean;
  showPublicNote: boolean;
  allowDownloadProof: boolean;
}

export interface SiteIdentity {
  siteName: string;
  shortName: string;
  tagline: string;
  logoUrl: string;
  faviconUrl: string;
  primaryGold: string;
  accentBrown: string;
  satuPortalUrl: string;
  footerEcosystemText: string;
  footerSatuText: string;
  footerPoweredText: string;
  socialInstagram: string;
  socialYoutube: string;
  socialTiktok: string;
  contactEmail: string;
  contactPhone: string;
  contactAddress: string;
  seoTitle: string;
  seoDescription: string;
}

export interface MediaAsset {
  id: number;
  title: string;
  category: string;
  fileUrl: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
  altText: string;
  caption: string;
  focalPosition: string;
  sortOrder: number;
  isFeatured: boolean;
  createdAt: string;
  inUseLocations?: string[];
}

export interface GalleryAlbum {
  id: number;
  title: string;
  description: string;
  activityDate: string;
  coverUrl: string | null;
  coverMediaId: number | null;
  isPublished: boolean;
  sortOrder: number;
  photos: Array<{
    id: number;
    mediaId: number;
    fileUrl: string;
    altText: string;
    caption: string;
    focalPosition: string;
    sortOrder: number;
  }>;
}

export interface CmsArticle {
  id: number;
  slug: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  coverUrl: string | null;
  coverMediaId: number | null;
  seoTitle: string;
  seoDescription: string;
  status: 'draft' | 'scheduled' | 'published';
  publishAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FeaturedProgramItem {
  id: number;
  slug: string;
  title: string;
  tagline: string;
  description: string;
  objectives: string;
  targetAudience: string;
  activityFormat: string;
  sampleActivities: string[];
  contributionInfo: string;
  coverUrl: string | null;
  coverMediaId: number | null;
  isActive: boolean;
  sortOrder: number;
}

export interface TestimonialItem {
  id: number;
  personName: string;
  roleOrBatch: string;
  province: string;
  quote: string;
  avatarUrl: string | null;
  isPublished: boolean;
  sortOrder: number;
}

export interface DocumentVersionItem {
  id: number;
  registrationId: number;
  requirementId: number;
  versionNumber: number;
  originalFilename: string;
  mimeType: string;
  fileSizeBytes: number;
  verificationStatus: string;
  revisionNote: string | null;
  uploadedAt: string;
}

export interface SupportConversation {
  id: number;
  userId: number;
  registrationId: number | null;
  registrationNumber?: string | null;
  participantName?: string;
  participantEmail?: string;
  category: string;
  subject: string;
  status: 'menunggu_balasan' | 'dibalas' | 'selesai' | 'dialihkan';
  assignedStaffId: number | null;
  assignedStaffName?: string | null;
  internalNote: string | null;
  lastMessageAt: string;
  createdAt: string;
  unreadCount?: number;
}

export interface SupportMessage {
  id: number;
  conversationId: number;
  senderType: 'participant' | 'admin';
  senderUserId: number;
  senderName: string;
  messageText: string;
  attachmentFilename: string | null;
  attachmentMime: string | null;
  attachmentSizeBytes: number | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface ChangeRequestItem {
  id: number;
  registrationId: number;
  registrationNumber?: string;
  participantName?: string;
  fieldKey: string;
  currentValue: string;
  requestedValue: string;
  reason: string;
  status: 'menunggu' | 'disetujui' | 'ditolak';
  adminNote: string | null;
  reviewedBy: number | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface DuplicateWarning {
  matchType: 'email' | 'nisn' | 'name_birthdate';
  otherRegistrationId: number;
  otherRegistrationNumber: string;
  otherFullName: string;
  reason: string;
}

