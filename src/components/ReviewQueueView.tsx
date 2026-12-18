"use client";

import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MailCheck,
  MessageSquareCheck,
  Send,
  Sparkles,
  ThumbsDown,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { OutreachEmail, ReplyOutcome } from "@/lib/types";
import {
  buildGmailComposeUrl,
  EmailStatusBadge,
  formatShortDate,
  ReplyOutcomeBadge,
} from "./ui-helpers";

interface ReviewQueueViewProps {
  onOpenStudio: (startupId: number) => void;
  onStatsUpdated: () => void;
  notify: (msg: string, type?: "success" | "error") => void;
}

export function ReviewQueueView({
  onOpenStudio,
  onStatsUpdated,
  notify,
}: ReviewQueueViewProps) {
  const [emails, setEmails] = useState<OutreachEmail[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"queue" | "sent" | "rejected" | "all">("queue");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Reply Outcome Modal state
  const [replyTarget, setReplyTarget] = useState<OutreachEmail | null>(null);
  const [replyOutcome, setReplyOutcome] = useState<ReplyOutcome>("positive");
  const [replyNotes, setReplyNotes] = useState("");
  const [moveToInterview, setMoveToInterview] = useState(false);
  const [savingReply, setSavingReply] = useState(false);

  // Reject Draft Modal state
  const [rejectTarget, setRejectTarget] = useState<OutreachEmail | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  const loadEmails = useCallback(async () => {
    try {
      const res = await fetch("/api/emails");
      const data = await res.json();
      setEmails(data.emails ?? []);
    } catch {
      notify("Failed to load email queue", "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    let active = true;
    fetch("/api/emails")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setEmails(data.emails ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        notify("Failed to load email queue", "error");
      });
    return () => {
      active = false;
    };
  }, [notify]);

  const filtered = emails.filter((e) => {
    if (filter === "queue") {
      return e.status === "draft" || e.status === "approved" || e.status === "failed";
    }
    if (filter === "sent") {
      return (
        e.status === "sent" ||
        e.status === "follow_up_1_sent" ||
        e.status === "follow_up_2_sent" ||
        e.status === "replied"
      );
    }
    if (filter === "rejected") {
      return e.status === "rejected";
    }
    return true;
  });

  const approvedVisible = filtered.filter((e) => e.status === "approved");

  function toggleSelect(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleApprove(emailId: number) {
    try {
      const res = await fetch(`/api/emails/${emailId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "approved" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setEmails((prev) => prev.map((e) => (e.id === emailId ? data.email : e)));
      onStatsUpdated();
      notify("Approved draft for sending.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to approve", "error");
    }
  }

  async function handleSaveReplyOutcome(e: React.FormEvent) {
    e.preventDefault();
    if (!replyTarget) return;
    setSavingReply(true);
    try {
      const res = await fetch(`/api/emails/${replyTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "replied",
          replyOutcome,
          replyNotes: replyNotes.trim(),
          moveToInterview,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log reply");
      setEmails((prev) =>
        prev.map((item) => (item.id === replyTarget.id ? data.email : item))
      );
      onStatsUpdated();
      setReplyTarget(null);
      setReplyNotes("");
      setMoveToInterview(false);
      notify(
        replyOutcome === "positive"
          ? "Logged Positive Reply & saved winning pattern to Outreach Memory!"
          : "Logged reply outcome & updated Outreach Memory.",
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to log reply", "error");
    } finally {
      setSavingReply(false);
    }
  }

  async function handleRejectDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    setSavingReply(true);
    try {
      const res = await fetch(`/api/emails/${rejectTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "rejected",
          rejectionReason:
            rejectionReason.trim() || "Rejected draft — avoid this pitch pattern.",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reject");
      setEmails((prev) =>
        prev.map((item) => (item.id === rejectTarget.id ? data.email : item))
      );
      onStatsUpdated();
      setRejectTarget(null);
      setRejectionReason("");
      notify("Rejected draft and logged lesson for Gemini.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to reject", "error");
    } finally {
      setSavingReply(false);
    }
  }

  async function handleSendOne(
    emailId: number,
    step: "initial" | "follow_up_1" | "follow_up_2"
  ) {
    setSendingId(emailId);
    try {
      const res = await fetch(`/api/emails/${emailId}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ step }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Send failed");
      setEmails((prev) => prev.map((e) => (e.id === emailId ? data.email : e)));
      onStatsUpdated();
      notify("Sent email via Gmail SMTP!", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to send", "error");
    } finally {
      setSendingId(null);
    }
  }

  async function handleBatchSend() {
    const idsToSend =
      selectedIds.length > 0
        ? selectedIds
        : approvedVisible.map((e) => e.id);
    if (idsToSend.length === 0) {
      notify("Approve or select at least one email first.", "error");
      return;
    }

    setSendingBatch(true);
    try {
      const res = await fetch("/api/emails", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailIds: idsToSend, step: "initial" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Batch send failed");
      notify(
        `Batch complete: ${data.sentCount} sent, ${data.failedCount} failed.`,
        data.failedCount > 0 ? "error" : "success"
      );
      setSelectedIds([]);
      onStatsUpdated();
      await loadEmails();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Batch send failed", "error");
    } finally {
      setSendingBatch(false);
    }
  }

  async function handleDelete(emailId: number) {
    try {
      await fetch(`/api/emails/${emailId}`, { method: "DELETE" });
      setEmails((prev) => prev.filter((e) => e.id !== emailId));
      onStatsUpdated();
      notify("Draft deleted.", "success");
    } catch {
      notify("Failed to delete draft", "error");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#11141B] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">
            Review & Gmail Send Queue
          </h2>
          <p className="text-xs text-zinc-400">
            Approve drafts, send safely via Gmail SMTP, and classify positive vs. negative replies so Gemini learns what converts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["queue", "Review Queue"],
              ["sent", "Sent & Replies"],
              ["rejected", "Rejected"],
              ["all", "All"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                filter === key
                  ? "bg-orange-500/20 text-orange-300 border border-orange-500/35"
                  : "border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
              }`}
            >
              {label}
            </button>
          ))}

          <button
            type="button"
            disabled={sendingBatch || (selectedIds.length === 0 && approvedVisible.length === 0)}
            onClick={handleBatchSend}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {sendingBatch ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Send{" "}
            {selectedIds.length > 0
              ? `Selected (${selectedIds.length})`
              : `Approved (${approvedVisible.length})`}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex h-52 items-center justify-center rounded-xl border border-white/10 bg-[#11141B]">
          <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#11141B] p-10 text-center">
          <MailCheck className="mb-3 h-9 w-9 text-zinc-600" />
          <h3 className="text-sm font-semibold text-zinc-200">
            No emails in this view
          </h3>
          <p className="mt-1 text-xs text-zinc-400">
            Open any startup in Pitch Studio and generate a tailored cold email to queue it here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((em) => {
            const isExpanded = expandedId === em.id;
            const canSendInitial =
              em.status === "draft" || em.status === "approved" || em.status === "failed";
            const canSendFollowUp1 = em.status === "sent";
            const canSendFollowUp2 = em.status === "follow_up_1_sent";
            const canLogReply =
              em.status === "sent" ||
              em.status === "follow_up_1_sent" ||
              em.status === "follow_up_2_sent" ||
              em.status === "replied";

            return (
              <div
                key={em.id}
                className="rounded-xl border border-white/10 bg-[#11141B] p-4 transition hover:border-white/20"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex items-start gap-3 min-w-0">
                    {canSendInitial ? (
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(em.id)}
                        onChange={() => toggleSelect(em.id)}
                        className="mt-1 rounded border-zinc-700 bg-zinc-900 accent-orange-500"
                      />
                    ) : null}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100">
                          {em.startupName || `Startup #${em.startupId}`}
                        </span>
                        {em.startupBatch ? (
                          <span className="rounded bg-orange-500/15 px-1.5 py-0.5 font-mono text-[10px] text-orange-300">
                            {em.startupBatch}
                          </span>
                        ) : null}
                        <EmailStatusBadge status={em.status} />
                        <ReplyOutcomeBadge outcome={em.replyOutcome} />
                        {em.hookCategory ? (
                          <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-300">
                            {em.hookCategory}
                          </span>
                        ) : null}
                        <span className="font-mono text-[11px] text-zinc-400">
                          {em.wordCount}w • Score {em.personalizationScore}
                        </span>
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span className="text-zinc-200">{em.recipientName}</span>
                        <span className="font-mono text-orange-200/90">
                          &lt;{em.recipientEmail || "missing email"}&gt;
                        </span>
                        {em.sentAt ? (
                          <span>• Sent {formatShortDate(em.sentAt)}</span>
                        ) : null}
                      </div>

                      <p className="mt-1.5 text-xs font-medium text-zinc-200">
                        Subject: {em.subject}
                      </p>

                      {em.replyNotes ? (
                        <p className="mt-1 text-[11px] text-emerald-300/90">
                          Reply Note: {em.replyNotes}
                        </p>
                      ) : null}
                      {em.rejectionReason ? (
                        <p className="mt-1 text-[11px] text-rose-300/90">
                          Rejection Lesson: {em.rejectionReason}
                        </p>
                      ) : null}
                      {em.errorMessage ? (
                        <p className="mt-1 text-[11px] text-rose-400">
                          Error: {em.errorMessage}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : em.id)}
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10"
                    >
                      {isExpanded ? "Hide" : "Preview"}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenStudio(em.startupId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10"
                    >
                      <Sparkles className="h-3 w-3 text-orange-400" />
                      Studio
                    </button>

                    {em.status === "draft" ? (
                      <button
                        type="button"
                        onClick={() => handleApprove(em.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-500/40 bg-orange-500/15 px-2.5 py-1.5 text-[11px] font-medium text-orange-300 hover:bg-orange-500/25"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Approve
                      </button>
                    ) : null}

                    {em.status === "draft" || em.status === "approved" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setRejectTarget(em);
                          setRejectionReason("");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/20"
                      >
                        <ThumbsDown className="h-3 w-3" />
                        Reject
                      </button>
                    ) : null}

                    {canSendInitial ? (
                      <button
                        type="button"
                        disabled={sendingId === em.id || !em.recipientEmail}
                        onClick={() => handleSendOne(em.id, "initial")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        {sendingId === em.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Send className="h-3 w-3" />
                        )}
                        Send
                      </button>
                    ) : null}

                    {canSendFollowUp1 ? (
                      <button
                        type="button"
                        disabled={sendingId === em.id}
                        onClick={() => handleSendOne(em.id, "follow_up_1")}
                        className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                      >
                        <Send className="h-3 w-3" />
                        Bump #1
                      </button>
                    ) : null}

                    {canSendFollowUp2 ? (
                      <button
                        type="button"
                        disabled={sendingId === em.id}
                        onClick={() => handleSendOne(em.id, "follow_up_2")}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                      >
                        <Send className="h-3 w-3" />
                        Bump #2
                      </button>
                    ) : null}

                    {canLogReply ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReplyTarget(em);
                          setReplyOutcome(
                            em.replyOutcome !== "none" ? em.replyOutcome : "positive"
                          );
                          setReplyNotes(em.replyNotes || "");
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <MessageSquareCheck className="h-3 w-3" />
                        {em.status === "replied" ? "Edit Reply" : "Log Reply"}
                      </button>
                    ) : null}

                    <a
                      href={buildGmailComposeUrl({
                        to: em.recipientEmail,
                        subject: em.subject,
                        body: em.body,
                      })}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                      title="Open in Gmail Web Compose"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDelete(em.id)}
                      className="rounded-lg border border-white/10 p-1.5 text-zinc-500 hover:border-rose-500/30 hover:text-rose-400"
                      title="Delete Draft"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {isExpanded ? (
                  <div className="mt-3 grid grid-cols-1 gap-3 border-t border-white/10 pt-3 md:grid-cols-2">
                    <div className="rounded-lg bg-[#090B10] p-3">
                      <p className="mb-1 text-[11px] font-semibold text-zinc-400">
                        Initial Email ({em.angleUsed || "Custom"})
                      </p>
                      <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-200">
                        {em.body}
                      </pre>
                    </div>
                    <div className="space-y-2">
                      <div className="rounded-lg bg-[#090B10] p-3">
                        <p className="mb-1 text-[11px] font-semibold text-zinc-400">
                          Follow-up #1 (Day 3)
                        </p>
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-300">
                          {em.followUp1Body}
                        </pre>
                      </div>
                      <div className="rounded-lg bg-[#090B10] p-3">
                        <p className="mb-1 text-[11px] font-semibold text-zinc-400">
                          Follow-up #2 (Day 7)
                        </p>
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-zinc-300">
                          {em.followUp2Body}
                        </pre>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Log Reply Outcome Modal */}
      {replyTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveReplyOutcome}
            className="w-full max-w-md space-y-3 rounded-2xl border border-white/15 bg-[#11141B] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Classify Reply — {replyTarget.startupName}
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Tracks positive vs. total reply rates and updates AI Outreach Memory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["positive", "Positive / Chat Booked"],
                  ["neutral_referral", "Referral / Neutral"],
                  ["not_now", "Not Hiring Right Now"],
                  ["negative", "Hard Rejection / No"],
                  ["bounced", "Bounced"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setReplyOutcome(val)}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition ${
                    replyOutcome === val
                      ? val === "positive"
                        ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                        : "border-orange-500 bg-orange-500/20 text-orange-200"
                      : "border-white/10 bg-[#090B10] text-zinc-300 hover:bg-white/5"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">
                What worked or why did they reply/decline? (Saved to Outreach Memory)
              </label>
              <textarea
                rows={3}
                value={replyNotes}
                onChange={(e) => setReplyNotes(e.target.value)}
                placeholder={
                  replyOutcome === "positive"
                    ? "e.g. Founder loved the 15-lead ICP teardown and asked for a 15-min call."
                    : "e.g. Said they only hire senior engineers right now, or email felt too long."
                }
                className="w-full rounded-lg border border-white/10 bg-[#090B10] p-2.5 text-xs text-zinc-100"
              />
            </div>

            {replyOutcome === "positive" ? (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-emerald-300">
                <input
                  type="checkbox"
                  checked={moveToInterview}
                  onChange={(e) => setMoveToInterview(e.target.checked)}
                  className="rounded border-zinc-700 bg-zinc-900 accent-emerald-500"
                />
                Move {replyTarget.startupName} directly to Interview stage
              </label>
            ) : null}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReply}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                {savingReply ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Save Outcome
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Reject & Learn Modal */}
      {rejectTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleRejectDraft}
            className="w-full max-w-md space-y-3 rounded-2xl border border-white/15 bg-[#11141B] p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <h3 className="text-sm font-semibold text-zinc-100">
                Reject Pitch — {rejectTarget.startupName}
              </h3>
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Capture why this pitch didn&apos;t pass review so Gemini avoids repeating it.
            </p>
            <textarea
              required
              rows={3}
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="e.g. Generic opener, wrong founder persona, or ungrounded growth claim..."
              className="w-full rounded-lg border border-white/10 bg-[#090B10] p-2.5 text-xs text-zinc-100"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingReply}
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
