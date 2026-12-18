import { connection, NextRequest, NextResponse } from "next/server";
import {
  addOutreachLearning,
  deleteOutreachLearning,
  listOutreachLearnings,
} from "@/lib/db";

export async function GET() {
  await connection();
  return NextResponse.json({ learnings: listOutreachLearnings(50) });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      kind: "win_pattern" | "rejection_lesson";
      hookCategory?: string;
      patternSummary: string;
      exampleSnippet?: string;
      startupName?: string;
    };

    if (!body.patternSummary?.trim()) {
      return NextResponse.json(
        { error: "Pattern summary is required." },
        { status: 400 }
      );
    }

    const learning = addOutreachLearning({
      kind: body.kind === "win_pattern" ? "win_pattern" : "rejection_lesson",
      hookCategory: body.hookCategory || "Custom",
      patternSummary: body.patternSummary.trim(),
      exampleSnippet: body.exampleSnippet?.trim() || "",
      startupName: body.startupName?.trim() || "",
    });

    return NextResponse.json({ learning }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save learning" },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "Valid id required" }, { status: 400 });
  }
  const ok = deleteOutreachLearning(id);
  return NextResponse.json({ ok });
}
