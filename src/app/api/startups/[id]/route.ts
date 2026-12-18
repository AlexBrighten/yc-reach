import { connection, NextResponse } from "next/server";
import {
  deleteStartup,
  getStartupById,
  listEmails,
  updateStartupFields,
} from "@/lib/db";
import type { PipelineStage } from "@/lib/types";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await connection();
  const { id } = await params;
  const startupId = Number(id);
  if (!Number.isFinite(startupId)) {
    return NextResponse.json({ error: "Invalid startup ID" }, { status: 400 });
  }
  const startup = getStartupById(startupId);
  if (!startup) {
    return NextResponse.json({ error: "Startup not found" }, { status: 404 });
  }
  const emails = listEmails({ startupId });
  return NextResponse.json({ startup, emails });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const startupId = Number(id);
  if (!Number.isFinite(startupId)) {
    return NextResponse.json({ error: "Invalid startup ID" }, { status: 400 });
  }
  const body = (await request.json()) as {
    pipelineStage?: PipelineStage;
    selectedContactName?: string;
    selectedContactTitle?: string;
    selectedContactEmail?: string;
    notes?: string;
    nextFollowUpAt?: string | null;
  };
  const updated = updateStartupFields(startupId, body);
  if (!updated) {
    return NextResponse.json({ error: "Startup not found" }, { status: 404 });
  }
  return NextResponse.json({ startup: updated });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const startupId = Number(id);
  if (!Number.isFinite(startupId)) {
    return NextResponse.json({ error: "Invalid startup ID" }, { status: 400 });
  }
  const ok = deleteStartup(startupId);
  return NextResponse.json({ ok });
}
