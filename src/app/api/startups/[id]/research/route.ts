import { NextResponse } from "next/server";
import { getStartupById, saveStartupResearch } from "@/lib/db";
import { researchStartup } from "@/lib/researcher";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const startupId = Number(id);
    if (!Number.isFinite(startupId)) {
      return NextResponse.json({ error: "Invalid startup ID" }, { status: 400 });
    }
    const startup = getStartupById(startupId);
    if (!startup) {
      return NextResponse.json({ error: "Startup not found" }, { status: 404 });
    }

    const research = await researchStartup(startup);
    const updated = saveStartupResearch(startupId, research);
    return NextResponse.json({ startup: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to research startup" },
      { status: 500 }
    );
  }
}
