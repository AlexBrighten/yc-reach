import { connection, NextResponse } from "next/server";
import { testGeminiConnection } from "@/lib/ai";
import { getPublicSettings, saveInternalSettings } from "@/lib/db";
import { testGmailConnection } from "@/lib/mailer";

export async function GET() {
  await connection();
  return NextResponse.json({ settings: getPublicSettings() });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as {
      geminiApiKey?: string;
      geminiModel?: string;
      gmailUser?: string;
      gmailAppPassword?: string;
      senderName?: string;
      dailySendLimit?: number;
      sendDelaySeconds?: number;
    };

    const patch: Record<string, unknown> = {};
    if (body.geminiApiKey !== undefined && body.geminiApiKey !== "__KEEP__") {
      patch.geminiApiKey = body.geminiApiKey.trim();
    }
    if (body.geminiModel !== undefined) {
      patch.geminiModel = body.geminiModel.trim() || "gemini-2.5-flash";
    }
    if (body.gmailUser !== undefined) {
      patch.gmailUser = body.gmailUser.trim();
    }
    if (body.gmailAppPassword !== undefined && body.gmailAppPassword !== "__KEEP__") {
      patch.gmailAppPassword = body.gmailAppPassword.trim();
    }
    if (body.senderName !== undefined) {
      patch.senderName = body.senderName.trim();
    }
    if (body.dailySendLimit !== undefined) {
      patch.dailySendLimit = Number(body.dailySendLimit);
    }
    if (body.sendDelaySeconds !== undefined) {
      patch.sendDelaySeconds = Number(body.sendDelaySeconds);
    }

    const settings = saveInternalSettings(patch);
    return NextResponse.json({ settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update settings" },
      { status: 400 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { action?: "test_gmail" | "test_gemini" };
    if (body.action === "test_gmail") {
      const result = await testGmailConnection();
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    if (body.action === "test_gemini") {
      const result = await testGeminiConnection();
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    return NextResponse.json({ error: "Unknown test action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Test failed" },
      { status: 500 }
    );
  }
}
