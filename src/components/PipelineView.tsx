"use client";

import {
  Download,
  ExternalLink,
  Loader2,
  Sparkles,
  StickyNote,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { PipelineStage, PipelineStats, Startup } from "@/lib/types";
import { formatShortDate, STAGE_META, StageBadge } from "./ui-helpers";

interface PipelineViewProps {
  stats: PipelineStats | null;
  onOpenStudio: (startupId: number) => void;
  onStatsUpdated: () => void;
  notify: (msg: string, type?: "success" | "error") => void;
}

const STAGES_ORDER: PipelineStage[] = [
  "researched",
  "draft_ready",
  "sent",
  "follow_up_due",
  "replied",
  "interview",
  "archived",
];

export function PipelineView({
  stats,
  onOpenStudio,
  onStatsUpdated,
  notify,
}: PipelineViewProps) {
  const [startups, setStartups] = useState<Startup[]>([]);
  const [loading, setLoading] = useState(true);
  const [stageFilter, setStageFilter] = useState<string>("active_crm");
  const [editingNoteId, setEditingNoteId] = useState<number | null>(null);
  const [noteText, setNoteText] = useState("");

  const fetchPipelineRows = useCallback(async (stage: string) => {
    const sp = new URLSearchParams({
      usOnly: "false",
      limit: "150",
    });
    if (stage !== "all" && stage !== "active_crm") {
      sp.set("stage", stage);
    }
    const res = await fetch(`/api/startups?${sp.toString()}`);
    const data = await res.json();
    const rows = (data.startups ?? []) as Startup[];
    return stage === "active_crm"
      ? rows.filter((r) => r.pipelineStage !== "discovered")
      : rows;
  }, []);

  useEffect(() => {
    let active = true;
    fetchPipelineRows(stageFilter)
      .then((rows) => {
        if (!active) return;
        setStartups(rows);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        notify("Failed to load pipeline", "error");
      });
    return () => {
      active = false;
    };
  }, [stageFilter, fetchPipelineRows, notify]);

  async function handleStageChange(startupId: number, pipelineStage: PipelineStage) {
    try {
      const res = await fetch(`/api/startups/${startupId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pipelineStage }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");
      setStartups((prev) =>
        prev.map((s) => (s.id === startupId ? data.startup : s))
      );
      onStatsUpdated();
      notify(`Moved to ${STAGE_META[pipelineStage].label}.`, "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to update stage", "error");
    }
  }

  async function handleSaveNote(startupId: number) {
    try {
      const res = await fetch(`/api/startups/${startupId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: noteText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save note");
      setStartups((prev) =>
        prev.map((s) => (s.id === startupId ? data.startup : s))
      );
      setEditingNoteId(null);
      notify("Saved note.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to save note", "error");
    }
  }

  return (
    <div className="space-y-4">
      {/* Funnel Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: "Researched", value: stats?.researched ?? 0, sub: "", stage: "researched" },
          { label: "Draft Ready", value: stats?.draftsReady ?? 0, sub: "", stage: "draft_ready" },
          { label: "Sent", value: stats?.sentTotal ?? 0, sub: "", stage: "sent" },
          { label: "Follow-up Due", value: stats?.followUpDue ?? 0, sub: "", stage: "follow_up_due" },
          {
            label: "Total Replies",
            value: stats?.totalReplies ?? stats?.replied ?? 0,
            sub: `${stats?.totalReplyRate ?? 0}% rate`,
            stage: "replied",
          },
          {
            label: "Positive Replies",
            value: stats?.positiveReplies ?? 0,
            sub: `${stats?.positiveReplyRate ?? 0}% pos`,
            stage: "replied",
          },
          { label: "Interviews", value: stats?.interviews ?? 0, sub: "", stage: "interview" },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setStageFilter(card.stage)}
            className={`rounded-xl border p-3.5 text-left transition ${
              stageFilter === card.stage
                ? "border-orange-500/50 bg-orange-500/10"
                : "border-white/10 bg-[#11141B] hover:border-white/20"
            }`}
          >
            <p className="text-[11px] text-zinc-400">{card.label}</p>
            <p className="mt-1 font-mono text-2xl font-bold text-zinc-100">
              {card.value}
            </p>
            {card.sub ? (
              <p className="mt-0.5 font-mono text-[10px] text-emerald-300">
                {card.sub}
              </p>
            ) : null}
          </button>
        ))}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#11141B] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setStageFilter("active_crm")}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              stageFilter === "active_crm"
                ? "bg-orange-500/20 text-orange-300"
                : "bg-white/5 text-zinc-300 hover:bg-white/10"
            }`}
          >
            Active Outreach ({startups.length})
          </button>
          {STAGES_ORDER.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStageFilter(st)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                stageFilter === st
                  ? "bg-orange-500/20 text-orange-300"
                  : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
              }`}
            >
              {STAGE_META[st].label}
            </button>
          ))}
        </div>

        <a
          href="/api/export"
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </a>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex h-52 items-center justify-center rounded-xl border border-white/10 bg-[#11141B]">
          <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
        </div>
      ) : startups.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 bg-[#11141B] p-10 text-center text-xs text-zinc-400">
          No startups in this pipeline stage yet. Enrich or pitch a startup from Discover to start tracking!
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#11141B]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 bg-[#0D1017] text-[11px] uppercase tracking-wider text-zinc-400">
              <tr>
                <th className="px-4 py-3">Startup</th>
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Stage</th>
                <th className="px-4 py-3">Last Touch</th>
                <th className="px-4 py-3">Next Follow-up</th>
                <th className="px-4 py-3">Notes</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {startups.map((s) => (
                <tr key={s.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-zinc-100">{s.name}</span>
                      {s.batch ? (
                        <span className="rounded bg-orange-500/15 px-1.5 py-0.5 font-mono text-[10px] text-orange-300">
                          {s.batch}
                        </span>
                      ) : null}
                      {s.website ? (
                        <a
                          href={s.website}
                          target="_blank"
                          rel="noreferrer"
                          className="text-zinc-500 hover:text-zinc-300"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {s.location || "US"}
                    </p>
                  </td>

                  <td className="px-4 py-3">
                    <p className="text-zinc-200">{s.selectedContactName || "—"}</p>
                    <p className="font-mono text-[11px] text-orange-200/80">
                      {s.selectedContactEmail || "Not set"}
                    </p>
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <StageBadge stage={s.pipelineStage} />
                      <select
                        value={s.pipelineStage}
                        onChange={(e) =>
                          handleStageChange(s.id, e.target.value as PipelineStage)
                        }
                        className="rounded border border-white/10 bg-[#090B10] px-1.5 py-1 text-[11px] text-zinc-300"
                      >
                        <option value="discovered">Discovered</option>
                        {STAGES_ORDER.map((st) => (
                          <option key={st} value={st}>
                            {STAGE_META[st].label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </td>

                  <td className="px-4 py-3 font-mono text-[11px] text-zinc-400">
                    {formatShortDate(s.lastContactedAt)}
                  </td>

                  <td className="px-4 py-3 font-mono text-[11px] text-amber-300">
                    {formatShortDate(s.nextFollowUpAt)}
                  </td>

                  <td className="px-4 py-3 max-w-[220px]">
                    {editingNoteId === s.id ? (
                      <div className="flex gap-1">
                        <input
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                          className="w-full rounded border border-white/15 bg-[#090B10] px-2 py-1 text-[11px] text-zinc-100"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveNote(s.id)}
                          className="rounded bg-orange-500 px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          Save
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(s.id);
                          setNoteText(s.notes || "");
                        }}
                        className="inline-flex items-center gap-1 text-left text-[11px] text-zinc-400 hover:text-zinc-200"
                      >
                        <StickyNote className="h-3 w-3 shrink-0" />
                        <span className="truncate max-w-[170px]">
                          {s.notes || "Add note..."}
                        </span>
                      </button>
                    )}
                  </td>

                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onOpenStudio(s.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-orange-500/15 px-2.5 py-1.5 text-[11px] font-medium text-orange-300 hover:bg-orange-500/25"
                    >
                      <Sparkles className="h-3 w-3" />
                      Studio
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
