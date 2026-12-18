import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  CandidateProfile,
  EmailStatus,
  FounderInfo,
  GtmAnalysis,
  HookPerformanceRow,
  OutreachEmail,
  OutreachLearning,
  PipelineStage,
  PipelineStats,
  PublicAppSettings,
  ReplyOutcome,
  SignalEvent,
  Startup,
  StartupJob,
  WebsiteSignals,
} from "./types";

const DATA_DIR = path.resolve(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "cold_email.db");

declare global {
  var __coldEmailDb: DatabaseSync | undefined;
}

function getDb(): DatabaseSync {
  if (globalThis.__coldEmailDb) {
    return globalThis.__coldEmailDb;
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  initSchema(db);
  globalThis.__coldEmailDb = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS startups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      yc_id INTEGER UNIQUE,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      website TEXT NOT NULL DEFAULT '',
      domain TEXT NOT NULL DEFAULT '',
      batch TEXT NOT NULL DEFAULT '',
      one_liner TEXT NOT NULL DEFAULT '',
      long_description TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      is_us_based INTEGER NOT NULL DEFAULT 1,
      team_size INTEGER,
      industry TEXT NOT NULL DEFAULT '',
      subindustry TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      stage TEXT NOT NULL DEFAULT 'Early',
      is_hiring INTEGER NOT NULL DEFAULT 0,
      yc_url TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'yc',
      pipeline_stage TEXT NOT NULL DEFAULT 'discovered',
      founders_json TEXT NOT NULL DEFAULT '[]',
      jobs_json TEXT NOT NULL DEFAULT '[]',
      website_signals_json TEXT,
      gtm_analysis_json TEXT,
      selected_contact_name TEXT NOT NULL DEFAULT '',
      selected_contact_title TEXT NOT NULL DEFAULT '',
      selected_contact_email TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      researched_at TEXT,
      last_contacted_at TEXT,
      next_follow_up_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_startups_batch ON startups(batch);
    CREATE INDEX IF NOT EXISTS idx_startups_us ON startups(is_us_based);
    CREATE INDEX IF NOT EXISTS idx_startups_stage ON startups(pipeline_stage);

    CREATE TABLE IF NOT EXISTS outreach_emails (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      startup_id INTEGER NOT NULL REFERENCES startups(id) ON DELETE CASCADE,
      recipient_name TEXT NOT NULL DEFAULT '',
      recipient_title TEXT NOT NULL DEFAULT '',
      recipient_email TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL,
      alt_subject TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      follow_up_1_body TEXT NOT NULL DEFAULT '',
      follow_up_2_body TEXT NOT NULL DEFAULT '',
      matched_proof_of_work TEXT NOT NULL DEFAULT '',
      personalization_score INTEGER NOT NULL DEFAULT 0,
      word_count INTEGER NOT NULL DEFAULT 0,
      quality_flags_json TEXT NOT NULL DEFAULT '[]',
      angle_used TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      smtp_message_id TEXT,
      sent_at TEXT,
      follow_up_1_sent_at TEXT,
      follow_up_2_sent_at TEXT,
      replied_at TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_emails_startup ON outreach_emails(startup_id);
    CREATE INDEX IF NOT EXISTS idx_emails_status ON outreach_emails(status);

    CREATE TABLE IF NOT EXISTS send_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email_id INTEGER NOT NULL REFERENCES outreach_emails(id) ON DELETE CASCADE,
      step_type TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      smtp_message_id TEXT,
      sent_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_send_logs_date ON send_logs(sent_date);

    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS outreach_learnings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      hook_category TEXT NOT NULL DEFAULT '',
      pattern_summary TEXT NOT NULL,
      example_snippet TEXT NOT NULL DEFAULT '',
      source_email_id INTEGER REFERENCES outreach_emails(id) ON DELETE SET NULL,
      startup_name TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_learnings_kind ON outreach_learnings(kind);
  `);

  ensureColumns(db, "startups", [
    ["signal_events_json", "TEXT NOT NULL DEFAULT '[]'"],
  ]);

  ensureColumns(db, "outreach_emails", [
    ["hook_category", "TEXT NOT NULL DEFAULT 'Custom'"],
    ["learnings_applied_json", "TEXT NOT NULL DEFAULT '[]'"],
    ["reply_outcome", "TEXT NOT NULL DEFAULT 'none'"],
    ["reply_notes", "TEXT NOT NULL DEFAULT ''"],
    ["rejection_reason", "TEXT NOT NULL DEFAULT ''"],
  ]);
}

function ensureColumns(
  db: DatabaseSync,
  table: string,
  columns: Array<[string, string]>
): void {
  const existing = new Set(
    db
      .prepare(`PRAGMA table_info(${table})`)
      .all()
      .map((col) => String(col.name))
  );
  for (const [name, ddl] of columns) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl};`);
    }
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function rowToStartup(row: Record<string, unknown>): Startup {
  return {
    id: Number(row.id),
    ycId: row.yc_id == null ? null : Number(row.yc_id),
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    website: String(row.website ?? ""),
    domain: String(row.domain ?? ""),
    batch: String(row.batch ?? ""),
    oneLiner: String(row.one_liner ?? ""),
    longDescription: String(row.long_description ?? ""),
    location: String(row.location ?? ""),
    isUsBased: Number(row.is_us_based) === 1,
    teamSize: row.team_size == null ? null : Number(row.team_size),
    industry: String(row.industry ?? ""),
    subindustry: String(row.subindustry ?? ""),
    tags: safeJsonParse<string[]>(row.tags_json, []),
    stage: String(row.stage ?? ""),
    isHiring: Number(row.is_hiring) === 1,
    ycUrl: String(row.yc_url ?? ""),
    logoUrl: String(row.logo_url ?? ""),
    source: row.source === "custom" ? "custom" : "yc",
    pipelineStage: (row.pipeline_stage as PipelineStage) ?? "discovered",
    founders: safeJsonParse<FounderInfo[]>(row.founders_json, []),
    jobs: safeJsonParse<StartupJob[]>(row.jobs_json, []),
    signalEvents: safeJsonParse<SignalEvent[]>(row.signal_events_json, []),
    websiteSignals: safeJsonParse<WebsiteSignals | null>(row.website_signals_json, null),
    gtmAnalysis: safeJsonParse<GtmAnalysis | null>(row.gtm_analysis_json, null),
    selectedContactName: String(row.selected_contact_name ?? ""),
    selectedContactTitle: String(row.selected_contact_title ?? ""),
    selectedContactEmail: String(row.selected_contact_email ?? ""),
    notes: String(row.notes ?? ""),
    researchedAt: row.researched_at ? String(row.researched_at) : null,
    lastContactedAt: row.last_contacted_at ? String(row.last_contacted_at) : null,
    nextFollowUpAt: row.next_follow_up_at ? String(row.next_follow_up_at) : null,
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

function rowToEmail(row: Record<string, unknown>): OutreachEmail {
  return {
    id: Number(row.id),
    startupId: Number(row.startup_id),
    startupName: row.startup_name ? String(row.startup_name) : undefined,
    startupDomain: row.startup_domain ? String(row.startup_domain) : undefined,
    startupBatch: row.startup_batch ? String(row.startup_batch) : undefined,
    recipientName: String(row.recipient_name ?? ""),
    recipientTitle: String(row.recipient_title ?? ""),
    recipientEmail: String(row.recipient_email ?? ""),
    subject: String(row.subject ?? ""),
    altSubject: String(row.alt_subject ?? ""),
    body: String(row.body ?? ""),
    followUp1Body: String(row.follow_up_1_body ?? ""),
    followUp2Body: String(row.follow_up_2_body ?? ""),
    matchedProofOfWork: String(row.matched_proof_of_work ?? ""),
    personalizationScore: Number(row.personalization_score ?? 0),
    wordCount: Number(row.word_count ?? 0),
    qualityFlags: safeJsonParse<string[]>(row.quality_flags_json, []),
    angleUsed: String(row.angle_used ?? ""),
    hookCategory: String(row.hook_category || "Custom"),
    learningsApplied: safeJsonParse<string[]>(row.learnings_applied_json, []),
    status: (row.status as EmailStatus) ?? "draft",
    replyOutcome: (row.reply_outcome as ReplyOutcome) ?? "none",
    replyNotes: String(row.reply_notes ?? ""),
    rejectionReason: String(row.rejection_reason ?? ""),
    smtpMessageId: row.smtp_message_id ? String(row.smtp_message_id) : null,
    sentAt: row.sent_at ? String(row.sent_at) : null,
    followUp1SentAt: row.follow_up_1_sent_at ? String(row.follow_up_1_sent_at) : null,
    followUp2SentAt: row.follow_up_2_sent_at ? String(row.follow_up_2_sent_at) : null,
    repliedAt: row.replied_at ? String(row.replied_at) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
  };
}

export const DEFAULT_CANDIDATE_PROFILE: CandidateProfile = {
  fullName: "",
  email: "",
  university: "",
  graduationYear: "2027",
  location: "San Francisco / New York / Remote US",
  workAuthorization: "Authorized to work in the US (CPT/OPT or Citizen)",
  targetRoles: ["GTM Intern", "Growth Intern", "Founder's Associate (GTM)"],
  availability: "Available immediately / Summer 2027 (Full-time)",
  linkedinUrl: "",
  portfolioUrl: "",
  pitchTone: "yc_direct",
  bioSummary:
    "Builder-minded GTM & Growth candidate who ships outbound systems, runs rapid acquisition experiments, and talks directly to users.",
  proofOfWork: [
    {
      id: "pow-1",
      title: "Outbound Pipeline & Lead Enrichment Automation",
      metric: "Booked 18 qualified founder demos in 3 weeks (11% reply rate)",
      summary:
        "Built a targeted outbound engine combining niche signal scraping, tailored teardown looms, and multi-touch sequences.",
      tags: ["B2B", "Outbound", "SaaS", "AI"],
    },
    {
      id: "pow-2",
      title: "PLG Onboarding & Activation Experiment",
      metric: "Lifted Day-7 activation by 24% on a campus/developer product",
      summary:
        "Interviewed 30 churned signups, simplified first-run checklist, and shipped lifecycle trigger emails.",
      tags: ["PLG", "Growth", "Activation", "Developer Tools"],
    },
  ],
  updatedAt: "",
};

export interface InternalSettings {
  geminiApiKey: string;
  geminiModel: string;
  gmailUser: string;
  gmailAppPassword: string;
  senderName: string;
  dailySendLimit: number;
  sendDelaySeconds: number;
  lastYcSyncAt: string | null;
}

const DEFAULT_INTERNAL_SETTINGS: InternalSettings = {
  geminiApiKey: "",
  geminiModel: "gemini-2.5-flash",
  gmailUser: "",
  gmailAppPassword: "",
  senderName: "",
  dailySendLimit: 25,
  sendDelaySeconds: 8,
  lastYcSyncAt: null,
};

export function getCandidateProfile(): CandidateProfile {
  const db = getDb();
  const row = db.prepare("SELECT value_json, updated_at FROM app_state WHERE key = 'candidate_profile'").get();
  if (!row) {
    return { ...DEFAULT_CANDIDATE_PROFILE };
  }
  const parsed = safeJsonParse<Partial<CandidateProfile>>(row.value_json, {});
  return {
    ...DEFAULT_CANDIDATE_PROFILE,
    ...parsed,
    proofOfWork: Array.isArray(parsed.proofOfWork) ? parsed.proofOfWork : DEFAULT_CANDIDATE_PROFILE.proofOfWork,
    targetRoles: Array.isArray(parsed.targetRoles) ? parsed.targetRoles : DEFAULT_CANDIDATE_PROFILE.targetRoles,
    updatedAt: String(row.updated_at ?? ""),
  };
}

export function saveCandidateProfile(profile: CandidateProfile): CandidateProfile {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_state (key, value_json, updated_at)
     VALUES ('candidate_profile', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
  ).run(JSON.stringify(profile));
  return getCandidateProfile();
}

export function getInternalSettings(): InternalSettings {
  const db = getDb();
  const row = db.prepare("SELECT value_json FROM app_state WHERE key = 'settings'").get();
  const stored = row ? safeJsonParse<Partial<InternalSettings>>(row.value_json, {}) : {};
  return {
    ...DEFAULT_INTERNAL_SETTINGS,
    ...stored,
  };
}

export function resolveRuntimeCredentials() {
  const stored = getInternalSettings();
  const envGemini = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || "";
  const envGmailUser = process.env.GMAIL_USER || "";
  const envGmailPass = process.env.GMAIL_APP_PASSWORD || "";

  const geminiApiKey = stored.geminiApiKey.trim() || envGemini.trim();
  const geminiKeySource: "db" | "env" | "none" = stored.geminiApiKey.trim()
    ? "db"
    : envGemini.trim()
      ? "env"
      : "none";

  const gmailUser = stored.gmailUser.trim() || envGmailUser.trim();
  const gmailAppPassword = stored.gmailAppPassword.trim() || envGmailPass.trim();
  const gmailSource: "db" | "env" | "none" =
    stored.gmailUser.trim() && stored.gmailAppPassword.trim()
      ? "db"
      : envGmailUser.trim() && envGmailPass.trim()
        ? "env"
        : "none";

  return {
    ...stored,
    geminiApiKey,
    geminiKeySource,
    gmailUser,
    gmailAppPassword,
    gmailSource,
  };
}

export function saveInternalSettings(patch: Partial<InternalSettings>): PublicAppSettings {
  const db = getDb();
  const current = getInternalSettings();
  const next: InternalSettings = {
    ...current,
    ...patch,
    dailySendLimit: Math.max(1, Math.min(200, Number(patch.dailySendLimit ?? current.dailySendLimit) || 25)),
    sendDelaySeconds: Math.max(2, Math.min(60, Number(patch.sendDelaySeconds ?? current.sendDelaySeconds) || 8)),
  };
  db.prepare(
    `INSERT INTO app_state (key, value_json, updated_at)
     VALUES ('settings', ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = datetime('now')`
  ).run(JSON.stringify(next));
  return getPublicSettings();
}

export function getSentTodayCount(): number {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM send_logs WHERE sent_date = ?")
    .get(today);
  return Number(row?.cnt ?? 0);
}

export function getPublicSettings(): PublicAppSettings {
  const db = getDb();
  const creds = resolveRuntimeCredentials();
  const totalRow = db.prepare("SELECT COUNT(*) as cnt FROM startups WHERE source = 'yc'").get();

  const key = creds.geminiApiKey;
  const geminiKeyPreview = key ? `${key.slice(0, 4)}...${key.slice(-4)}` : "";

  return {
    geminiModel: creds.geminiModel || "gemini-2.5-flash",
    hasGeminiKey: Boolean(key),
    geminiKeySource: creds.geminiKeySource,
    geminiKeyPreview,
    gmailUser: creds.gmailUser,
    senderName: creds.senderName,
    hasGmailPassword: Boolean(creds.gmailAppPassword),
    gmailSource: creds.gmailSource,
    dailySendLimit: creds.dailySendLimit,
    sendDelaySeconds: creds.sendDelaySeconds,
    sentTodayCount: getSentTodayCount(),
    lastYcSyncAt: creds.lastYcSyncAt,
    totalYcCached: Number(totalRow?.cnt ?? 0),
  };
}

export function extractDomain(urlOrHost: string): string {
  if (!urlOrHost) return "";
  try {
    const normalized = urlOrHost.startsWith("http") ? urlOrHost : `https://${urlOrHost}`;
    const hostname = new URL(normalized).hostname.toLowerCase();
    return hostname.replace(/^www\./, "");
  } catch {
    return urlOrHost
      .replace(/^https?:\/\//i, "")
      .replace(/^www\./i, "")
      .split("/")[0]
      .toLowerCase();
  }
}

export interface UpsertStartupInput {
  ycId?: number | null;
  slug: string;
  name: string;
  website: string;
  batch?: string;
  oneLiner?: string;
  longDescription?: string;
  location?: string;
  isUsBased?: boolean;
  teamSize?: number | null;
  industry?: string;
  subindustry?: string;
  tags?: string[];
  stage?: string;
  isHiring?: boolean;
  ycUrl?: string;
  logoUrl?: string;
  source?: "yc" | "custom";
}

export function upsertStartupsBatch(items: UpsertStartupInput[]): { inserted: number; updated: number } {
  const db = getDb();
  let inserted = 0;
  let updated = 0;

  const findBySlug = db.prepare("SELECT id FROM startups WHERE slug = ?");
  const insertStmt = db.prepare(`
    INSERT INTO startups (
      yc_id, slug, name, website, domain, batch, one_liner, long_description,
      location, is_us_based, team_size, industry, subindustry, tags_json,
      stage, is_hiring, yc_url, logo_url, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateStmt = db.prepare(`
    UPDATE startups SET
      yc_id = COALESCE(?, yc_id),
      name = ?,
      website = ?,
      domain = ?,
      batch = ?,
      one_liner = ?,
      long_description = ?,
      location = ?,
      is_us_based = ?,
      team_size = ?,
      industry = ?,
      subindustry = ?,
      tags_json = ?,
      stage = ?,
      is_hiring = ?,
      yc_url = ?,
      logo_url = ?,
      updated_at = datetime('now')
    WHERE slug = ?
  `);

  db.exec("BEGIN");
  try {
    for (const item of items) {
      const domain = extractDomain(item.website);
      const existing = findBySlug.get(item.slug);
      if (existing) {
        updateStmt.run(
          item.ycId ?? null,
          item.name,
          item.website,
          domain,
          item.batch ?? "",
          item.oneLiner ?? "",
          item.longDescription ?? "",
          item.location ?? "",
          item.isUsBased === false ? 0 : 1,
          item.teamSize ?? null,
          item.industry ?? "",
          item.subindustry ?? "",
          JSON.stringify(item.tags ?? []),
          item.stage ?? "Early",
          item.isHiring ? 1 : 0,
          item.ycUrl ?? "",
          item.logoUrl ?? "",
          item.slug
        );
        updated++;
      } else {
        insertStmt.run(
          item.ycId ?? null,
          item.slug,
          item.name,
          item.website,
          domain,
          item.batch ?? "",
          item.oneLiner ?? "",
          item.longDescription ?? "",
          item.location ?? "",
          item.isUsBased === false ? 0 : 1,
          item.teamSize ?? null,
          item.industry ?? "",
          item.subindustry ?? "",
          JSON.stringify(item.tags ?? []),
          item.stage ?? "Early",
          item.isHiring ? 1 : 0,
          item.ycUrl ?? "",
          item.logoUrl ?? "",
          item.source ?? "yc"
        );
        inserted++;
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return { inserted, updated };
}

export interface StartupQueryFilters {
  search?: string;
  batch?: string;
  usOnly?: boolean;
  hiringOnly?: boolean;
  industry?: string;
  teamSizePreset?: "any" | "tiny" | "seed" | "growth";
  pipelineStage?: string;
  limit?: number;
  offset?: number;
}

export function listStartups(filters: StartupQueryFilters = {}): { startups: Startup[]; total: number; batches: string[] } {
  const db = getDb();
  const where: string[] = [];
  const params: SQLInputValue[] = [];

  if (filters.usOnly) {
    where.push("is_us_based = 1");
  }
  if (filters.hiringOnly) {
    where.push("is_hiring = 1");
  }
  if (filters.batch && filters.batch !== "all") {
    where.push("batch = ?");
    params.push(filters.batch);
  }
  if (filters.industry && filters.industry !== "all") {
    where.push("(industry = ? OR tags_json LIKE ?)");
    params.push(filters.industry, `%${filters.industry}%`);
  }
  if (filters.pipelineStage && filters.pipelineStage !== "all") {
    where.push("pipeline_stage = ?");
    params.push(filters.pipelineStage);
  }
  if (filters.teamSizePreset === "tiny") {
    where.push("(team_size IS NOT NULL AND team_size <= 10)");
  } else if (filters.teamSizePreset === "seed") {
    where.push("(team_size IS NOT NULL AND team_size > 10 AND team_size <= 50)");
  } else if (filters.teamSizePreset === "growth") {
    where.push("(team_size IS NOT NULL AND team_size > 50)");
  }
  if (filters.search?.trim()) {
    const q = `%${filters.search.trim()}%`;
    where.push(
      "(name LIKE ? OR one_liner LIKE ? OR location LIKE ? OR tags_json LIKE ? OR domain LIKE ?)"
    );
    params.push(q, q, q, q, q);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const limit = Math.min(200, Math.max(1, filters.limit ?? 60));
  const offset = Math.max(0, filters.offset ?? 0);

  const countRow = db.prepare(`SELECT COUNT(*) as cnt FROM startups ${whereSql}`).get(...params);
  const rows = db
    .prepare(
      `SELECT * FROM startups ${whereSql}
       ORDER BY
         CASE WHEN pipeline_stage != 'discovered' THEN 0 ELSE 1 END,
         COALESCE(yc_id, 999999) DESC,
         id DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const batchRows = db
    .prepare("SELECT DISTINCT batch FROM startups WHERE batch != '' ORDER BY batch DESC")
    .all();

  return {
    startups: rows.map(rowToStartup),
    total: Number(countRow?.cnt ?? 0),
    batches: batchRows.map((b) => String(b.batch)),
  };
}

export function getStartupById(id: number): Startup | null {
  const db = getDb();
  const row = db.prepare("SELECT * FROM startups WHERE id = ?").get(id);
  return row ? rowToStartup(row) : null;
}

export function saveStartupResearch(
  id: number,
  data: {
    founders: FounderInfo[];
    jobs: StartupJob[];
    signalEvents: SignalEvent[];
    websiteSignals: WebsiteSignals | null;
    selectedContactName?: string;
    selectedContactTitle?: string;
    selectedContactEmail?: string;
  }
): Startup | null {
  const db = getDb();
  const existing = getStartupById(id);
  if (!existing) return null;

  const nextStage: PipelineStage =
    existing.pipelineStage === "discovered" ? "researched" : existing.pipelineStage;

  db.prepare(
    `UPDATE startups SET
      founders_json = ?,
      jobs_json = ?,
      signal_events_json = ?,
      website_signals_json = ?,
      selected_contact_name = COALESCE(NULLIF(?, ''), selected_contact_name),
      selected_contact_title = COALESCE(NULLIF(?, ''), selected_contact_title),
      selected_contact_email = COALESCE(NULLIF(?, ''), selected_contact_email),
      pipeline_stage = ?,
      researched_at = datetime('now'),
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    JSON.stringify(data.founders),
    JSON.stringify(data.jobs),
    JSON.stringify(data.signalEvents ?? []),
    data.websiteSignals ? JSON.stringify(data.websiteSignals) : null,
    data.selectedContactName ?? "",
    data.selectedContactTitle ?? "",
    data.selectedContactEmail ?? "",
    nextStage,
    id
  );

  return getStartupById(id);
}

export function saveStartupGtmAnalysis(id: number, analysis: GtmAnalysis): Startup | null {
  const db = getDb();
  db.prepare(
    `UPDATE startups SET gtm_analysis_json = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(JSON.stringify(analysis), id);
  return getStartupById(id);
}

export function updateStartupFields(
  id: number,
  patch: {
    pipelineStage?: PipelineStage;
    selectedContactName?: string;
    selectedContactTitle?: string;
    selectedContactEmail?: string;
    notes?: string;
    nextFollowUpAt?: string | null;
    lastContactedAt?: string | null;
  }
): Startup | null {
  const db = getDb();
  const sets: string[] = ["updated_at = datetime('now')"];
  const params: SQLInputValue[] = [];

  if (patch.pipelineStage !== undefined) {
    sets.push("pipeline_stage = ?");
    params.push(patch.pipelineStage);
  }
  if (patch.selectedContactName !== undefined) {
    sets.push("selected_contact_name = ?");
    params.push(patch.selectedContactName);
  }
  if (patch.selectedContactTitle !== undefined) {
    sets.push("selected_contact_title = ?");
    params.push(patch.selectedContactTitle);
  }
  if (patch.selectedContactEmail !== undefined) {
    sets.push("selected_contact_email = ?");
    params.push(patch.selectedContactEmail);
  }
  if (patch.notes !== undefined) {
    sets.push("notes = ?");
    params.push(patch.notes);
  }
  if (patch.nextFollowUpAt !== undefined) {
    sets.push("next_follow_up_at = ?");
    params.push(patch.nextFollowUpAt);
  }
  if (patch.lastContactedAt !== undefined) {
    sets.push("last_contacted_at = ?");
    params.push(patch.lastContactedAt);
  }

  params.push(id);
  db.prepare(`UPDATE startups SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  return getStartupById(id);
}

export function deleteStartup(id: number): boolean {
  const db = getDb();
  const result = db.prepare("DELETE FROM startups WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

export function createOutreachEmail(input: {
  startupId: number;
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
  hookCategory?: string;
  learningsApplied?: string[];
  status?: EmailStatus;
}): OutreachEmail {
  const db = getDb();
  const res = db
    .prepare(
      `INSERT INTO outreach_emails (
        startup_id, recipient_name, recipient_title, recipient_email,
        subject, alt_subject, body, follow_up_1_body, follow_up_2_body,
        matched_proof_of_work, personalization_score, word_count,
        quality_flags_json, angle_used, hook_category, learnings_applied_json, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.startupId,
      input.recipientName,
      input.recipientTitle,
      input.recipientEmail,
      input.subject,
      input.altSubject,
      input.body,
      input.followUp1Body,
      input.followUp2Body,
      input.matchedProofOfWork,
      input.personalizationScore,
      input.wordCount,
      JSON.stringify(input.qualityFlags),
      input.angleUsed,
      input.hookCategory || "Custom",
      JSON.stringify(input.learningsApplied ?? []),
      input.status ?? "draft"
    );

  // Move startup stage forward if not already sent/replied/interview
  db.prepare(
    `UPDATE startups SET
      pipeline_stage = CASE
        WHEN pipeline_stage IN ('discovered', 'researched') THEN 'draft_ready'
        ELSE pipeline_stage
      END,
      updated_at = datetime('now')
     WHERE id = ?`
  ).run(input.startupId);

  return getEmailById(Number(res.lastInsertRowid))!;
}

export function getEmailById(id: number): OutreachEmail | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT e.*, s.name as startup_name, s.domain as startup_domain, s.batch as startup_batch
       FROM outreach_emails e
       JOIN startups s ON s.id = e.startup_id
       WHERE e.id = ?`
    )
    .get(id);
  return row ? rowToEmail(row) : null;
}

export function listEmails(filters: { startupId?: number; status?: string } = {}): OutreachEmail[] {
  const db = getDb();
  const where: string[] = [];
  const params: SQLInputValue[] = [];

  if (filters.startupId) {
    where.push("e.startup_id = ?");
    params.push(filters.startupId);
  }
  if (filters.status && filters.status !== "all") {
    where.push("e.status = ?");
    params.push(filters.status);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const rows = db
    .prepare(
      `SELECT e.*, s.name as startup_name, s.domain as startup_domain, s.batch as startup_batch
       FROM outreach_emails e
       JOIN startups s ON s.id = e.startup_id
       ${whereSql}
       ORDER BY e.updated_at DESC, e.id DESC`
    )
    .all(...params);

  return rows.map(rowToEmail);
}

export function updateOutreachEmail(
  id: number,
  patch: Partial<{
    recipientName: string;
    recipientTitle: string;
    recipientEmail: string;
    subject: string;
    altSubject: string;
    body: string;
    followUp1Body: string;
    followUp2Body: string;
    wordCount: number;
    qualityFlags: string[];
    angleUsed: string;
    hookCategory: string;
    status: EmailStatus;
    replyOutcome: ReplyOutcome;
    replyNotes: string;
    rejectionReason: string;
    smtpMessageId: string | null;
    sentAt: string | null;
    followUp1SentAt: string | null;
    followUp2SentAt: string | null;
    repliedAt: string | null;
    errorMessage: string | null;
  }>
): OutreachEmail | null {
  const db = getDb();
  const sets: string[] = ["updated_at = datetime('now')"];
  const params: SQLInputValue[] = [];

  const map: Array<[keyof typeof patch, string]> = [
    ["recipientName", "recipient_name"],
    ["recipientTitle", "recipient_title"],
    ["recipientEmail", "recipient_email"],
    ["subject", "subject"],
    ["altSubject", "alt_subject"],
    ["body", "body"],
    ["followUp1Body", "follow_up_1_body"],
    ["followUp2Body", "follow_up_2_body"],
    ["wordCount", "word_count"],
    ["angleUsed", "angle_used"],
    ["hookCategory", "hook_category"],
    ["status", "status"],
    ["replyOutcome", "reply_outcome"],
    ["replyNotes", "reply_notes"],
    ["rejectionReason", "rejection_reason"],
    ["smtpMessageId", "smtp_message_id"],
    ["sentAt", "sent_at"],
    ["followUp1SentAt", "follow_up_1_sent_at"],
    ["followUp2SentAt", "follow_up_2_sent_at"],
    ["repliedAt", "replied_at"],
    ["errorMessage", "error_message"],
  ];

  for (const [prop, col] of map) {
    if (patch[prop] !== undefined) {
      sets.push(`${col} = ?`);
      params.push(patch[prop] as SQLInputValue);
    }
  }
  if (patch.qualityFlags !== undefined) {
    sets.push("quality_flags_json = ?");
    params.push(JSON.stringify(patch.qualityFlags));
  }

  params.push(id);
  db.prepare(`UPDATE outreach_emails SET ${sets.join(", ")} WHERE id = ?`).run(...params);
  return getEmailById(id);
}

export function deleteOutreachEmail(id: number): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM outreach_emails WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function recordSendLog(input: {
  emailId: number;
  stepType: "initial" | "follow_up_1" | "follow_up_2";
  recipientEmail: string;
  subject: string;
  smtpMessageId: string;
}): void {
  const db = getDb();
  const today = new Date().toISOString().slice(0, 10);
  db.prepare(
    `INSERT INTO send_logs (email_id, step_type, recipient_email, subject, smtp_message_id, sent_date)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(input.emailId, input.stepType, input.recipientEmail, input.subject, input.smtpMessageId, today);
}

export function refreshFollowUpDueStatuses(): void {
  const db = getDb();
  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE startups SET pipeline_stage = 'follow_up_due', updated_at = datetime('now')
     WHERE pipeline_stage = 'sent'
       AND next_follow_up_at IS NOT NULL
       AND next_follow_up_at <= ?`
  ).run(nowIso);
}

export function listOutreachLearnings(limit = 50): OutreachLearning[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM outreach_learnings ORDER BY id DESC LIMIT ?`
    )
    .all(limit);

  return rows.map((r) => ({
    id: Number(r.id),
    kind: r.kind === "win_pattern" ? "win_pattern" : "rejection_lesson",
    hookCategory: String(r.hook_category ?? ""),
    patternSummary: String(r.pattern_summary ?? ""),
    exampleSnippet: String(r.example_snippet ?? ""),
    sourceEmailId: r.source_email_id == null ? null : Number(r.source_email_id),
    startupName: String(r.startup_name ?? ""),
    createdAt: String(r.created_at ?? ""),
  }));
}

export function addOutreachLearning(input: {
  kind: "win_pattern" | "rejection_lesson";
  hookCategory?: string;
  patternSummary: string;
  exampleSnippet?: string;
  sourceEmailId?: number | null;
  startupName?: string;
}): OutreachLearning {
  const db = getDb();
  // Avoid duplicating identical email learnings if re-saved
  if (input.sourceEmailId) {
    const existing = db
      .prepare("SELECT id FROM outreach_learnings WHERE source_email_id = ? AND kind = ?")
      .get(input.sourceEmailId, input.kind);
    if (existing) {
      db.prepare(
        `UPDATE outreach_learnings
         SET hook_category = ?, pattern_summary = ?, example_snippet = ?
         WHERE id = ?`
      ).run(
        input.hookCategory ?? "",
        input.patternSummary,
        input.exampleSnippet ?? "",
        Number(existing.id)
      );
      return listOutreachLearnings(50).find((l) => l.id === Number(existing.id))!;
    }
  }

  const res = db
    .prepare(
      `INSERT INTO outreach_learnings (
        kind, hook_category, pattern_summary, example_snippet, source_email_id, startup_name
      ) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      input.kind,
      input.hookCategory ?? "",
      input.patternSummary,
      input.exampleSnippet ?? "",
      input.sourceEmailId ?? null,
      input.startupName ?? ""
    );

  return listOutreachLearnings(50).find((l) => l.id === Number(res.lastInsertRowid))!;
}

export function deleteOutreachLearning(id: number): boolean {
  const db = getDb();
  const res = db.prepare("DELETE FROM outreach_learnings WHERE id = ?").run(id);
  return Number(res.changes) > 0;
}

export function getTopLearningsForPrompt(): {
  wins: OutreachLearning[];
  rejections: OutreachLearning[];
} {
  const all = listOutreachLearnings(40);
  return {
    wins: all.filter((l) => l.kind === "win_pattern").slice(0, 4),
    rejections: all.filter((l) => l.kind === "rejection_lesson").slice(0, 5),
  };
}

export function getHookPerformanceAnalytics(): HookPerformanceRow[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT
        COALESCE(NULLIF(hook_category, ''), 'Custom') as hook_category,
        COUNT(*) as drafted_count,
        SUM(CASE WHEN status IN ('sent', 'follow_up_1_sent', 'follow_up_2_sent', 'replied') THEN 1 ELSE 0 END) as sent_count,
        SUM(CASE WHEN reply_outcome != 'none' OR status = 'replied' THEN 1 ELSE 0 END) as total_replies,
        SUM(CASE WHEN reply_outcome = 'positive' THEN 1 ELSE 0 END) as positive_replies,
        SUM(CASE WHEN reply_outcome IN ('negative', 'not_now') THEN 1 ELSE 0 END) as negative_replies,
        ROUND(AVG(personalization_score), 0) as avg_score
       FROM outreach_emails
       WHERE status != 'rejected'
       GROUP BY COALESCE(NULLIF(hook_category, ''), 'Custom')
       ORDER BY positive_replies DESC, total_replies DESC, sent_count DESC, drafted_count DESC`
    )
    .all();

  return rows.map((r) => {
    const sentCount = Number(r.sent_count ?? 0);
    const totalReplies = Number(r.total_replies ?? 0);
    const positiveReplies = Number(r.positive_replies ?? 0);
    return {
      hookCategory: String(r.hook_category ?? "Custom"),
      draftedCount: Number(r.drafted_count ?? 0),
      sentCount,
      totalReplies,
      positiveReplies,
      negativeReplies: Number(r.negative_replies ?? 0),
      replyRate: sentCount > 0 ? Math.round((totalReplies / sentCount) * 100) : 0,
      positiveReplyRate: sentCount > 0 ? Math.round((positiveReplies / sentCount) * 100) : 0,
      avgScore: Number(r.avg_score ?? 0),
    };
  });
}

export function getPipelineStats(): PipelineStats {
  const db = getDb();
  refreshFollowUpDueStatuses();
  const creds = resolveRuntimeCredentials();

  const row = db
    .prepare(
      `SELECT
        COUNT(*) as totalStartups,
        SUM(CASE WHEN is_us_based = 1 THEN 1 ELSE 0 END) as usStartups,
        SUM(CASE WHEN pipeline_stage = 'researched' THEN 1 ELSE 0 END) as researched,
        SUM(CASE WHEN pipeline_stage = 'draft_ready' THEN 1 ELSE 0 END) as draftsReady,
        SUM(CASE WHEN pipeline_stage = 'sent' THEN 1 ELSE 0 END) as sentTotal,
        SUM(CASE WHEN pipeline_stage = 'follow_up_due' THEN 1 ELSE 0 END) as followUpDue,
        SUM(CASE WHEN pipeline_stage = 'replied' THEN 1 ELSE 0 END) as replied,
        SUM(CASE WHEN pipeline_stage = 'interview' THEN 1 ELSE 0 END) as interviews
       FROM startups`
    )
    .get();

  const emailMetrics = db
    .prepare(
      `SELECT
        SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approvedQueue,
        SUM(CASE WHEN status IN ('sent', 'follow_up_1_sent', 'follow_up_2_sent', 'replied') THEN 1 ELSE 0 END) as sentEmails,
        SUM(CASE WHEN reply_outcome != 'none' OR status = 'replied' THEN 1 ELSE 0 END) as totalReplies,
        SUM(CASE WHEN reply_outcome = 'positive' THEN 1 ELSE 0 END) as positiveReplies,
        SUM(CASE WHEN reply_outcome IN ('negative', 'not_now') THEN 1 ELSE 0 END) as negativeReplies
       FROM outreach_emails`
    )
    .get();

  const learningsRow = db
    .prepare("SELECT COUNT(*) as cnt FROM outreach_learnings")
    .get();

  const sentEmails = Number(emailMetrics?.sentEmails ?? 0);
  const totalReplies = Number(emailMetrics?.totalReplies ?? 0);
  const positiveReplies = Number(emailMetrics?.positiveReplies ?? 0);

  return {
    totalStartups: Number(row?.totalStartups ?? 0),
    usStartups: Number(row?.usStartups ?? 0),
    researched: Number(row?.researched ?? 0),
    draftsReady: Number(row?.draftsReady ?? 0),
    approvedQueue: Number(emailMetrics?.approvedQueue ?? 0),
    sentTotal: Number(row?.sentTotal ?? 0) + Number(row?.followUpDue ?? 0) + Number(row?.replied ?? 0) + Number(row?.interviews ?? 0),
    followUpDue: Number(row?.followUpDue ?? 0),
    replied: Number(row?.replied ?? 0),
    totalReplies,
    positiveReplies,
    negativeReplies: Number(emailMetrics?.negativeReplies ?? 0),
    totalReplyRate: sentEmails > 0 ? Math.round((totalReplies / sentEmails) * 100) : 0,
    positiveReplyRate: sentEmails > 0 ? Math.round((positiveReplies / sentEmails) * 100) : 0,
    learningsCount: Number(learningsRow?.cnt ?? 0),
    interviews: Number(row?.interviews ?? 0),
    sentToday: getSentTodayCount(),
    dailySendLimit: creds.dailySendLimit,
  };
}
