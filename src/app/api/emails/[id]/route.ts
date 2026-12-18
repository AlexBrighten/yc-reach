import { NextResponse } from "next/server";
import { evaluateEmailQuality } from "@/lib/ai";
import {
  addOutreachLearning,
  deleteOutreachEmail,
  getEmailById,
  getStartupById,
  updateOutreachEmail,
  updateStartupFields,
} from "@/lib/db";
import type { EmailStatus, ReplyOutcome } from "@/lib/types";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const emailId = Number(id);
  if (!Number.isFinite(emailId)) {
    return NextResponse.json({ error: "Invalid email ID" }, { status: 400 });
  }
  const existing = getEmailById(emailId);
  if (!existing) {
    return NextResponse.json({ error: "Email not found" }, { status: 404 });
  }

  const body = (await request.json()) as {
    recipientName?: string;
    recipientTitle?: string;
    recipientEmail?: string;
    subject?: string;
    altSubject?: string;
    body?: string;
    followUp1Body?: string;
    followUp2Body?: string;
    angleUsed?: string;
    hookCategory?: string;
    status?: EmailStatus;
    replyOutcome?: ReplyOutcome;
    replyNotes?: string;
    rejectionReason?: string;
    moveToInterview?: boolean;
  };

  const nextSubject = body.subject ?? existing.subject;
  const nextBody = body.body ?? existing.body;
  const nextRecipient = body.recipientName ?? existing.recipientName;
  const startup = getStartupById(existing.startupId);

  const quality = evaluateEmailQuality({
    subject: nextSubject,
    body: nextBody,
    startupName: startup?.name ?? "",
    recipientName: nextRecipient,
  });

  const nextStatus: EmailStatus =
    body.replyOutcome && body.replyOutcome !== "none"
      ? "replied"
      : body.status ?? existing.status;

  const updated = updateOutreachEmail(emailId, {
    recipientName: body.recipientName,
    recipientTitle: body.recipientTitle,
    recipientEmail: body.recipientEmail,
    subject: body.subject,
    altSubject: body.altSubject,
    body: body.body,
    followUp1Body: body.followUp1Body,
    followUp2Body: body.followUp2Body,
    angleUsed: body.angleUsed,
    hookCategory: body.hookCategory,
    status: nextStatus,
    replyOutcome: body.replyOutcome,
    replyNotes: body.replyNotes,
    rejectionReason: body.rejectionReason,
    wordCount: quality.wordCount,
    qualityFlags: quality.qualityFlags,
    repliedAt:
      nextStatus === "replied" && !existing.repliedAt
        ? new Date().toISOString()
        : undefined,
  });

  const effectiveOutcome = body.replyOutcome ?? existing.replyOutcome;

  if (nextStatus === "replied") {
    updateStartupFields(existing.startupId, {
      pipelineStage: body.moveToInterview ? "interview" : "replied",
      nextFollowUpAt: null,
    });
  }

  // Record positive reply or rejection lessons automatically in Outreach Memory
  if (effectiveOutcome === "positive") {
    const notes = (body.replyNotes ?? existing.replyNotes).trim();
    addOutreachLearning({
      kind: "win_pattern",
      hookCategory: body.hookCategory ?? existing.hookCategory,
      patternSummary:
        notes ||
        `Positive reply using "${existing.angleUsed || existing.hookCategory}" hook (${existing.wordCount} words).`,
      exampleSnippet: `Subject: ${nextSubject}\n${nextBody.slice(0, 260)}`,
      sourceEmailId: existing.id,
      startupName: startup?.name ?? existing.startupName ?? "",
    });
  } else if (
    effectiveOutcome === "negative" ||
    effectiveOutcome === "not_now" ||
    nextStatus === "rejected"
  ) {
    const reason = (
      body.rejectionReason ??
      body.replyNotes ??
      existing.rejectionReason ??
      existing.replyNotes
    ).trim();
    addOutreachLearning({
      kind: "rejection_lesson",
      hookCategory: body.hookCategory ?? existing.hookCategory,
      patternSummary:
        reason ||
        `Avoid pitch style used for ${startup?.name ?? "startup"} (${effectiveOutcome !== "none" ? effectiveOutcome : "rejected draft"}).`,
      exampleSnippet: `Subject: ${nextSubject}\n${nextBody.slice(0, 220)}`,
      sourceEmailId: existing.id,
      startupName: startup?.name ?? existing.startupName ?? "",
    });
  }

  return NextResponse.json({ email: updated });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const emailId = Number(id);
  if (!Number.isFinite(emailId)) {
    return NextResponse.json({ error: "Invalid email ID" }, { status: 400 });
  }
  const ok = deleteOutreachEmail(emailId);
  return NextResponse.json({ ok });
}
