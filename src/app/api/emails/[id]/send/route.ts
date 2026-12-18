import { NextResponse } from "next/server";
import { getPipelineStats } from "@/lib/db";
import { sendOutreachEmailStep } from "@/lib/mailer";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const emailId = Number(id);
    if (!Number.isFinite(emailId)) {
      return NextResponse.json({ error: "Invalid email ID" }, { status: 400 });
    }
    const body = (await request.json().catch(() => ({}))) as {
      step?: "initial" | "follow_up_1" | "follow_up_2";
    };

    const email = await sendOutreachEmailStep(emailId, body.step ?? "initial");
    return NextResponse.json({ email, stats: getPipelineStats() });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send email" },
      { status: 400 }
    );
  }
}
