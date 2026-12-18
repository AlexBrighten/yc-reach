import { connection, NextResponse } from "next/server";
import { getCandidateProfile, saveCandidateProfile } from "@/lib/db";
import type { CandidateProfile } from "@/lib/types";

export async function GET() {
  await connection();
  return NextResponse.json({ profile: getCandidateProfile() });
}

export async function PUT(request: Request) {
  try {
    const body = (await request.json()) as CandidateProfile;
    const saved = saveCandidateProfile(body);
    return NextResponse.json({ profile: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save profile" },
      { status: 400 }
    );
  }
}
