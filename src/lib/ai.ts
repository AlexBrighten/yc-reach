import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateText, Output } from "ai";
import { z } from "zod";
import { resolveRuntimeCredentials } from "./db";
import type { CandidateProfile, Startup } from "./types";

const AI_CLICHE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /i hope this (email )?finds you well/i, label: "Generic opener ('hope this finds you well')" },
  { pattern: /\b(delve|tapestry|synergy|leverage|paradigm|game[- ]changer|revolutionize)\b/i, label: "AI buzzword detected" },
  { pattern: /\b(passionate about|eager to learn|fast learner|hardworking|dynamic environment)\b/i, label: "Generic intern cliché ('passionate / fast learner')" },
  { pattern: /\bmy name is\b/i, label: "Starts with 'My name is' (weak hook)" },
  { pattern: /\bplease find attached\b/i, label: "Formal attachment phrasing" },
  { pattern: /https?:\/\//gi, label: "Contains raw URL (keep cold emails <= 1 link or plain text)" },
];

export function evaluateEmailQuality(params: {
  subject: string;
  body: string;
  startupName: string;
  recipientName: string;
}): {
  wordCount: number;
  qualityFlags: string[];
  personalizationScore: number;
} {
  const words = params.body.trim().split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const flags: string[] = [];

  if (wordCount > 140) {
    flags.push(`Long for YC founders (${wordCount} words; aim for 75–125)`);
  } else if (wordCount < 35) {
    flags.push(`Very short (${wordCount} words; ensure proof-of-work is clear)`);
  }

  if (params.subject.length > 55) {
    flags.push("Subject line > 55 chars (may truncate on mobile)");
  }

  for (const rule of AI_CLICHE_PATTERNS) {
    const matches = params.body.match(rule.pattern);
    if (matches) {
      if (rule.pattern.source.includes("https?") && matches.length <= 1) {
        continue; // 1 portfolio link is fine
      }
      flags.push(rule.label);
    }
  }

  let score = 60;
  const lowerBody = params.body.toLowerCase();
  const firstName = params.recipientName.trim().split(/\s+/)[0]?.toLowerCase() ?? "";

  if (firstName && lowerBody.includes(firstName)) score += 10;
  if (params.startupName && lowerBody.includes(params.startupName.toLowerCase())) score += 10;
  if (/\d+%|\$\d+|\d+x|\d+\s*(demos|users|leads|signups|views|downloads|subscribers)/i.test(params.body)) {
    score += 15; // concrete metric proof-of-work
  }
  if (wordCount >= 65 && wordCount <= 130) score += 10;
  score -= flags.length * 8;

  return {
    wordCount,
    qualityFlags: flags,
    personalizationScore: Math.max(10, Math.min(100, score)),
  };
}

const ColdOutreachSchema = z.object({
  gtmAnalysis: z.object({
    gtmMotion: z.string().describe("Concise label like 'Founder-Led B2B Sales', 'PLG Self-Serve', or 'Enterprise Outbound'"),
    whyTheyNeedIntern: z.string().describe("1-2 sharp sentences on why a GTM/Growth intern unlocks value right now given their stage, team size, and hiring gaps."),
    targetRecipientNote: z.string().describe("Who to email (e.g. CEO vs CTO) and why."),
    growthHooks: z
      .array(
        z.object({
          title: z.string(),
          hypothesis: z.string(),
          weekOneDeliverable: z.string(),
        })
      )
      .min(2)
      .max(3),
  }),
  angleUsed: z.string().describe("Short label of the GTM/Growth hook used in the primary email."),
  subjectA: z.string().describe("Short, natural, founder-style subject line (3-6 words, no spammy punctuation)."),
  subjectB: z.string().describe("Alternative A/B subject line focused on the growth experiment or intern pitch."),
  body: z.string().describe("The full cold email body (75-125 words). Plain text, short paragraphs, zero corporate fluff, signed with candidate first name + links/availability."),
  followUp1Body: z.string().describe("Day 3 bump (< 55 words) adding one crisp extra idea or micro-deliverable, written as a reply in the same thread."),
  followUp2Body: z.string().describe("Day 7 final polite close-the-loop bump (< 45 words)."),
  matchedProofOfWork: z.string().describe("Which specific proof-of-work item/metric from the candidate profile was highlighted."),
});

const RefineEmailSchema = z.object({
  subject: z.string(),
  body: z.string(),
  followUp1Body: z.string(),
  followUp2Body: z.string(),
  angleUsed: z.string(),
});

export type ColdOutreachGeneration = z.infer<typeof ColdOutreachSchema> & {
  wordCount: number;
  qualityFlags: string[];
  personalizationScore: number;
};

