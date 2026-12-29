export interface System {
  id: string;
  name: string;
  slug: string;
  description: string;
  content: string;
  specs?: Record<string, string>;
  commonIssues?: string[];
  maintenanceTips?: string[];
}

export interface Generation {
  id: string;
  name: string;
  slug: string;
  years: string;
  description: string;
  models: string[];
  image: string;
  systems: System[];
}

export interface VehicleModel {
  id: string;
  name: string;
  generation: string;
  years: string;
  engine: string;
  horsepower: string;
  torque: string;
  transmission: string;
  weight: string;
}

export interface SiteAnnouncement {
  message: string;
  updatedAt: string;
}

export interface PdfDocument {
  id: string;
  filename: string;
  originalName: string;
  generation: string;
  model?: string;
  models?: string[];
  system: string;
  title: string;
  description: string;
  searchText?: string;
  searchTextExtractedAt?: string;
  uploadedAt: string;
  uploadedBy?: string;
  uploadedById?: string;
  fileSize: number;
  url: string;
  downloads: number;
  approved?: boolean;
  reviewedAt?: string;
  reviewedBy?: string;
  provenance?: {
    rights: 'original' | 'permission';
    credit: string;
    evidence?: string;
    attestedAt: string;
    sha256: string;
    // Only an approved, trusted scanner integration may write this receipt.
    scan?: { status: 'clean' | 'blocked'; sha256: string; reference: string };
  };
}

export type PublicPdfSummary = Pick<
  PdfDocument,
  | 'id'
  | 'originalName'
  | 'generation'
  | 'model'
  | 'models'
  | 'system'
  | 'title'
  | 'description'
  | 'uploadedAt'
  | 'uploadedBy'
  | 'fileSize'
  | 'url'
  | 'downloads'
>;

export interface Comment {
  id: string;
  guideId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
  reported?: boolean;
  reportedAt?: string;
  moderationStatus?: 'pending' | 'reviewed';
}

export type PublicComment = Pick<
  Comment,
  'id' | 'guideId' | 'authorName' | 'content' | 'createdAt'
> & {
  canReport?: boolean;
};

export interface Feedback {
  id: string;
  name: string;
  email: string;
  category: string;
  message: string;
  createdAt: string;
  moderationStatus?: 'pending' | 'reviewed';
  reviewedAt?: string;
  reviewedBy?: string;
}

export type GuideStatus = 'draft' | 'submitted' | 'needs_changes' | 'rejected' | 'approved' | 'taken_down';

export interface GuideReview {
  status: GuideStatus;
  revision: number;
  rights?: {
    basis: 'original' | 'permission';
    evidence?: string;
    attestedAt: string;
  };
  decisions: {
    revision: number;
    status: 'needs_changes' | 'rejected' | 'approved' | 'taken_down';
    reviewerId: string;
    reviewedAt: string;
    rights?: GuideReview['rights'];
    note: string;
  }[];
}

export interface DiyGuide {
  id: string;
  title: string;
  slug: string;
  generation: string;
  system: string;
  author: string;
  authorId?: string;
  content: string;
  difficulty: string;
  timeEstimate: string;
  tools: string[];
  parts: string[];
  createdAt: string;
  updatedAt: string;
  views: number;
  featured: boolean;
  approved?: boolean;
  /** Private workflow information. Strip before passing a guide to a public client. */
  review?: GuideReview;
}

export type PublicGuideSummary = Pick<
  DiyGuide,
  | 'id'
  | 'title'
  | 'slug'
  | 'generation'
  | 'system'
  | 'author'
  | 'authorId'
  | 'difficulty'
  | 'timeEstimate'
  | 'createdAt'
  | 'updatedAt'
  | 'views'
  | 'featured'
> & {
  excerpt: string;
};

export interface VehicleProfile {
  generation: string;
  model: string;
  year?: number;
  engineCode?: string;
  color?: string;
  nickname?: string;
}

export interface UserBookmarks {
  pdfIds: string[];
  guideIds: string[];
}

export interface MaintenanceChecklistItem {
  id: string;
  label: string;
  detail: string;
  system?: string;
  href?: string;
}

export interface MaintenanceChecklist {
  id: string;
  title: string;
  description: string;
  generation?: string;
  system?: string;
  difficulty: 'easy' | 'moderate' | 'hard';
  items: MaintenanceChecklistItem[];
}

export interface UserChecklists {
  completedItemIdsByChecklist: Record<string, string[]>;
  updatedAt?: string;
}

export interface UserOnboarding {
  hasSeenWelcome: boolean;
  welcomeSeenAt?: string;
}

export interface UserProfileLinks {
  instagram?: string;
  vwVortex?: string;
}

export interface User {
  id: string;
  email: string;
  username: string;
  passwordHash: string;
  role: 'user' | 'admin';
  createdAt: string;
  lastLogin: string;
  sessionVersion?: number;
  vehicle?: VehicleProfile;
  vehiclePublic?: boolean;
  bookmarks?: UserBookmarks;
  checklists?: UserChecklists;
  onboarding?: UserOnboarding;
  profileLinks?: UserProfileLinks;
}
