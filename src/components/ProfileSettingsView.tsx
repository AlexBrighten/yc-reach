"use client";

import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  Save,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useState } from "react";
import type {
  CandidateProfile,
  ProofOfWorkItem,
  PublicAppSettings,
} from "@/lib/types";

interface ProfileSettingsViewProps {
  onSettingsUpdated: () => void;
  notify: (msg: string, type?: "success" | "error") => void;
}

const GEMINI_MODELS = [
  { id: "gemini-2.5-flash", label: "gemini-2.5-flash (Recommended Default)" },
  { id: "gemini-3.5-flash", label: "gemini-3.5-flash (Fast Next-Gen)" },
  { id: "gemini-3.8-flash", label: "gemini-3.8-flash (Newest Flash)" },
  { id: "gemini-2.5-pro", label: "gemini-2.5-pro (Higher Reasoning)" },
  { id: "gemini-4-hydrogen", label: "gemini-4-hydrogen (Frontier Gemini 4)" },
];

export function ProfileSettingsView({
  onSettingsUpdated,
  notify,
}: ProfileSettingsViewProps) {
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [settings, setSettings] = useState<PublicAppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [testingGmail, setTestingGmail] = useState(false);

  // Settings form state
  const [geminiApiKey, setGeminiApiKey] = useState("__KEEP__");
  const [geminiModel, setGeminiModel] = useState("gemini-2.5-flash");
  const [customModel, setCustomModel] = useState("");
  const [gmailUser, setGmailUser] = useState("");
  const [gmailAppPassword, setGmailAppPassword] = useState("__KEEP__");
  const [senderName, setSenderName] = useState("");
  const [dailySendLimit, setDailySendLimit] = useState(25);
  const [sendDelaySeconds, setSendDelaySeconds] = useState(8);

  useEffect(() => {
    let active = true;
    Promise.all([fetch("/api/profile"), fetch("/api/settings")])
      .then(async ([pRes, sRes]) => ({
        pData: await pRes.json(),
        sData: await sRes.json(),
      }))
      .then(({ pData, sData }) => {
        if (!active) return;
        setProfile(pData.profile);
        setSettings(sData.settings);

        const m = sData.settings?.geminiModel || "gemini-2.5-flash";
        if (GEMINI_MODELS.some((x) => x.id === m)) {
          setGeminiModel(m);
          setCustomModel("");
        } else {
          setGeminiModel("custom");
          setCustomModel(m);
        }
        setGmailUser(sData.settings?.gmailUser || "");
        setSenderName(sData.settings?.senderName || "");
        setDailySendLimit(sData.settings?.dailySendLimit ?? 25);
        setSendDelaySeconds(sData.settings?.sendDelaySeconds ?? 8);
        setGeminiApiKey("__KEEP__");
        setGmailAppPassword("__KEEP__");
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        notify("Failed to load profile & settings", "error");
      });
    return () => {
      active = false;
    };
  }, [notify]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingProfile(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save profile");
      setProfile(data.profile);
      notify("Saved candidate profile & proof-of-work vault!", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Save failed", "error");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const resolvedModel =
        geminiModel === "custom"
          ? customModel.trim() || "gemini-2.5-flash"
          : geminiModel;

      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          geminiApiKey,
          geminiModel: resolvedModel,
          gmailUser,
          gmailAppPassword,
          senderName,
          dailySendLimit,
          sendDelaySeconds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      setSettings(data.settings);
      setGeminiApiKey("__KEEP__");
      setGmailAppPassword("__KEEP__");
      onSettingsUpdated();
      notify("Saved Gemini & Gmail SMTP settings.", "success");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Settings save failed", "error");
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleTest(action: "test_gemini" | "test_gmail") {
    if (action === "test_gemini") setTestingGemini(true);
    else setTestingGmail(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Connection test failed");
      }
      notify(
        action === "test_gemini"
          ? `Gemini OK (${data.model}): ${data.reply}`
          : `Gmail SMTP verified for ${data.gmailUser}!`,
        "success"
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Test failed", "error");
    } finally {
      setTestingGemini(false);
      setTestingGmail(false);
    }
  }

  function addProofOfWork() {
    if (!profile) return;
    const nextItem: ProofOfWorkItem = {
      id: `pow-${Date.now()}`,
      title: "New Growth / GTM Project",
      metric: "Quantified result (e.g. +35% signups or 20 demos booked)",
      summary: "Describe what you built or shipped and how you acquired users.",
      tags: ["GTM", "Growth"],
    };
    setProfile({
      ...profile,
      proofOfWork: [...profile.proofOfWork, nextItem],
    });
  }

  function updatePow(idx: number, patch: Partial<ProofOfWorkItem>) {
    if (!profile) return;
    const copy = [...profile.proofOfWork];
    copy[idx] = { ...copy[idx], ...patch };
    setProfile({ ...profile, proofOfWork: copy });
  }

  function removePow(idx: number) {
    if (!profile) return;
    setProfile({
      ...profile,
      proofOfWork: profile.proofOfWork.filter((_, i) => i !== idx),
    });
  }

  if (loading || !profile) {
    return (
      <div className="flex h-64 items-center justify-center rounded-xl border border-white/10 bg-[#11141B]">
        <Loader2 className="h-5 w-5 animate-spin text-orange-400" />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* LEFT: Candidate Profile & Proof-of-Work Vault */}
      <form
        onSubmit={handleSaveProfile}
        className="space-y-4 rounded-xl border border-white/10 bg-[#11141B] p-5 lg:col-span-7"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-orange-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Candidate Profile & Proof-of-Work Vault
              </h2>
              <p className="text-[11px] text-zinc-400">
                Gemini matches your actual GTM metrics into every founder email without fabricating claims.
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-400 disabled:opacity-50"
          >
            {savingProfile ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Profile
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              Full Name
            </label>
            <input
              value={profile.fullName}
              onChange={(e) =>
                setProfile({ ...profile, fullName: e.target.value })
              }
              placeholder="Alex Chen"
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              University & Grad Year
            </label>
            <div className="flex gap-2">
              <input
                value={profile.university}
                onChange={(e) =>
                  setProfile({ ...profile, university: e.target.value })
                }
                placeholder="UC Berkeley"
                className="flex-1 rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
              />
              <input
                value={profile.graduationYear}
                onChange={(e) =>
                  setProfile({ ...profile, graduationYear: e.target.value })
                }
                placeholder="2027"
                className="w-20 rounded-lg border border-white/10 bg-[#090B10] px-2.5 py-2 text-xs text-zinc-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              Target Location & US Work Auth
            </label>
            <input
              value={profile.workAuthorization}
              onChange={(e) =>
                setProfile({ ...profile, workAuthorization: e.target.value })
              }
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              Availability Window
            </label>
            <input
              value={profile.availability}
              onChange={(e) =>
                setProfile({ ...profile, availability: e.target.value })
              }
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              LinkedIn URL
            </label>
            <input
              value={profile.linkedinUrl}
              onChange={(e) =>
                setProfile({ ...profile, linkedinUrl: e.target.value })
              }
              placeholder="https://linkedin.com/in/..."
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              Portfolio / GitHub / Notion URL (1 link max in email)
            </label>
            <input
              value={profile.portfolioUrl}
              onChange={(e) =>
                setProfile({ ...profile, portfolioUrl: e.target.value })
              }
              placeholder="https://alexchen.dev"
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              Target Roles (comma-separated)
            </label>
            <input
              value={profile.targetRoles.join(", ")}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  targetRoles: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-300">
              Default Cold Email Style
            </label>
            <select
              value={profile.pitchTone}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  pitchTone: e.target.value as CandidateProfile["pitchTone"],
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#090B10] px-3 py-2 text-xs text-zinc-100"
            >
              <option value="yc_direct">YC Direct (Crisp, peer-level, &lt;110w)</option>
              <option value="scrappy_teardown">Scrappy Teardown (Lead with free audit/leads)</option>
              <option value="metric_first">Metric-First (Lead with hardest growth numbers)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-medium text-zinc-300">
            1-Sentence Positioning Bio
          </label>
          <textarea
            rows={2}
            value={profile.bioSummary}
            onChange={(e) =>
              setProfile({ ...profile, bioSummary: e.target.value })
            }
            className="w-full rounded-lg border border-white/10 bg-[#090B10] p-2.5 text-xs text-zinc-100"
          />
        </div>

        {/* Proof of Work Vault */}
        <div className="space-y-3 border-t border-white/10 pt-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                Proof-of-Work & Growth Wins ({profile.proofOfWork.length})
              </h3>
              <p className="text-[11px] text-zinc-400">
                Replace the starter examples with your real outbound, content, campus, or product growth wins.
              </p>
            </div>
            <button
              type="button"
              onClick={addProofOfWork}
              className="inline-flex items-center gap-1 rounded-lg border border-orange-500/35 bg-orange-500/10 px-2.5 py-1.5 text-[11px] font-medium text-orange-300 hover:bg-orange-500/20"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Win
            </button>
          </div>

          <div className="space-y-2.5">
            {profile.proofOfWork.map((item, idx) => (
              <div
                key={item.id}
                className="rounded-lg border border-white/10 bg-[#090B10] p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    value={item.title}
                    onChange={(e) => updatePow(idx, { title: e.target.value })}
                    placeholder="Project / Experiment Title"
                    className="flex-1 rounded border border-white/10 bg-[#11141B] px-2.5 py-1.5 text-xs font-medium text-zinc-100"
                  />
                  <button
                    type="button"
                    onClick={() => removePow(idx)}
                    className="rounded p-1 text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  value={item.metric}
                  onChange={(e) => updatePow(idx, { metric: e.target.value })}
                  placeholder="Quantified metric (e.g. 18 demos booked, 24% activation lift)"
                  className="w-full rounded border border-emerald-500/20 bg-[#11141B] px-2.5 py-1.5 text-xs text-emerald-200"
                />
                <textarea
                  rows={2}
                  value={item.summary}
                  onChange={(e) => updatePow(idx, { summary: e.target.value })}
                  placeholder="How you executed it..."
                  className="w-full rounded border border-white/10 bg-[#11141B] p-2 text-xs text-zinc-300"
                />
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* RIGHT: Gemini API & Gmail SMTP Setup */}
      <form
        onSubmit={handleSaveSettings}
        className="space-y-5 rounded-xl border border-white/10 bg-[#11141B] p-5 lg:col-span-5"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-orange-400" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Gemini AI & Gmail SMTP
              </h2>
              <p className="text-[11px] text-zinc-400">
                Stored locally in SQLite (or via .env.local).
              </p>
            </div>
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-400 disabled:opacity-50"
          >
            {savingSettings ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save Keys
          </button>
        </div>

        {/* Gemini Section */}
        <div className="space-y-3 rounded-lg border border-white/10 bg-[#090B10] p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <Sparkles className="h-3.5 w-3.5 text-orange-400" />
              Google Gemini
            </span>
            {settings?.hasGeminiKey ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Configured ({settings.geminiKeyPreview})
              </span>
            ) : (
              <span className="text-[11px] text-amber-300">Not configured</span>
            )}
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Gemini API Key (from aistudio.google.com)
            </label>
            <input
              type="password"
              value={geminiApiKey}
              onFocus={() => {
                if (geminiApiKey === "__KEEP__") setGeminiApiKey("");
              }}
              onChange={(e) => setGeminiApiKey(e.target.value)}
              placeholder={
                settings?.hasGeminiKey
                  ? "Saved — enter new key to replace"
                  : "AIza..."
              }
              className="w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 font-mono text-xs text-zinc-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Gemini Model
            </label>
            <select
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 text-xs text-zinc-100"
            >
              {GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              <option value="custom">Custom Model ID...</option>
            </select>
            {geminiModel === "custom" ? (
              <input
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="e.g. gemini-3.1-pro-preview"
                className="mt-2 w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 font-mono text-xs text-zinc-100"
              />
            ) : null}
          </div>

          <button
            type="button"
            disabled={testingGemini}
            onClick={() => handleTest("test_gemini")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            {testingGemini ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : null}
            Test Gemini Connection
          </button>
        </div>

        {/* Gmail SMTP Section */}
        <div className="space-y-3 rounded-lg border border-white/10 bg-[#090B10] p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              <Mail className="h-3.5 w-3.5 text-emerald-400" />
              Gmail SMTP Sending
            </span>
            {settings?.hasGmailPassword ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3 w-3" />
                Ready ({settings.gmailUser})
              </span>
            ) : (
              <span className="text-[11px] text-zinc-400">Optional (can use Open in Gmail)</span>
            )}
          </div>

          <p className="rounded bg-white/[0.03] p-2.5 text-[11px] leading-relaxed text-zinc-400">
            <strong className="text-zinc-200">How to get a Gmail App Password:</strong>{" "}
            Turn on 2-Step Verification in your Google Account → Security → App Passwords → Create password for &ldquo;Mail&rdquo; → Paste the 16-character code below.
          </p>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Gmail / Google Workspace Address
            </label>
            <input
              type="email"
              value={gmailUser}
              onChange={(e) => setGmailUser(e.target.value)}
              placeholder="alex@gmail.com or alex@berkeley.edu"
              className="w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 text-xs text-zinc-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Gmail App Password (16 characters)
            </label>
            <input
              type="password"
              value={gmailAppPassword}
              onFocus={() => {
                if (gmailAppPassword === "__KEEP__") setGmailAppPassword("");
              }}
              onChange={(e) => setGmailAppPassword(e.target.value)}
              placeholder={
                settings?.hasGmailPassword
                  ? "Saved — enter new app password to replace"
                  : "xxxx xxxx xxxx xxxx"
              }
              className="w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 font-mono text-xs text-zinc-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-zinc-400">
              Sender Display Name
            </label>
            <input
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Alex Chen"
              className="w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 text-xs text-zinc-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">
                Daily Send Cap
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={dailySendLimit}
                onChange={(e) => setDailySendLimit(Number(e.target.value))}
                className="w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 text-xs text-zinc-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-zinc-400">
                Batch Delay (sec)
              </label>
              <input
                type="number"
                min={2}
                max={60}
                value={sendDelaySeconds}
                onChange={(e) => setSendDelaySeconds(Number(e.target.value))}
                className="w-full rounded-lg border border-white/10 bg-[#11141B] px-3 py-2 text-xs text-zinc-100"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={testingGmail}
            onClick={() => handleTest("test_gmail")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 disabled:opacity-50"
          >
            {testingGmail ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : null}
            Test Gmail SMTP Connection
          </button>
        </div>
      </form>
    </div>
  );
}
