import { connection, NextResponse } from "next/server";
import { getPipelineStats, getPublicSettings } from "@/lib/db";

export async function GET() {
  await connection();
  const settings = getPublicSettings();
  const stats = getPipelineStats();
  return NextResponse.json({
    ok: true,
    settings,
    stats,
  });
}
