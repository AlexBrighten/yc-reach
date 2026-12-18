"use client";

import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  Compass,
  Kanban,
  MailCheck,
  Rocket,
  Settings2,
  Sparkles,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { PipelineStats, PublicAppSettings } from "@/lib/types";
import { DiscoverView } from "./DiscoverView";
import { InsightsView } from "./InsightsView";
import { PipelineView } from "./PipelineView";
import { PitchStudioView } from "./PitchStudioView";
import { ProfileSettingsView } from "./ProfileSettingsView";
import { ReviewQueueView } from "./ReviewQueueView";

type TabId = "discover" | "studio" | "queue" | "pipeline" | "insights" | "setup";

export function AppShell() {
  const [activeTab, setActiveTab] = useState<TabId>("discover");
  const [selectedStartupId, setSelectedStartupId] = useState<number | null>(null);
  const [stats, setStats] = useState<PipelineStats | null>(null);
  const [settings, setSettings] = useState<PublicAppSettings | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error";
  } | null>(null);

  const notify = useCallback(
    (message: string, type: "success" | "error" = "success") => {
      setToast({ message, type });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await fetch("/api/health");
      const data = await res.json();
      if (data.stats) setStats(data.stats);
      if (data.settings) setSettings(data.settings);
    } catch {
      // ignore initial transient error
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data.stats) setStats(data.stats);
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => {
        // ignore initial transient error
      });
    return () => {
      active = false;
    };
  }, []);

  function openStudio(startupId: number) {
    setSelectedStartupId(startupId);
    setActiveTab("studio");
  }

  const navItems: Array<{
    id: TabId;
    label: string;
    icon: typeof Compass;
    badge?: number;
  }> = [
    {
      id: "discover",
      label: "Discover YC & US",
      icon: Compass,
      badge: stats?.usStartups || undefined,
    },
    {
      id: "studio",
      label: "Pitch Studio",
      icon: Sparkles,
    },
    {
      id: "queue",
      label: "Review Queue",
      icon: MailCheck,
      badge:
        (stats?.draftsReady ?? 0) + (stats?.approvedQueue ?? 0) > 0
          ? (stats?.approvedQueue ?? 0) || (stats?.draftsReady ?? 0)
          : undefined,
    },
    {
      id: "pipeline",
      label: "Pipeline CRM",
      icon: Kanban,
      badge: stats?.followUpDue || undefined,
    },
    {
      id: "insights",
      label: "Insights & Learning",
      icon: BarChart3,
      badge: stats?.positiveReplies || stats?.learningsCount || undefined,
    },
    {
      id: "setup",
      label: "Profile & Setup",
      icon: Settings2,
    },
  ];

  return (
    <div className="min-h-screen bg-[#090B10] text-zinc-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#090B10]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-600 shadow-lg shadow-orange-500/20">
              <Rocket className="h-4.5 w-4.5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold tracking-tight text-zinc-100 sm:text-base">
                  YC Reach
                </h1>
                <span className="rounded-full border border-orange-500/35 bg-orange-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-orange-300">
                  GTM & Growth Intern
                </span>
              </div>
              <p className="hidden text-[11px] text-zinc-400 sm:block">
                US & Y Combinator Founder Outreach Engine • Local SQLite + Gemini + Gmail SMTP
              </p>
            </div>
          </div>

          {/* Right Status Pills */}
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveTab("insights")}
              className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-emerald-300 hover:bg-emerald-500/20"
              title="Positive Replies vs Total Replies"
            >
              Pos Replies:{" "}
              <span className="font-semibold text-emerald-200">
                {stats?.positiveReplies ?? 0}/{stats?.totalReplies ?? 0}
              </span>
            </button>

            <div className="rounded-lg border border-white/10 bg-[#11141B] px-2.5 py-1.5 font-mono text-zinc-300">
              Quota:{" "}
              <span className="font-semibold text-zinc-100">
                {stats?.sentToday ?? 0}/{stats?.dailySendLimit ?? 25}
              </span>{" "}
              today
            </div>

            <button
              type="button"
              onClick={() => setActiveTab("setup")}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                settings?.hasGeminiKey
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              }`}
            >
              {settings?.hasGeminiKey ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" />
              )}
              {settings?.hasGeminiKey
                ? `Gemini (${settings.geminiModel})`
                : "Add Gemini Key"}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("setup")}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition ${
                settings?.hasGmailPassword
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-white/10 bg-[#11141B] text-zinc-300 hover:bg-white/5"
              }`}
            >
              {settings?.hasGmailPassword ? "Gmail Ready" : "Connect Gmail SMTP"}
            </button>
          </div>
        </div>

        {/* Navigation Strip */}
        <div className="mx-auto flex max-w-[1440px] items-center gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? "bg-orange-500 text-white shadow-sm shadow-orange-500/25"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge ? (
                  <span
                    className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white/10 text-zinc-300"
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
        {activeTab === "discover" ? (
          <DiscoverView
            onOpenStudio={openStudio}
            onStatsUpdated={refreshHealth}
            notify={notify}
          />
        ) : activeTab === "studio" ? (
          <PitchStudioView
            key={selectedStartupId ?? "none"}
            startupId={selectedStartupId}
            onBackToDiscover={() => setActiveTab("discover")}
            onStatsUpdated={refreshHealth}
            notify={notify}
          />
        ) : activeTab === "queue" ? (
          <ReviewQueueView
            onOpenStudio={openStudio}
            onStatsUpdated={refreshHealth}
            notify={notify}
          />
        ) : activeTab === "pipeline" ? (
          <PipelineView
            stats={stats}
            onOpenStudio={openStudio}
            onStatsUpdated={refreshHealth}
            notify={notify}
          />
        ) : activeTab === "insights" ? (
          <InsightsView
            notify={notify}
            onStatsUpdated={refreshHealth}
          />
        ) : (
          <ProfileSettingsView
            onSettingsUpdated={refreshHealth}
            notify={notify}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm">
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-md ${
              toast.type === "error"
                ? "border-rose-500/40 bg-rose-950/90 text-rose-100"
                : "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"
            }`}
          >
            {toast.type === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
