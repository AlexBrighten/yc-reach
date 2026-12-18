import type {
  DiagnosisEvidence,
  EmailStatus,
  PipelineStage,
  ReplyOutcome,
  SignalEvent,
} from "@/lib/types";

export const STAGE_META: Record<
  PipelineStage,
  { label: string; badgeClass: string }
> = {
  discovered: {
    label: "Discovered",
    badgeClass: "bg-zinc-800/80 text-zinc-300 border-zinc-700/70",
  },
  researched: {
    label: "Researched",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  draft_ready: {
    label: "Draft Ready",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  },
  sent: {
    label: "Sent",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  follow_up_due: {
    label: "Follow-up Due",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  },
  replied: {
    label: "Replied",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  },
  interview: {
    label: "Interview",
    badgeClass: "bg-emerald-500/25 text-emerald-200 border-emerald-400/50",
  },
  archived: {
    label: "Archived",
    badgeClass: "bg-zinc-900 text-zinc-500 border-zinc-800",
  },
};

export const EMAIL_STATUS_META: Record<
  EmailStatus,
  { label: string; badgeClass: string }
> = {
  draft: {
    label: "Draft",
    badgeClass: "bg-zinc-800 text-zinc-300 border-zinc-700",
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/35",
  },
  sent: {
    label: "Sent",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/35",
  },
  follow_up_1_sent: {
    label: "Bump #1 Sent",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/35",
  },
  follow_up_2_sent: {
    label: "Bump #2 Sent",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/35",
  },
  replied: {
    label: "Replied",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  },
  rejected: {
    label: "Rejected Pitch",
    badgeClass: "bg-rose-500/10 text-rose-300 border-rose-500/30",
  },
  failed: {
    label: "Failed",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  },
};

export const REPLY_OUTCOME_META: Record<
  ReplyOutcome,
  { label: string; badgeClass: string }
> = {
  none: {
    label: "No Reply Yet",
    badgeClass: "bg-zinc-800 text-zinc-400 border-zinc-700",
  },
  positive: {
    label: "Positive Reply",
    badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/45",
  },
  neutral_referral: {
    label: "Referral / Neutral",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/35",
  },
  not_now: {
    label: "Not Hiring Now",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35",
  },
  negative: {
    label: "Rejection / No",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  },
  bounced: {
    label: "Bounced",
    badgeClass: "bg-zinc-800 text-zinc-400 border-zinc-600",
  },
};

export const SIGNAL_META: Record<
  SignalEvent["category"],
  { label: string; badgeClass: string }
> = {
  funding: {
    label: "Funding",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  },
  launch: {
    label: "Launch",
    badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/35",
  },
  hiring: {
    label: "Hiring",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/35",
  },
  gtm_motion: {
    label: "GTM Signal",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/35",
  },
};

export const EVIDENCE_SOURCE_LABELS: Record<
  DiagnosisEvidence["sourceType"],
  string
> = {
  yc_page: "YC Profile",
  website: "Website",
  jobs: "YC Jobs",
  funding_launch: "Launch / Funding",
  mx_dns: "MX DNS",
};

export function buildGmailComposeUrl(params: {
  to: string;
  subject: string;
  body: string;
}): string {
  const sp = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: params.to || "",
    su: params.subject || "",
    body: params.body || "",
  });
  return `https://mail.google.com/mail/?${sp.toString()}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function StageBadge({ stage }: { stage: PipelineStage }) {
  const meta = STAGE_META[stage] ?? STAGE_META.discovered;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-tight ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

export function EmailStatusBadge({ status }: { status: EmailStatus }) {
  const meta = EMAIL_STATUS_META[status] ?? EMAIL_STATUS_META.draft;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-tight ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

export function ReplyOutcomeBadge({ outcome }: { outcome: ReplyOutcome }) {
  if (!outcome || outcome === "none") return null;
  const meta = REPLY_OUTCOME_META[outcome] ?? REPLY_OUTCOME_META.none;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-tight ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

export function SignalBadge({ category }: { category: SignalEvent["category"] }) {
  const meta = SIGNAL_META[category] ?? SIGNAL_META.gtm_motion;
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}