function getGoogleClient() {
  const creds = resolveRuntimeCredentials();
  if (!creds.geminiApiKey) {
    throw new Error(
      "Gemini API key is not configured. Add it in Profile & Setup (or set GOOGLE_GENERATIVE_AI_API_KEY in .env.local)."
    );
  }
  const google = createGoogleGenerativeAI({ apiKey: creds.geminiApiKey });
  const modelId = creds.geminiModel || "gemini-2.5-flash";
  return { google, modelId };
}

function buildStartupContext(startup: Startup): string {
  const foundersText =
    startup.founders.length > 0
      ? startup.founders
          .map(
            (f) =>
              `- ${f.name} (${f.title}): ${f.bio ? f.bio.slice(0, 350) : "No bio scraped"}`
          )
          .join("\n")
      : "No individual founders scraped yet.";

  const jobsText =
    startup.jobs.length > 0
      ? startup.jobs.map((j) => `- ${j.title} (${j.location || "US"})`).join("\n")
      : "No public YC job postings listed (typical for early startups where you must cold pitch).";

  const web = startup.websiteSignals;
  const webText = web
    ? [
        `Title: ${web.pageTitle}`,
        `Meta: ${web.metaDescription}`,
        `Hero Headings: ${web.heroHeadings.join(" | ")}`,
        `Pricing Model: ${web.pricingModel} (${web.pricingClues.join("; ")})`,
        `GTM Signals: ${web.gtmSignals.join("; ")}`,
        `Website Text Snippet: ${web.textSnippet.slice(0, 1800)}`,
      ].join("\n")
    : "Website not scraped yet; rely on YC description.";

  return `
STARTUP PROFILE:
- Name: ${startup.name}
- Batch: ${startup.batch || "US Startup"}
- Location: ${startup.location || "US"}
- Team Size: ${startup.teamSize ?? "Unknown (small early-stage)"}
- Industry / Tags: ${startup.industry} | ${startup.tags.join(", ")}
- Website: ${startup.website}
- One-liner: ${startup.oneLiner}
- Long Description: ${startup.longDescription}

FOUNDERS:
${foundersText}

TARGET RECIPIENT:
- Name: ${startup.selectedContactName || startup.founders[0]?.name || "Founders"}
- Title: ${startup.selectedContactTitle || startup.founders[0]?.title || "Co-founder"}

OPEN ROLES:
${jobsText}

WEBSITE & GTM SIGNALS:
${webText}
`.trim();
}

function buildCandidateContext(profile: CandidateProfile): string {
  const powText =
    profile.proofOfWork.length > 0
      ? profile.proofOfWork
          .map(
            (p, idx) =>
              `${idx + 1}. ${p.title} — Metric: ${p.metric} | Summary: ${p.summary} | Tags: ${p.tags.join(", ")}`
          )
          .join("\n")
      : "No specific proof-of-work items added yet; highlight scrappy execution & willingness to build outbound/growth assets immediately.";

  return `
CANDIDATE PROFILE:
- Name: ${profile.fullName || "[Your Name]"}
- University / Grad Year: ${profile.university || "US University"} (${profile.graduationYear || "2027"})
- Location & Work Auth: ${profile.location} | ${profile.workAuthorization}
- Target Roles: ${profile.targetRoles.join(", ")}
- Availability: ${profile.availability}
- LinkedIn: ${profile.linkedinUrl || "N/A"}
- Portfolio / GitHub: ${profile.portfolioUrl || "N/A"}
- Bio: ${profile.bioSummary}
- Preferred Tone: ${profile.pitchTone}

PROOF OF WORK / GTM WINS:
${powText}
`.trim();
}

