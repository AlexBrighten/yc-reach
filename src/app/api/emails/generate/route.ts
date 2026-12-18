import { NextResponse } from "next/server";
import { generateColdOutreach, refineColdEmail } from "@/lib/ai";
import {
  createOutreachEmail,
  getCandidateProfile,
  getEmailById,
  getStartupById,
  saveStartupGtmAnalysis,
  saveStartupResearch,
  updateOutreachEmail,
} from "@/lib/db";
import { researchStartup } from "@/lib/researcher";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      startupId: number;
      emailId?: number;
      customAngle?: string;
      hookCategory?: string;
      instruction?: string;
      autoApprove?: boolean;
    };

    const startupId = Number(body.startupId);
    if (!Number.isFinite(startupId)) {
      return NextResponse.json({ error: "startupId is required" }, { status: 400 });
    }

    let startup = getStartupById(startupId);
    if (!startup) {
      return NextResponse.json({ error: "Startup not found" }, { status: 404 });
    }

    const profile = getCandidateProfile();

    // Refine an existing email draft
    if (body.emailId && body.instruction) {
      const existing = getEmailById(Number(body.emailId));
      if (!existing) {
        return NextResponse.json({ error: "Draft not found" }, { status: 404 });
      }
      const refined = await refineColdEmail({
        startup,
        profile,
        currentSubject: existing.subject,
        currentBody: existing.body,
        currentFollowUp1: existing.followUp1Body,
        currentFollowUp2: existing.followUp2Body,
        instruction: body.instruction,
      });

      const updatedEmail = updateOutreachEmail(existing.id, {
        subject: refined.subject,
        body: refined.body,
        followUp1Body: refined.followUp1Body,
        followUp2Body: refined.followUp2Body,
        angleUsed: refined.angleUsed,
        hookCategory: refined.hookCategory,
        wordCount: refined.wordCount,
        qualityFlags: refined.qualityFlags,
      });

      return NextResponse.json({ startup, email: updatedEmail });
    }

    // Auto-research first if never researched
    if (!startup.researchedAt) {
      const research = await researchStartup(startup);
      startup = saveStartupResearch(startup.id, research) ?? startup;
    }

    const generated = await generateColdOutreach({
      startup,
      profile,
      customAngle: body.customAngle,
    });

    startup = saveStartupGtmAnalysis(startup.id, generated.gtmAnalysis) ?? startup;

    const email = createOutreachEmail({
      startupId: startup.id,
      recipientName: startup.selectedContactName || startup.founders[0]?.name || "Founders",
      recipientTitle: startup.selectedContactTitle || startup.founders[0]?.title || "Co-founder",
      recipientEmail:
        startup.selectedContactEmail ||
        startup.founders[0]?.guessedEmails[0]?.email ||
        (startup.domain ? `founders@${startup.domain}` : ""),
      subject: generated.subjectA,
      altSubject: generated.subjectB,
      body: generated.body,
      followUp1Body: generated.followUp1Body,
      followUp2Body: generated.followUp2Body,
      matchedProofOfWork: generated.matchedProofOfWork,
      personalizationScore: generated.personalizationScore,
      wordCount: generated.wordCount,
      qualityFlags: generated.qualityFlags,
      angleUsed: generated.angleUsed,
      hookCategory: body.hookCategory || generated.hookCategory,
      learningsApplied: generated.learningsApplied,
      status: body.autoApprove ? "approved" : "draft",
    });

    return NextResponse.json({ startup, email });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate AI cold email" },
      { status: 500 }
    );
  }
}
