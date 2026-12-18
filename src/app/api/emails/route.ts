import { connection, NextRequest, NextResponse } from "next/server";
import {
  getPipelineStats,
  listEmails,
  resolveRuntimeCredentials,
} from "@/lib/db";
import { sendOutreachEmailStep } from "@/lib/mailer";

export async function GET(request: NextRequest) {
  await connection();
  const sp = request.nextUrl.searchParams;
  const startupIdRaw = sp.get("startupId");
  const status = sp.get("status") || undefined;

  const emails = listEmails({
    startupId: startupIdRaw ? Number(startupIdRaw) : undefined,
    status,
  });

  return NextResponse.json({ emails, stats: getPipelineStats() });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      emailIds: number[];
      step?: "initial" | "follow_up_1" | "follow_up_2";
    };

    const ids = Array.isArray(body.emailIds) ? body.emailIds.map(Number).filter(Number.isFinite) : [];
    if (ids.length === 0) {
      return NextResponse.json({ error: "Select at least one email to send." }, { status: 400 });
    }

    const creds = resolveRuntimeCredentials();
    const delayMs = Math.max(1500, (creds.sendDelaySeconds || 6) * 1000);
    const step = body.step ?? "initial";

    const results: Array<{ id: number; ok: boolean; error?: string }> = [];

    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      try {
        await sendOutreachEmailStep(id, step);
        results.push({ id, ok: true });
      } catch (err) {
        results.push({
          id,
          ok: false,
          error: err instanceof Error ? err.message : "Send failed",
        });
        // Stop batch immediately if daily limit or auth fails
        if (
          err instanceof Error &&
          (err.message.includes("Daily send limit") || err.message.includes("credentials"))
        ) {
          break;
        }
      }
      if (i < ids.length - 1) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    return NextResponse.json({
      results,
      sentCount: results.filter((r) => r.ok).length,
      failedCount: results.filter((r) => !r.ok).length,
      stats: getPipelineStats(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Batch send failed" },
      { status: 500 }
    );
  }
}
