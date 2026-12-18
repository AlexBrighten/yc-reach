import type { EmailStatus, PipelineStage } from "@/lib/types";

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
  failed: {
    label: "Failed",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  },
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