export async function generateColdOutreach(params: {
  startup: Startup;
  profile: CandidateProfile;
  customAngle?: string;
}): Promise<ColdOutreachGeneration> {
  const { google, modelId } = getGoogleClient();

  const recipientName =
    params.startup.selectedContactName ||
    params.startup.founders[0]?.name ||
    "Founders";
  const recipientFirst = recipientName.split(/\s+/)[0] || "there";

  const toneGuide =
    params.profile.pitchTone === "scrappy_teardown"
      ? "Write like a sharp product/growth builder who already studied their funnel and offers a mini teardown or lead list upfront."
      : params.profile.pitchTone === "metric_first"
        ? "Lead aggressively with quantified growth/outbound results and tie them directly to a pipeline bottleneck for this startup."
        : "Write in crisp YC-founder style: direct, lowercase/natural subject, zero fluff, high signal-to-noise, peer-level curiosity.";

  const systemPrompt = `You are an elite YC GTM & Growth recruiting strategist who helps ambitious students/candidates land GTM Intern and Growth Intern roles at US startups (especially Y Combinator companies) via cold email.

STRICT COLD EMAIL RULES FOR YC FOUNDERS:
1. Length: 75–120 words MAX. Founders scan emails on their phone between customer calls.
2. Opener: Address ${recipientFirst} by first name. Reference ONE hyper-specific detail about ${params.startup.name}'s product, ICP, pricing/onboarding, or founder background — never say "I hope this email finds you well" or "I'm passionate about your mission".
3. Concrete GTM/Growth Hook: Pitch ONE specific 1-week experiment, outbound play, or activation teardown tailored to ${params.startup.name} (not generic "help with marketing").
4. Proof-of-Work Line: Cite the single strongest relevant metric/project from the candidate's Proof of Work vault (never invent fake metrics; only use facts from the Candidate Profile).
5. Low-friction CTA: Ask for something tiny and concrete (e.g. "Want me to send over the 15 target leads / 3-slide onboarding teardown I sketched?" or "Open to a quick 10-min chat this week?"). Mention US work auth / availability concisely ONLY if helpful, in 1 short clause.
6. Tone: ${toneGuide}
7. Avoid ALL clichés: "delve", "synergy", "passionate", "fast learner", "humbly", "revolutionize", "My name is".
8. Sign-off: Just candidate's first name (or full name) + 1 clean portfolio/LinkedIn link if provided (at most 1 URL total in body).`;

  const userPrompt = `Analyze this startup and generate a tailored GTM/Growth Intern cold email sequence.
${params.customAngle ? `\nUSER-REQUESTED ANGLE FOCUS: ${params.customAngle}\n` : ""}
${buildStartupContext(params.startup)}

${buildCandidateContext(params.profile)}`;

  const { output } = await generateText({
    model: google(modelId),
    output: Output.object({
      schema: ColdOutreachSchema,
      name: "ColdOutreachPackage",
      description: "GTM analysis, 3 tailored growth hooks, and YC-style cold email + 2 follow-ups",
    }),
    system: systemPrompt,
    prompt: userPrompt,
    temperature: 0.7,
  });

  const quality = evaluateEmailQuality({
    subject: output.subjectA,
    body: output.body,
    startupName: params.startup.name,
    recipientName,
  });

  return {
    ...output,
    ...quality,
  };
}

export async function refineColdEmail(params: {
  startup: Startup;
  profile: CandidateProfile;
  currentSubject: string;
  currentBody: string;
  currentFollowUp1: string;
  currentFollowUp2: string;
  instruction: string;
}): Promise<{
  subject: string;
  body: string;
  followUp1Body: string;
  followUp2Body: string;
  angleUsed: string;
  wordCount: number;
  qualityFlags: string[];
  personalizationScore: number;
}> {
  const { google, modelId } = getGoogleClient();

  const recipientName =
    params.startup.selectedContactName ||
    params.startup.founders[0]?.name ||
    "Founders";

  const { output } = await generateText({
    model: google(modelId),
    output: Output.object({
      schema: RefineEmailSchema,
      name: "RefinedColdEmail",
    }),
    system: `You are refining a GTM/Growth intern cold email to a startup founder. Keep it crisp (< 120 words), ultra-specific to the company, grounded strictly in the candidate's real proof-of-work, and free of AI buzzwords.`,
    prompt: `INSTRUCTION: ${params.instruction}

CURRENT DRAFT:
Subject: ${params.currentSubject}
Body:
${params.currentBody}

Follow-up 1:
${params.currentFollowUp1}

Follow-up 2:
${params.currentFollowUp2}

${buildStartupContext(params.startup)}

${buildCandidateContext(params.profile)}`,
    temperature: 0.6,
  });

  const quality = evaluateEmailQuality({
    subject: output.subject,
    body: output.body,
    startupName: params.startup.name,
    recipientName,
  });

  return {
    ...output,
    ...quality,
  };
}

export async function testGeminiConnection(): Promise<{
  ok: boolean;
  model: string;
  reply?: string;
  error?: string;
}> {
  try {
    const { google, modelId } = getGoogleClient();
    const { text } = await generateText({
      model: google(modelId),
      prompt: 'Reply with exactly: "Gemini connected for GTM outreach."',
      maxOutputTokens: 32,
    });
    return { ok: true, model: modelId, reply: text.trim() };
  } catch (err) {
    return {
      ok: false,
      model: resolveRuntimeCredentials().geminiModel,
      error: err instanceof Error ? err.message : "Failed to connect to Gemini",
    };
  }
}
