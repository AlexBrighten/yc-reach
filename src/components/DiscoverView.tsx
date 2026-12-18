"use client";

import {
  Building2,
  ExternalLink,
  Filter,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Startup } from "@/lib/types";
import { StageBadge } from "./ui-helpers";

interface DiscoverViewProps {
  onOpenStudio: (startupId: number) => void;
  onStatsUpdated: () => void;
  notify: (msg: string, type?: "success" | "error") => void;
}

export function DiscoverView({
  onOpenStudio,
  onStatsUpdated,
  notify,
}: DiscoverViewProps) {
  const [startups, setStartups] = useState<Startup[]>([]);
  const [total, setTotal] = useState(0);
  const [batches, setBatches] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [researchingId, setResearchingId] = useState<number | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [batch, setBatch] = useState("all");
  const [teamSize, setTeamSize] = useState<"any" | "tiny" | "seed" | "growth">("tiny");
  const [industry, setIndustry] = useState("all");
  const [usOnly, setUsOnly] = useState(true);
  const [hiringOnly, setHiringOnly] = useState(false);

  // Add custom startup modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [customForm, setCustomForm] = useState({
    name: "",
    website: "",
    location: "San Francisco, CA, USA",
    batch: "Seed / US Startup",
    oneLiner: "",
    industry: "B2B",
    teamSize: "8",
    founderName: "",
    founderTitle: "Co-founder & CEO",
    founderEmail: "",
  });
  const [addingCustom, setAddingCustom] = useState(false);

  const loadStartups = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        usOnly: String(usOnly),
        hiringOnly: String(hiringOnly),
        teamSize,
        limit: "80",
      });
      if (search.trim()) sp.set("search", search.trim());
      if (batch !== "all") sp.set("batch", batch);
      if (industry !== "all") sp.set("industry", industry);

      const res = await fetch(`/api/startups?${sp.toString()}`);
      const data = await res.json();
      setStartups(data.startups ?? []);
      setTotal(data.total ?? 0);
      setBatches(data.batches ?? []);
    } catch {
      notify("Failed to load startups", "error");
    } finally {
      setLoading(false);
    }
  }, [search, batch, teamSize, industry, usOnly, hiringOnly, notify]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStartups();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadStartups]);

  async function handleSync(preset: "recent_batches" | "hiring" | "all") {
    setSyncing(preset);
    try {
      const res = await fetch("/api/startups/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset, usOnly, activeOnly: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sync failed");
      notify(
        `Synced ${data.kept} US YC startups (${data.inserted} new, ${data.updated} updated).`,
        "success"
      );
      onStatsUpdated();
      await loadStartups();
    } catch (err) {
      notify(err instanceof Error ? err.message : "YC sync failed", "error");
    } finally {
      setSyncing(null);
    }
  }

  async function handleEnrich(startupId: number) {
    setResearchingId(startupId);
    try {
      const res = await fetch(`/api/startups/${startupId}/research`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Research failed");
      setStartups((prev) =>
        prev.map((s) => (s.id === startupId ? data.startup : s))
      );
      onStatsUpdated();
      notify(
        `Found ${data.startup.founders?.length ?? 0} founder(s) & MX status for ${data.startup.name}.`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Research failed", "error");
    } finally {
      setResearchingId(null);
    }
  }

  async function handleAddCustom(e: React.FormEvent) {
    e.preventDefault();
    setAddingCustom(true);
    try {
      const res = await fetch("/api/startups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...customForm,
          teamSize: customForm.teamSize ? Number(customForm.teamSize) : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add startup");
      notify(`Added ${data.startup.name}. Opening Pitch Studio...`, "success");
      setShowAddModal(false);
      setCustomForm({
        name: "",
        website: "",
        location: "San Francisco, CA, USA",
        batch: "Seed / US Startup",
        oneLiner: "",
        industry: "B2B",
        teamSize: "8",
        founderName: "",
        founderTitle: "Co-founder & CEO",
        founderEmail: "",
      });
      onStatsUpdated();
      onOpenStudio(data.startup.id);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to add startup", "error");
    } finally {
      setAddingCustom(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Action & Sync Bar */}
      <div className="flex flex-col gap-4 rounded-xl border border-white/10 bg-[#11141B] p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-zinc-100">
            US & YC Startup Discovery
          </h2>
          <p className="text-xs text-zinc-400">
            Target 1–10 person YC startups where founders run GTM directly — zero formal intern job posting required.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncing !== null}
            onClick={() => handleSync("recent_batches")}
            className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-orange-400 disabled:opacity-50"
          >
            {syncing === "recent_batches" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Sync Latest YC Batches
          </button>

          <button
            type="button"
            disabled={syncing !== null}
            onClick={() => handleSync("hiring")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
          >
            {syncing === "hiring" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-orange-400" />
            )}
            Sync Hiring YC
          </button>

          <button
            type="button"
            disabled={syncing !== null}
            onClick={() => handleSync("all")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/10 disabled:opacity-50"
          >
            {syncing === "all" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : null}
            Sync All YC (6.4k)
          </button>

          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-orange-500/35 bg-orange-500/10 px-3 py-2 text-xs font-medium text-orange-300 transition hover:bg-orange-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Any US Startup
          </button>
        </div>
      </div>

      {/* Filters Row */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-[#11141B] p-3.5 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search startup, AI agent, fintech, SF, NYC..."
            className="w-full rounded-lg border border-white/10 bg-[#090B10] py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500/60 focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <select
            value={batch}
            onChange={(e) => setBatch(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-zinc-200 focus:border-orange-500/60 focus:outline-none"
          >
            <option value="all">All Batches</option>
            {batches.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={teamSize}
            onChange={(e) =>
              setTeamSize(e.target.value as "any" | "tiny" | "seed" | "growth")
            }
            className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-zinc-200 focus:border-orange-500/60 focus:outline-none"
          >
            <option value="any">Any Team Size</option>
            <option value="tiny">1–10 (Founder GTM)</option>
            <option value="seed">11–50 (First Growth)</option>
            <option value="growth">50+ (Scale-up)</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <select
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-zinc-200 focus:border-orange-500/60 focus:outline-none"
          >
            <option value="all">All Industries</option>
            <option value="B2B">B2B SaaS</option>
            <option value="AI">AI / Generative AI</option>
            <option value="Developer Tools">Developer Tools</option>
            <option value="Fintech">Fintech</option>
            <option value="Consumer">Consumer</option>
            <option value="Healthcare">Healthcare</option>
            <option value="Marketplace">Marketplace</option>
          </select>
        </div>

        <div className="flex items-center justify-between gap-2 md:col-span-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={usOnly}
              onChange={(e) => setUsOnly(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 accent-orange-500"
            />
            US Only
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-zinc-300">
            <input
              type="checkbox"
              checked={hiringOnly}
              onChange={(e) => setHiringOnly(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 accent-orange-500"
            />
            Hiring
          </label>
        </div>
      </div>

      {/* Results Summary */}
      <div className="flex items-center justify-between text-xs text-zinc-400">
        <div className="flex items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-zinc-500" />
          <span>
            Showing <strong className="text-zinc-200">{startups.length}</strong> of{" "}
            <strong className="text-zinc-200">{total}</strong> matching startups
          </span>
        </div>
        {teamSize === "tiny" ? (
          <button
            type="button"
            onClick={() => setTeamSize("any")}
            className="text-orange-400 hover:text-orange-300"
          >
            Showing 1–10 person startups • Show all sizes
          </button>
        ) : null}
      </div>

      {/* Empty State vs List */}
      {loading ? (
        <div className="flex h-56 items-center justify-center rounded-xl border border-white/10 bg-[#11141B]">
          <div className="flex items-center gap-2 text-sm text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
            Loading startup database...
          </div>
        </div>
      ) : startups.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#11141B] p-10 text-center">
          <Building2 className="mb-3 h-10 w-10 text-orange-400/80" />
          <h3 className="text-base font-semibold text-zinc-100">
            No startups match this filter yet
          </h3>
          <p className="mt-1 max-w-md text-xs text-zinc-400">
            Click &ldquo;Sync Latest YC Batches&rdquo; to pull active US-based Y Combinator companies (F26, S26, W26, F25, S25, W25, etc.) directly into your local SQLite workspace, or add any custom US startup.
          </p>
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={() => handleSync("recent_batches")}
              className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-400"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync Live US YC Startups
            </button>
            <button
              type="button"
              onClick={() => {
                setTeamSize("any");
                setBatch("all");
                setIndustry("all");
                setHiringOnly(false);
                setSearch("");
              }}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5"
            >
              Reset Filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {startups.map((s) => (
            <div
              key={s.id}
              className="group flex flex-col justify-between rounded-xl border border-white/10 bg-[#11141B] p-4 transition hover:border-orange-500/40 hover:bg-[#141822]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {s.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={s.logoUrl}
                        alt={s.name}
                        className="h-10 w-10 shrink-0 rounded-lg border border-white/10 bg-white object-contain p-0.5"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-orange-500/30 bg-orange-500/15 font-mono text-sm font-bold text-orange-300">
                        {s.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-zinc-100">
                          {s.name}
                        </h3>
                        {s.website ? (
                          <a
                            href={s.website}
                            target="_blank"
                            rel="noreferrer"
                            className="text-zinc-500 hover:text-zinc-300"
                            title={s.website}
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {s.batch ? (
                          <span className="rounded bg-orange-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-orange-300">
                            {s.batch}
                          </span>
                        ) : null}
                        {s.isHiring ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                            Hiring
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <StageBadge stage={s.pipelineStage} />
                </div>

                <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-zinc-300">
                  {s.oneLiner || s.longDescription || "No description provided."}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                  {s.location ? (
                    <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                      <MapPin className="h-3 w-3 text-zinc-500 shrink-0" />
                      <span className="truncate">{s.location}</span>
                    </span>
                  ) : null}
                  {s.teamSize !== null ? (
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3 text-zinc-500" />
                      {s.teamSize} {s.teamSize === 1 ? "person" : "people"}
                    </span>
                  ) : null}
                </div>

                {s.tags.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {s.tags.slice(0, 4).map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-white/10 bg-white/[0.03] px-1.5 py-0.5 text-[10px] text-zinc-400"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/5 pt-3">
                <div className="min-w-0 text-[11px] text-zinc-400">
                  {s.founders.length > 0 ? (
                    <span className="truncate block text-emerald-300/90">
                      {s.founders.length} founder(s) •{" "}
                      {s.signalEvents?.length
                        ? `${s.signalEvents.length} signals • `
                        : ""}
                      {s.selectedContactEmail || s.founders[0]?.name}
                    </span>
                  ) : (
                    <span className="font-mono text-zinc-500">
                      {s.domain || "No domain"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={researchingId === s.id}
                    onClick={() => handleEnrich(s.id)}
                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 transition hover:bg-white/10 disabled:opacity-50"
                  >
                    {researchingId === s.id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : s.researchedAt ? (
                      "Re-Enrich"
                    ) : (
                      "Enrich"
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStudio(s.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-orange-500/90 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-orange-500"
                  >
                    <Sparkles className="h-3 w-3" />
                    Pitch Studio
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Custom US Startup Modal */}
      {showAddModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-white/15 bg-[#11141B] p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-100">
                  Add Custom US Startup
                </h3>
                <p className="text-xs text-zinc-400">
                  Add any US seed/Series A startup (a16z, Sequoia, Techstars, indie) to research & pitch.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleAddCustom} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Startup Name *
                  </label>
                  <input
                    required
                    value={customForm.name}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, name: e.target.value }))
                    }
                    placeholder="e.g. Clay"
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Website URL *
                  </label>
                  <input
                    required
                    value={customForm.website}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, website: e.target.value }))
                    }
                    placeholder="https://clay.com"
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                  What they do (One-liner)
                </label>
                <input
                  value={customForm.oneLiner}
                  onChange={(e) =>
                    setCustomForm((f) => ({ ...f, oneLiner: e.target.value }))
                  }
                  placeholder="AI data enrichment & outbound GTM workflows"
                  className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    US Location
                  </label>
                  <input
                    value={customForm.location}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, location: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Stage / Cohort
                  </label>
                  <input
                    value={customForm.batch}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, batch: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Team Size
                  </label>
                  <input
                    type="number"
                    value={customForm.teamSize}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, teamSize: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Founder / Head of Growth (Optional)
                  </label>
                  <input
                    value={customForm.founderName}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, founderName: e.target.value }))
                    }
                    placeholder="Jane Doe"
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Direct Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={customForm.founderEmail}
                    onChange={(e) =>
                      setCustomForm((f) => ({ ...f, founderEmail: e.target.value }))
                    }
                    placeholder="jane@startup.com"
                    className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-300 hover:bg-white/5"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingCustom}
                  className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-400 disabled:opacity-50"
                >
                  {addingCustom ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Add & Open Studio
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
