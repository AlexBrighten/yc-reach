"use client";

import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MailCheck,
  MessageSquareCheck,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { OutreachEmail } from "@/lib/types";
import {
  buildGmailComposeUrl,
  EmailStatusBadge,
  formatShortDate,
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
  const [filter, setFilter] = useState<"queue" | "sent" | "all">("queue");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [sendingBatch, setSendingBatch] = useState(false);
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);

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
    return true;
  });

  const approvedVisible = filtered.filter((e) => e.status === "approved");

  function toggleSelect(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleStatusChange(
    emailId: number,
    status: "draft" | "approved" | "replied"
  ) {
    try {
      const res = await fetch(`/api/emails/${emailId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setEmails((prev) => prev.map((e) => (e.id === emailId ? data.email : e)));
      onStatsUpdated();
      notify(`Updated status to ${status}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to update", "error");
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
            Review AI drafts, approve high-conviction pitches, and send sequentially with your daily Gmail reputation cap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["queue", "Review Queue"],
              ["sent", "Sent & Follow-ups"],
              ["all", "All Emails"],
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
                      onClick={() =>
                        setExpandedId(isExpanded ? null : em.id)
                      }
                      className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10"
                    >
                      {isExpanded ? "Hide Body" : "Preview"}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenStudio(em.startupId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10"
                    >
                      <Sparkles className="h-3 w-3 text-orange-400" />
                      Edit in Studio
                    </button>

                    {em.status === "draft" ? (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(em.id, "approved")}
                        className="inline-flex items-center gap-1 rounded-lg border border-orange-500/40 bg-orange-500/15 px-2.5 py-1.5 text-[11px] font-medium text-orange-300 hover:bg-orange-500/25"
                      >
                        <CheckCircle2 className="h-3 w-3" />
                        Approve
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
                        Send Now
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
                        Send Bump #1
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
                        Send Bump #2
                      </button>
                    ) : null}

                    {(em.status === "sent" ||
                      em.status === "follow_up_1_sent" ||
                      em.status === "follow_up_2_sent") ? (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(em.id, "replied")}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/25"
                      >
                        <MessageSquareCheck className="h-3 w-3" />
                        Mark Replied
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
                        Initial Email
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
    </div>
  );
}
