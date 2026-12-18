import { NextResponse } from "next/server";
import { evaluateEmailQuality } from "@/lib/ai";
import {
  deleteOutreachEmail,
  getEmailById,
  getStartupById,
  updateOutreachEmail,
  updateStartupFields,
} from "@/lib/db";
import type { EmailStatus } from "@/lib/types";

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
    status?: EmailStatus;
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

  const updated = updateOutreachEmail(emailId, {
    ...body,
    wordCount: quality.wordCount,
    qualityFlags: quality.qualityFlags,
    repliedAt: body.status === "replied" ? new Date().toISOString() : undefined,
  });

  if (body.status === "replied") {
    updateStartupFields(existing.startupId, {
      pipelineStage: "replied",
      nextFollowUpAt: null,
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
