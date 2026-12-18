"use client";

import {
  AlertOctagon,
  BarChart3,
  Brain,
  Loader2,
  Plus,
  ThumbsUp,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type {
  HookPerformanceRow,
  OutreachLearning,
  PipelineStats,
} from "@/lib/types";

interface InsightsViewProps {
  notify: (msg: string, type?: "success" | "error") => void;
  onStatsUpdated: () => void;
}

const HOOK_CATEGORY_OPTIONS = [
  "Outbound Lead Gen",
  "PLG Onboarding & Activation",
  "Content & Social Distribution",
  "Enterprise / Sales Enablement",
  "Competitive / Market Teardown",
  "Founder Ops & Launch",
  "Custom",
];

export function InsightsView({ notify, onStatsUpdated }: InsightsViewProps) {
  const [stats, setStats] = useState<PipelineStats | null>(null);
  const [hooks, setHooks] = useState<HookPerformanceRow[]>([]);
  const [learnings, setLearnings] = useState<OutreachLearning[]>([]);
  const [loading, setLoading] = useState(true);

  const [newKind, setNewKind] = useState<"win_pattern" | "rejection_lesson">(
    "win_pattern"
  );
  const [newCategory, setNewCategory] = useState("Outbound Lead Gen");
  const [newSummary, setNewSummary] = useState("");
  const [newSnippet, setNewSnippet] = useState("");
  const [savingLearning, setSavingLearning] = useState(false);

  const refreshData = useCallback(async () => {
    const res = await fetch("/api/analytics");
    const data = await res.json();
    setStats(data.stats ?? null);
    setHooks(data.hookPerformance ?? []);
    setLearnings(data.learnings ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/analytics")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        setStats(data.stats ?? null);
        setHooks(data.hookPerformance ?? []);
        setLearnings(data.learnings ?? []);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        notify("Failed to load analytics & learnings", "error");
      });
    return () => {
      active = false;
    };
  }, [notify]);

  async function handleAddLearning(e: React.FormEvent) {
    e.preventDefault();
    if (!newSummary.trim()) return;
    setSavingLearning(true);
    try {
      const res = await fetch("/api/learnings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: newKind,
          hookCategory: newCategory,
          patternSummary: newSummary.trim(),
          exampleSnippet: newSnippet.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save learning");
      setNewSummary("");
      setNewSnippet("");
      await refreshData();
      onStatsUpdated();
      notify("Added lesson to Outreach Memory.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save", "error");
    } finally {
      setSavingLearning(false);
    }
  }

  async function handleDeleteLearning(id: number) {
    try {
      await fetch(`/api/learnings?id=${id}`, { method: "DELETE" });
      setLearnings((prev) => prev.filter((l) => l.id !== id));
      onStatsUpdated();
      notify("Removed lesson.", "success");
    } catch {
      notify("Failed to remove lesson", "error");
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-white/10 bg-[#11141B]">
        <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
      </div>
    );
  }

  const wins = learnings.filter((l) => l.kind === "win_pattern");
  const rejections = learnings.filter((l) => l.kind === "rejection_lesson");

  return (
    <div className="space-y-5">
      {/* Top Reply Quality & Conversion Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-[#11141B] p-4">
          <p className="text-[11px] text-zinc-400">Sent Sequences</p>
          <p className="mt-1 font-mono text-2xl font-bold text-zinc-100">
            {stats?.sentTotal ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-zinc-500">
            {stats?.followUpDue ?? 0} follow-up(s) due
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#11141B] p-4">
          <p className="text-[11px] text-zinc-400">Total Replies</p>
          <p className="mt-1 font-mono text-2xl font-bold text-sky-300">
            {stats?.totalReplies ?? 0}
          </p>
          <p className="mt-1 font-mono text-[11px] text-zinc-400">
            {stats?.totalReplyRate ?? 0}% total reply rate
          </p>
        </div>

        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
          <p className="text-[11px] font-medium text-emerald-300">
            Positive Replies (Conversations)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-200">
            {stats?.positiveReplies ?? 0}
          </p>
          <p className="mt-1 font-mono text-[11px] text-emerald-300/90">
            {stats?.positiveReplyRate ?? 0}% positive rate
          </p>
        </div>

        <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-4">
          <p className="text-[11px] text-rose-300">Negative / Not Now</p>
          <p className="mt-1 font-mono text-2xl font-bold text-rose-200">
            {stats?.negativeReplies ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-zinc-400">
            Excluded from positive rate
          </p>
        </div>

        <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 p-4">
          <p className="text-[11px] text-orange-300">Interviews & Memory</p>
          <p className="mt-1 font-mono text-2xl font-bold text-orange-200">
            {stats?.interviews ?? 0}
          </p>
          <p className="mt-1 text-[11px] text-orange-300/80">
            {learnings.length} AI learning rule(s) active
          </p>
        </div>
      </div>

      {/* Growth Hook Conversion Leaderboard */}
      <div className="rounded-xl border border-white/10 bg-[#11141B] p-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-orange-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Growth Hook Conversion Tracker
              </h2>
              <p className="text-[11px] text-zinc-400">
                Measures which GTM/Growth angles actually generate founder conversations vs. total replies.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300">
            <TrendingUp className="h-3 w-3 text-emerald-400" />
            Fed directly into Gemini prompt
          </span>
        </div>

        {hooks.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-400">
            Generate and send pitches in Pitch Studio & Review Queue to see hook conversion metrics here.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-zinc-400">
                <tr>
                  <th className="py-2.5 pr-4">Hook Category</th>
                  <th className="px-3 py-2.5 text-right">Drafted</th>
                  <th className="px-3 py-2.5 text-right">Sent</th>
                  <th className="px-3 py-2.5 text-right">Total Replies</th>
                  <th className="px-3 py-2.5 text-right text-emerald-300">
                    Positive Replies
                  </th>
                  <th className="px-3 py-2.5 text-right">Positive Rate</th>
                  <th className="px-3 py-2.5 text-right">Avg Quality</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {hooks.map((row) => (
                  <tr key={row.hookCategory} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-zinc-100">
                      {row.hookCategory}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-zinc-400">
                      {row.draftedCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-zinc-200">
                      {row.sentCount}
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-sky-300">
                      {row.totalReplies} ({row.replyRate}%)
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-semibold text-emerald-300">
                      {row.positiveReplies}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            className="h-full bg-emerald-500"
                            style={{ width: `${Math.min(100, row.positiveReplyRate)}%` }}
                          />
                        </div>
                        <span className="font-mono text-emerald-300">
                          {row.positiveReplyRate}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono text-zinc-300">
                      {row.avgScore}/100
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Closed-Loop Outreach Memory */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Winning Patterns */}
            <div className="rounded-xl border border-emerald-500/25 bg-[#11141B] p-4">
              <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
                <ThumbsUp className="h-4 w-4 text-emerald-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                  Winning Patterns ({wins.length})
                </h3>
              </div>
              <div className="mt-3 space-y-2.5">
                {wins.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Log a reply as &ldquo;Positive Reply&rdquo; or add a rule manually — Gemini will mirror what worked.
                  </p>
                ) : (
                  wins.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-lg border border-emerald-500/20 bg-[#090B10] p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                            {w.hookCategory || "Win"}
                          </span>
                          {w.startupName ? (
                            <span className="text-[11px] text-zinc-400">
                              @ {w.startupName}
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteLearning(w.id)}
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-1.5 text-zinc-200">{w.patternSummary}</p>
                      {w.exampleSnippet ? (
                        <p className="mt-1.5 line-clamp-3 rounded bg-white/[0.03] p-2 font-mono text-[10px] text-zinc-400">
                          {w.exampleSnippet}
                        </p>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Rejection Lessons */}
            <div className="rounded-xl border border-rose-500/25 bg-[#11141B] p-4">
              <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
                <AlertOctagon className="h-4 w-4 text-rose-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-300">
                  Rejection Lessons ({rejections.length})
                </h3>
              </div>
              <div className="mt-3 space-y-2.5">
                {rejections.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Reject a weak draft or log a negative reply — Gemini automatically avoids those phrasing/persona mistakes next time.
                  </p>
                ) : (
                  rejections.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg border border-rose-500/20 bg-[#090B10] p-3 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                            {r.hookCategory || "Avoid"}
                          </span>
                          {r.startupName ? (
                            <span className="text-[11px] text-zinc-400">
                              @ {r.startupName}
                            </span>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteLearning(r.id)}
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-1.5 text-zinc-200">{r.patternSummary}</p>
                      {r.exampleSnippet ? (
                        <p className="mt-1.5 line-clamp-3 rounded bg-white/[0.03] p-2 font-mono text-[10px] text-zinc-400">
                          {r.exampleSnippet}
                        </p>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Add Explicit Learning Rule */}
        <form
          onSubmit={handleAddLearning}
          className="space-y-3 rounded-xl border border-white/10 bg-[#11141B] p-4 lg:col-span-4"
        >
          <div className="flex items-center gap-2 border-b border-white/10 pb-2.5">
            <Brain className="h-4 w-4 text-orange-400" />
            <div>
              <h3 className="text-xs font-semibold text-zinc-100">
                Teach Outreach Memory
              </h3>
              <p className="text-[11px] text-zinc-400">
                Add explicit rules injected into every future Gemini pitch.
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Lesson Type
            </label>
            <select
              value={newKind}
              onChange={(e) =>
                setNewKind(e.target.value as "win_pattern" | "rejection_lesson")
              }
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-zinc-100"
            >
              <option value="win_pattern">Winning Pattern (Do More)</option>
              <option value="rejection_lesson">Rejection Lesson (Avoid)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Hook Category
            </label>
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-zinc-100"
            >
              {HOOK_CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Rule / Takeaway *
            </label>
            <textarea
              required
              rows={3}
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="e.g. Founders reply 2x more when I offer a 15-lead ICP list in the CTA rather than asking for a generic chat."
              className="w-full rounded-lg border border-white/10 bg-[#090B10] p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Example Snippet (Optional)
            </label>
            <textarea
              rows={2}
              value={newSnippet}
              onChange={(e) => setNewSnippet(e.target.value)}
              placeholder="Exact line to mirror or avoid..."
              className="w-full rounded-lg border border-white/10 bg-[#090B10] p-2 text-xs text-zinc-300 placeholder:text-zinc-500"
            />
          </div>

          <button
            type="submit"
            disabled={savingLearning || !newSummary.trim()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-orange-500 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-400 disabled:opacity-50"
          >
            {savingLearning ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            Save to Outreach Memory
          </button>
        </form>
      </div>
    </div>
  );
}
