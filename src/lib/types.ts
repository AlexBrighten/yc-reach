export type PipelineStage =
  | "discovered"
  | "researched"
  | "draft_ready"
  | "sent"
  | "follow_up_due"
  | "replied"
  | "interview"
  | "archived";

export type EmailStatus =
  | "draft"
  | "approved"
  | "sent"
  | "follow_up_1_sent"
  | "follow_up_2_sent"
  | "replied"
  | "failed";

export interface FounderInfo {
  name: string;
  title: string;
  bio: string;
  linkedinUrl?: string;
  twitterUrl?: string;
  guessedEmails: Array<{
    email: string;
    pattern: string;
    confidence: "high" | "medium" | "low";
  }>;
}

export interface StartupJob {
  title: string;
  role?: string;
  location?: string;
  url?: string;
}

export interface WebsiteSignals {
  fetchedAt: string;
  finalUrl: string;
  pageTitle: string;
  metaDescription: string;
  heroHeadings: string[];
  pricingModel: "plg_self_serve" | "book_demo_sales" | "hybrid" | "unknown";
  pricingClues: string[];
  gtmSignals: string[];
  scrapedEmails: string[];
  careersUrl?: string;
  socialLinks: string[];
  textSnippet: string;
  mxProvider: string;
  hasValidMx: boolean;
  mxRecords: string[];
}

export interface GrowthHook {
  title: string;
  hypothesis: string;
  weekOneDeliverable: string;
}

export interface GtmAnalysis {
  gtmMotion: string;
  whyTheyNeedIntern: string;
  targetRecipientNote: string;
  growthHooks: GrowthHook[];
}

export interface Startup {
  id: number;
  ycId: number | null;
  slug: string;
  name: string;
  website: string;
  domain: string;
  batch: string;
  oneLiner: string;
  longDescription: string;
  location: string;
  isUsBased: boolean;
  teamSize: number | null;
  industry: string;
  subindustry: string;
  tags: string[];
  stage: string;
  isHiring: boolean;
  ycUrl: string;
  logoUrl: string;
  source: "yc" | "custom";
  pipelineStage: PipelineStage;
  founders: FounderInfo[];
  jobs: StartupJob[];
  websiteSignals: WebsiteSignals | null;
  gtmAnalysis: GtmAnalysis | null;
  selectedContactName: string;
  selectedContactTitle: string;
  selectedContactEmail: string;
  notes: string;
  researchedAt: string | null;
  lastContactedAt: string | null;
  nextFollowUpAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutreachEmail {
  id: number;
  startupId: number;
  startupName?: string;
  startupDomain?: string;
  startupBatch?: string;
  recipientName: string;
  recipientTitle: string;
  recipientEmail: string;
  subject: string;
  altSubject: string;
  body: string;
  followUp1Body: string;
  followUp2Body: string;
  matchedProofOfWork: string;
  personalizationScore: number;
  wordCount: number;
  qualityFlags: string[];
  angleUsed: string;
  status: EmailStatus;
  smtpMessageId: string | null;
  sentAt: string | null;
  followUp1SentAt: string | null;
  followUp2SentAt: string | null;
  repliedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProofOfWorkItem {
  id: string;
  title: string;
  metric: string;
  summary: string;
  tags: string[];
}

export interface CandidateProfile {
  fullName: string;
  email: string;
  university: string;
  graduationYear: string;
  location: string;
  workAuthorization: string;
  targetRoles: string[];
  availability: string;
  linkedinUrl: string;
  portfolioUrl: string;
  pitchTone: "yc_direct" | "scrappy_teardown" | "metric_first";
  bioSummary: string;
  proofOfWork: ProofOfWorkItem[];
  updatedAt: string;
}

export interface PublicAppSettings {
  geminiModel: string;
  hasGeminiKey: boolean;
  geminiKeySource: "env" | "db" | "none";
  geminiKeyPreview: string;
  gmailUser: string;
  senderName: string;
  hasGmailPassword: boolean;
  gmailSource: "env" | "db" | "none";
  dailySendLimit: number;
  sendDelaySeconds: number;
  sentTodayCount: number;
  lastYcSyncAt: string | null;
  totalYcCached: number;
}

export interface PipelineStats {
  totalStartups: number;
  usStartups: number;
  researched: number;
  draftsReady: number;
  approvedQueue: number;
  sentTotal: number;
  followUpDue: number;
  replied: number;
  interviews: number;
  sentToday: number;
  dailySendLimit: number;
}
