"use client";

import {
  AlertTriangle,
  ArrowLeft,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileSearch,
  Globe,
  Loader2,
  Mail,
  Radar,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  UserCheck,
  Wand2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { OutreachEmail, Startup } from "@/lib/types";
import {
  buildGmailComposeUrl,
  EmailStatusBadge,
  EVIDENCE_SOURCE_LABELS,
  ReplyOutcomeBadge,
  SignalBadge,
  StageBadge,
} from "./ui-helpers";

interface PitchStudioViewProps {
  startupId: number | null;
  onBackToDiscover: () => void;
  onStatsUpdated: () => void;
  notify: (msg: string, type?: "success" | "error") => void;
}

export function PitchStudioView({
  startupId,
  onBackToDiscover,
  onStatsUpdated,
  notify,
}: PitchStudioViewProps) {
  const [startup, setStartup] = useState<Startup | null>(null);
  const [emails, setEmails] = useState<OutreachEmail[]>([]);
  const [activeEmail, setActiveEmail] = useState<OutreachEmail | null>(null);
  const [loading, setLoading] = useState(Boolean(startupId));

  const [researching, setResearching] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [refining, setRefining] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);

  const [customAngle, setCustomAngle] = useState("");
  const [refinePrompt, setRefinePrompt] = useState("");
  const [activeTab, setActiveTab] = useState<"initial" | "f1" | "f2" | "gtm">("initial");
  const [copied, setCopied] = useState(false);

  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  // Editable recipient & draft fields
  const [recipientName, setRecipientName] = useState("");
  const [recipientTitle, setRecipientTitle] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [altSubject, setAltSubject] = useState("");
  const [body, setBody] = useState("");
  const [followUp1, setFollowUp1] = useState("");
  const [followUp2, setFollowUp2] = useState("");

  const syncFormFromEmail = useCallback((em: OutreachEmail | null, st: Startup | null) => {
    setActiveEmail(em);
    setRecipientName(em?.recipientName || st?.selectedContactName || "");
    setRecipientTitle(em?.recipientTitle || st?.selectedContactTitle || "");
    setRecipientEmail(em?.recipientEmail || st?.selectedContactEmail || "");
    setSubject(em?.subject || "");
    setAltSubject(em?.altSubject || "");
    setBody(em?.body || "");
    setFollowUp1(em?.followUp1Body || "");
    setFollowUp2(em?.followUp2Body || "");
  }, []);

  useEffect(() => {
    if (!startupId) return;
    let active = true;
    fetch(`/api/startups/${startupId}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to load startup");
        return data;
      })
      .then((data) => {
        if (!active) return;
        setStartup(data.startup);
        const list = (data.emails ?? []) as OutreachEmail[];
        setEmails(list);
        syncFormFromEmail(list[0] ?? null, data.startup);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoading(false);
        notify(err instanceof Error ? err.message : "Failed to load startup", "error");
      });
    return () => {
      active = false;
    };
  }, [startupId, notify, syncFormFromEmail]);

  async function handleResearch() {
    if (!startup) return;
    setResearching(true);
    try {
      const res = await fetch(`/api/startups/${startup.id}/research`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Research failed");
      setStartup(data.startup);
      if (!activeEmail) {
        setRecipientName(data.startup.selectedContactName || "");
        setRecipientTitle(data.startup.selectedContactTitle || "");
        setRecipientEmail(data.startup.selectedContactEmail || "");
      }
      onStatsUpdated();
      notify(
        `Found ${data.startup.founders?.length ?? 0} founder(s) & ${data.startup.signalEvents?.length ?? 0} signal(s).`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Research failed", "error");
    } finally {
      setResearching(false);
    }
  }

  async function handleSaveRecipient(name: string, title: string, email: string) {
    setRecipientName(name);
    setRecipientTitle(title);
    setRecipientEmail(email);
    if (!startup) return;
    try {
      await fetch(`/api/startups/${startup.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedContactName: name,
          selectedContactTitle: title,
          selectedContactEmail: email,
        }),
      });
      if (activeEmail) {
        await fetch(`/api/emails/${activeEmail.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipientName: name,
            recipientTitle: title,
            recipientEmail: email,
          }),
        });
      }
    } catch {
      // Best-effort sync
    }
  }

  async function handleGenerate(angleOverride?: string, categoryOverride?: string) {
    if (!startup) return;
    setGenerating(true);
    try {
      await fetch(`/api/startups/${startup.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          selectedContactName: recipientName,
          selectedContactTitle: recipientTitle,
          selectedContactEmail: recipientEmail,
        }),
      });

      const res = await fetch("/api/emails/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startupId: startup.id,
          customAngle: angleOverride ?? customAngle,
          hookCategory: categoryOverride,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");
      setStartup(data.startup);
      setEmails((prev) => [data.email, ...prev]);
      syncFormFromEmail(data.email, data.startup);
      setActiveTab("initial");
      onStatsUpdated();
      notify(`Generated evidence-backed cold email + 2 follow-ups for ${startup.name}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "AI generation failed", "error");
    } finally {
      setGenerating(false);
    }
  }

  async function handleRefine(instruction: string) {
    if (!startup || !activeEmail || !instruction.trim()) return;
    setRefining(true);
    try {
      const res = await fetch("/api/emails/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startupId: startup.id,
          emailId: activeEmail.id,
          instruction: instruction.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Refine failed");
      setEmails((prev) =>
        prev.map((e) => (e.id === data.email.id ? data.email : e))
      );
      syncFormFromEmail(data.email, startup);
      setRefinePrompt("");
      notify("Refined draft with Gemini.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Refine failed", "error");
    } finally {
      setRefining(false);
    }
  }

  async function handleSaveDraft(newStatus?: "draft" | "approved") {
    if (!activeEmail) return null;
    setSaving(true);
    try {
      const res = await fetch(`/api/emails/${activeEmail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientName,
          recipientTitle,
          recipientEmail,
          subject,
          altSubject,
          body,
          followUp1Body: followUp1,
          followUp2Body: followUp2,
          status: newStatus ?? activeEmail.status,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setEmails((prev) =>
        prev.map((e) => (e.id === data.email.id ? data.email : e))
      );
      syncFormFromEmail(data.email, startup);
      onStatsUpdated();
      notify(
        newStatus === "approved"
          ? "Draft approved and added to Send Queue!"
          : "Draft saved.",
        "success"
      );
      return data.email as OutreachEmail;
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save draft", "error");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleRejectAndLearn(e: React.FormEvent) {
    e.preventDefault();
    if (!activeEmail) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/emails/${activeEmail.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "rejected",
          rejectionReason:
            rejectReason.trim() || "Weak fit or generic angle — avoid this pattern.",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reject failed");
      setEmails((prev) =>
        prev.map((item) => (item.id === data.email.id ? data.email : item))
      );
      syncFormFromEmail(data.email, startup);
      setShowRejectModal(false);
      setRejectReason("");
      onStatsUpdated();
      notify("Rejected draft and saved lesson to Outreach Memory.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to reject draft", "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleSendNow(step: "initial" | "follow_up_1" | "follow_up_2") {
    if (!activeEmail) return;
    setSending(true);
    try {
      await handleSaveDraft();
      const res = await fetch(`/api/emails/${activeEmail.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Send failed");
      setEmails((prev) =>
        prev.map((e) => (e.id === data.email.id ? data.email : e))
      );
      syncFormFromEmail(data.email, startup);
      onStatsUpdated();
      notify(
        step === "initial"
          ? `Sent email to ${recipientEmail} via Gmail SMTP!`
          : `Sent threaded follow-up to ${recipientEmail}!`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to send", "error");
    } finally {
      setSending(false);
    }
  }

  async function handleCopy() {
    const textToCopy =
      activeTab === "f1"
        ? followUp1
        : activeTab === "f2"
          ? followUp2
          : `Subject: ${subject}\n\n${body}`;
    await navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (!startupId) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#11141B] p-12 text-center">
        <Sparkles className="mb-3 h-10 w-10 text-orange-400" />
        <h3 className="text-base font-semibold text-zinc-100">
          Select a startup from Discover or Pipeline
        </h3>
        <p className="mt-1 max-w-md text-xs text-zinc-400">
          Click &ldquo;Pitch Studio&rdquo; on any US or YC startup to scrape funding/launch/hiring signals, inspect evidence-backed GTM diagnoses, and craft a founder-grade cold email.
        </p>
        <button
          type="button"
          onClick={onBackToDiscover}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Browse Startups
        </button>
      </div>
    );
  }

  if (loading || !startup) {
    return (
      <div className="flex h-72 items-center justify-center rounded-xl border border-white/10 bg-[#11141B]">
        <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
      </div>
    );
  }

  const liveWordCount = body.trim().split(/\s+/).filter(Boolean).length;

  return (
    <div className="space-y-4">
      {/* Top Startup Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#11141B] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBackToDiscover}
            className="mt-0.5 rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-300 hover:bg-white/10"
            title="Back to Discover"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-zinc-100">{startup.name}</h2>
              {startup.batch ? (
                <span className="rounded bg-orange-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-orange-300">
                  {startup.batch}
                </span>
              ) : null}
              <StageBadge stage={startup.pipelineStage} />
              {startup.teamSize !== null ? (
                <span className="text-xs text-zinc-400">
                  • {startup.teamSize} team
                </span>
              ) : null}
              {startup.location ? (
                <span className="text-xs text-zinc-400">• {startup.location}</span>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-zinc-300">{startup.oneLiner}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
              {startup.website ? (
                <a
                  href={startup.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-orange-400 hover:underline"
                >
                  <Globe className="h-3 w-3" />
                  {startup.domain || startup.website}
                </a>
              ) : null}
              {startup.ycUrl ? (
                <a
                  href={startup.ycUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
                >
                  YC Profile <ExternalLink className="h-3 w-3" />
                </a>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={researching}
            onClick={handleResearch}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
          >
            {researching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-400" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5 text-sky-400" />
            )}
            {startup.researchedAt ? "Refresh Research" : "Run Deep Research"}
          </button>

          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-orange-400 disabled:opacity-50"
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {activeEmail ? "Regenerate Pitch" : "Generate AI Cold Email"}
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT: Startup Intelligence, Signals & Founder Emails */}
        <div className="space-y-4 lg:col-span-5">
          {/* Target Recipient Card */}
          <div className="rounded-xl border border-white/10 bg-[#11141B] p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <UserCheck className="h-3.5 w-3.5 text-orange-400" />
                Target Recipient
              </h3>
              {startup.websiteSignals ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    startup.websiteSignals.hasValidMx
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                  }`}
                >
                  <ShieldCheck className="h-3 w-3" />
                  {startup.websiteSignals.mxProvider}
                </span>
              ) : null}
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <input
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                onBlur={() =>
                  handleSaveRecipient(recipientName, recipientTitle, recipientEmail)
                }
                placeholder="Founder Name"
                className="rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100"
              />
              <input
                value={recipientTitle}
                onChange={(e) => setRecipientTitle(e.target.value)}
                onBlur={() =>
                  handleSaveRecipient(recipientName, recipientTitle, recipientEmail)
                }
                placeholder="Title (e.g. Founder/CEO)"
                className="rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 text-xs text-zinc-100"
              />
            </div>
            <div className="mt-2">
              <input
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                onBlur={() =>
                  handleSaveRecipient(recipientName, recipientTitle, recipientEmail)
                }
                placeholder="founder@startup.com"
                className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-1.5 font-mono text-xs text-orange-200 placeholder:text-zinc-500"
              />
            </div>
          </div>

          {/* Funding, Launch & Hiring Signals */}
          <div className="rounded-xl border border-white/10 bg-[#11141B] p-4">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Radar className="h-3.5 w-3.5 text-emerald-400" />
              Detected Signals ({startup.signalEvents.length})
            </h3>
            {startup.signalEvents.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-400">
                Run Deep Research to scan YC Launches, YC News/funding rounds, Careers pages, and pricing motion.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {startup.signalEvents.map((sig) => (
                  <div
                    key={sig.id}
                    className="rounded-lg border border-white/10 bg-[#090B10] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <SignalBadge category={sig.category} />
                        <span className="text-[10px] text-zinc-500">
                          {sig.sourceLabel}
                          {sig.date ? ` • ${sig.date}` : ""}
                        </span>
                      </div>
                      {sig.sourceUrl ? (
                        <a
                          href={sig.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[10px] text-orange-400 hover:underline"
                        >
                          Source ↗
                        </a>
                      ) : null}
                    </div>
                    <p className="mt-1.5 text-xs font-semibold text-zinc-100">
                      {sig.title}
                    </p>
                    <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-zinc-400">
                      {sig.detail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Scraped Founders & Ranked Email Guesses */}
          <div className="rounded-xl border border-white/10 bg-[#11141B] p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Founders & Email Patterns ({startup.founders.length})
            </h3>
            {startup.founders.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-400">
                Click &ldquo;Run Deep Research&rdquo; to scrape founder names, bios, LinkedIn/X profiles, and rank email addresses.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {startup.founders.map((f) => (
                  <div
                    key={f.name}
                    className="rounded-lg border border-white/10 bg-[#090B10] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-zinc-100">
                          {f.name}
                        </p>
                        <p className="text-[11px] text-zinc-400">{f.title}</p>
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        {f.linkedinUrl ? (
                          <a
                            href={f.linkedinUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded border border-white/10 px-1.5 py-0.5 text-sky-300 hover:bg-white/5"
                          >
                            LinkedIn
                          </a>
                        ) : null}
                        {f.twitterUrl ? (
                          <a
                            href={f.twitterUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded border border-white/10 px-1.5 py-0.5 text-zinc-300 hover:bg-white/5"
                          >
                            X
                          </a>
                        ) : null}
                      </div>
                    </div>

                    {f.bio ? (
                      <p className="mt-1.5 line-clamp-3 text-[11px] leading-relaxed text-zinc-400">
                        {f.bio}
                      </p>
                    ) : null}

                    {f.guessedEmails.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {f.guessedEmails.slice(0, 4).map((g) => {
                          const isSelected = recipientEmail === g.email;
                          return (
                            <button
                              key={g.email}
                              type="button"
                              onClick={() =>
                                handleSaveRecipient(f.name, f.title, g.email)
                              }
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] transition ${
                                isSelected
                                  ? "border-orange-500 bg-orange-500/20 text-orange-200"
                                  : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-orange-500/40"
                              }`}
                              title={g.pattern}
                            >
                              {g.email}
                              <span
                                className={
                                  g.confidence === "high"
                                    ? "text-emerald-400"
                                    : "text-zinc-500"
                                }
                              >
                                •{g.confidence[0]}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Gemini GTM Hooks, Evidence & Email Sequence Composer */}
        <div className="space-y-4 lg:col-span-7">
          {/* Angle Input + Growth Hooks */}
          <div className="rounded-xl border border-white/10 bg-[#11141B] p-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={customAngle}
                onChange={(e) => setCustomAngle(e.target.value)}
                placeholder="Optional custom angle (e.g. Pitch building their outbound Clay/Apollo pipeline + 20 leads)..."
                className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500/60 focus:outline-none"
              />
              <button
                type="button"
                disabled={generating}
                onClick={() => handleGenerate()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-400 disabled:opacity-50"
              >
                {generating ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                Generate with Angle
              </button>
            </div>

            {startup.gtmAnalysis?.growthHooks?.length ? (
              <div className="mt-3">
                <div className="mb-2 flex items-center justify-between text-[11px] text-zinc-400">
                  <span>
                    GTM Motion:{" "}
                    <strong className="text-zinc-200">
                      {startup.gtmAnalysis.gtmMotion}
                    </strong>
                  </span>
                  <span>Click any hook to regenerate around it</span>
                </div>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                  {startup.gtmAnalysis.growthHooks.map((hook) => (
                    <button
                      key={hook.title}
                      type="button"
                      disabled={generating}
                      onClick={() => {
                        const angle = `${hook.title}: ${hook.weekOneDeliverable}`;
                        setCustomAngle(angle);
                        void handleGenerate(angle, hook.category);
                      }}
                      className="rounded-lg border border-white/10 bg-[#090B10] p-2.5 text-left transition hover:border-orange-500/45 hover:bg-white/[0.03]"
                    >
                      <span className="inline-block rounded bg-orange-500/15 px-1.5 py-0.5 text-[9px] font-medium text-orange-300">
                        {hook.category || "Growth Hook"}
                      </span>
                      <p className="mt-1 text-[11px] font-semibold text-zinc-100">
                        {hook.title}
                      </p>
                      <p className="mt-1 line-clamp-2 text-[10px] text-zinc-400">
                        {hook.weekOneDeliverable}
                      </p>
                      {hook.evidenceBasis ? (
                        <p className="mt-1.5 line-clamp-2 border-t border-white/5 pt-1 text-[9px] text-sky-300/90">
                          Basis: {hook.evidenceBasis}
                        </p>
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Composer Card */}
          <div className="rounded-xl border border-white/10 bg-[#11141B] p-4">
            {!activeEmail ? (
              <div className="flex flex-col items-center justify-center py-14 text-center">
                <Mail className="mb-3 h-9 w-9 text-zinc-600" />
                <p className="text-sm font-medium text-zinc-200">
                  No draft generated yet for {startup.name}
                </p>
                <p className="mt-1 max-w-md text-xs text-zinc-400">
                  Hit &ldquo;Generate AI Cold Email&rdquo; and Gemini will inspect signals, cite verbatim evidence for its GTM diagnosis, apply your past Outreach Memory lessons, and write a pitch + 2 follow-ups.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Status + Guardrail Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <EmailStatusBadge status={activeEmail.status} />
                    <ReplyOutcomeBadge outcome={activeEmail.replyOutcome} />
                    {activeEmail.hookCategory ? (
                      <span className="rounded-full border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[10px] font-medium text-orange-300">
                        {activeEmail.hookCategory}
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${
                        activeEmail.personalizationScore >= 80
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-300"
                      }`}
                    >
                      Score {activeEmail.personalizationScore}/100
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[11px] ${
                        liveWordCount <= 130
                          ? "border-white/10 bg-white/5 text-zinc-300"
                          : "border-amber-500/35 bg-amber-500/10 text-amber-300"
                      }`}
                    >
                      {liveWordCount} words
                    </span>
                  </div>

                  {emails.length > 1 ? (
                    <select
                      value={activeEmail.id}
                      onChange={(e) => {
                        const found = emails.find(
                          (item) => item.id === Number(e.target.value)
                        );
                        if (found) syncFormFromEmail(found, startup);
                      }}
                      className="rounded-lg border border-white/10 bg-[#090B10] px-2 py-1 text-[11px] text-zinc-300"
                    >
                      {emails.map((item, idx) => (
                        <option key={item.id} value={item.id}>
                          Draft #{emails.length - idx} ({item.status})
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>

                {activeEmail.qualityFlags.length > 0 ? (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div>{activeEmail.qualityFlags.join(" • ")}</div>
                  </div>
                ) : null}

                {activeEmail.learningsApplied.length > 0 ? (
                  <div className="flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200">
                    <Brain className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-400" />
                    <div>
                      <strong className="text-sky-300">Outreach Memory Applied:</strong>{" "}
                      {activeEmail.learningsApplied.join(" • ")}
                    </div>
                  </div>
                ) : null}

                {/* Tabs */}
                <div className="flex flex-wrap gap-1 border-b border-white/10 pb-2">
                  {(
                    [
                      ["initial", "Initial Email"],
                      ["f1", "Follow-up #1 (Day 3)"],
                      ["f2", "Follow-up #2 (Day 7)"],
                      [
                        "gtm",
                        `Diagnosis & Evidence (${startup.gtmAnalysis?.evidence?.length ?? 0})`,
                      ],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setActiveTab(key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                        activeTab === key
                          ? "bg-orange-500/20 text-orange-300"
                          : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {activeTab === "initial" ? (
                  <div className="space-y-3">
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="text-[11px] font-medium text-zinc-400">
                          Subject Line
                        </label>
                        {altSubject ? (
                          <button
                            type="button"
                            onClick={() => {
                              const prev = subject;
                              setSubject(altSubject);
                              setAltSubject(prev);
                            }}
                            className="text-[11px] text-orange-400 hover:text-orange-300"
                          >
                            Swap with Alt: &ldquo;{altSubject}&rdquo;
                          </button>
                        ) : null}
                      </div>
                      <input
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs font-medium text-zinc-100 focus:border-orange-500/60 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                        Email Body (Plain text converts best with YC founders)
                      </label>
                      <textarea
                        rows={10}
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-[#090B10] p-3 text-xs leading-relaxed text-zinc-100 focus:border-orange-500/60 focus:outline-none"
                      />
                    </div>

                    {activeEmail.matchedProofOfWork ? (
                      <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-200/90">
                        <strong className="text-emerald-300">Matched Proof-of-Work:</strong>{" "}
                        {activeEmail.matchedProofOfWork}
                      </div>
                    ) : null}
                  </div>
                ) : activeTab === "f1" ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                      Day 3 Threaded Bump (Sent as Re: {subject})
                    </label>
                    <textarea
                      rows={6}
                      value={followUp1}
                      onChange={(e) => setFollowUp1(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] p-3 text-xs leading-relaxed text-zinc-100"
                    />
                  </div>
                ) : activeTab === "f2" ? (
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-400">
                      Day 7 Polite Close-the-Loop Bump (Sent as Re: {subject})
                    </label>
                    <textarea
                      rows={5}
                      value={followUp2}
                      onChange={(e) => setFollowUp2(e.target.value)}
                      className="w-full rounded-lg border border-white/10 bg-[#090B10] p-3 text-xs leading-relaxed text-zinc-100"
                    />
                  </div>
                ) : (
                  <div className="space-y-3 text-xs">
                    <div className="rounded-lg bg-[#090B10] p-3">
                      <p className="font-semibold text-orange-300">
                        Why they need a GTM/Growth Intern now
                      </p>
                      <p className="mt-1 text-zinc-300">
                        {startup.gtmAnalysis?.whyTheyNeedIntern || "Run AI generation to populate GTM analysis."}
                      </p>
                    </div>
                    <div className="rounded-lg bg-[#090B10] p-3">
                      <p className="font-semibold text-sky-300">Target Recipient Strategy</p>
                      <p className="mt-1 text-zinc-300">
                        {startup.gtmAnalysis?.targetRecipientNote || "Email the CEO or Growth co-founder directly."}
                      </p>
                    </div>

                    {/* Evidence Citations */}
                    <div className="rounded-lg border border-white/10 bg-[#090B10] p-3">
                      <div className="mb-2 flex items-center gap-1.5 font-semibold text-emerald-300">
                        <FileSearch className="h-3.5 w-3.5" />
                        Evidence Backing This GTM Diagnosis
                      </div>
                      {startup.gtmAnalysis?.evidence?.length ? (
                        <div className="space-y-2.5">
                          {startup.gtmAnalysis.evidence.map((ev, idx) => (
                            <div
                              key={`${ev.claim}-${idx}`}
                              className="rounded-lg border border-white/10 bg-[#11141B] p-2.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                                  {EVIDENCE_SOURCE_LABELS[ev.sourceType] ?? ev.sourceType}
                                </span>
                                {ev.sourceUrl ? (
                                  <a
                                    href={ev.sourceUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10px] text-orange-400 hover:underline"
                                  >
                                    Verify Source ↗
                                  </a>
                                ) : null}
                              </div>
                              <p className="mt-1.5 font-medium text-zinc-100">
                                {ev.claim}
                              </p>
                              <p className="mt-1 border-l-2 border-orange-500/50 pl-2 font-mono text-[10px] text-zinc-400">
                                &ldquo;{ev.sourceQuote}&rdquo;
                              </p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-[11px] text-zinc-400">
                          Regenerate pitch to populate structured evidence citations.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Quick AI Refiners */}
                <div className="border-t border-white/10 pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Make it shorter under 85 words",
                      "Pitch an outbound SDR lead-gen sprint",
                      "Pitch a PLG onboarding & activation teardown",
                      "Make tone more direct and founder-to-builder",
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        disabled={refining}
                        onClick={() => handleRefine(preset)}
                        className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[11px] text-zinc-300 transition hover:border-orange-500/40 hover:text-orange-200 disabled:opacity-50"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      value={refinePrompt}
                      onChange={(e) => setRefinePrompt(e.target.value)}
                      placeholder="Custom AI edit (e.g. 'Mention I can start Part-time May & Full-time Summer')..."
                      className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
                    />
                    <button
                      type="button"
                      disabled={refining || !refinePrompt.trim()}
                      onClick={() => handleRefine(refinePrompt)}
                      className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
                    >
                      {refining ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Apply Edit"}
                    </button>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? "Copied" : "Copy"}
                    </button>

                    <a
                      href={buildGmailComposeUrl({
                        to: recipientEmail,
                        subject:
                          activeTab === "f1" || activeTab === "f2"
                            ? `Re: ${subject}`
                            : subject,
                        body:
                          activeTab === "f1"
                            ? followUp1
                            : activeTab === "f2"
                              ? followUp2
                              : body,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Gmail
                    </a>

                    {activeEmail.status === "draft" || activeEmail.status === "approved" ? (
                      <button
                        type="button"
                        onClick={() => setShowRejectModal(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                      >
                        <ThumbsDown className="h-3.5 w-3.5" />
                        Reject & Learn
                      </button>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveDraft()}
                      className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
                    >
                      Save Draft
                    </button>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleSaveDraft("approved")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/40 bg-orange-500/15 px-3 py-1.5 text-xs font-semibold text-orange-300 hover:bg-orange-500/25 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve to Queue
                    </button>

                    <button
                      type="button"
                      disabled={sending || !recipientEmail}
                      onClick={() =>
                        handleSendNow(
                          activeTab === "f1"
                            ? "follow_up_1"
                            : activeTab === "f2"
                              ? "follow_up_2"
                              : "initial"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      {sending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      {activeTab === "f1"
                        ? "Send Bump #1"
                        : activeTab === "f2"
                          ? "Send Bump #2"
                          : "Send via Gmail"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reject & Learn Modal */}
      {showRejectModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleRejectAndLearn}
            className="w-full max-w-md space-y-3 rounded-2xl border border-white/15 bg-[#11141B] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="text-sm font-semibold text-zinc-100">
                Reject Draft & Teach AI
              </h3>
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              What made this draft weak? Gemini will avoid this mistake in future pitches.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {[
                "Too generic — didn't connect to their real product",
                "Wrong growth hook for their team size/stage",
                "Sounded too salesy or AI-written",
                "Weak proof-of-work match",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRejectReason(preset)}
                  className="rounded-md border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-zinc-300 hover:border-rose-500/40"
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              required
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain why this draft failed..."
              className="w-full rounded-lg border border-white/10 bg-[#090B10] p-2.5 text-xs text-zinc-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Reject & Save Lesson
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
