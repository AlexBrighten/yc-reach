import { NextResponse } from "next/server";
import { getPipelineStats, getPublicSettings } from "@/lib/db";
import { syncYcCompanies, type SyncPreset } from "@/lib/yc-sync";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      preset?: SyncPreset;
      usOnly?: boolean;
      activeOnly?: boolean;
      batchSlugs?: string[];
    };

    const result = await syncYcCompanies({
      preset: body.preset ?? "recent_batches",
      usOnly: body.usOnly ?? true,
      activeOnly: body.activeOnly ?? true,
      batchSlugs: body.batchSlugs,
    });

    return NextResponse.json({
      ...result,
      stats: getPipelineStats(),
      settings: getPublicSettings(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sync YC directory" },
      { status: 500 }
    );
  }
}
