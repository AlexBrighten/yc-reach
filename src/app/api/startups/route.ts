import { connection, NextRequest, NextResponse } from "next/server";
import {
  extractDomain,
  getPipelineStats,
  listStartups,
  upsertStartupsBatch,
} from "@/lib/db";

export async function GET(request: NextRequest) {
  await connection();
  const sp = request.nextUrl.searchParams;
  const result = listStartups({
    search: sp.get("search") || undefined,
    batch: sp.get("batch") || undefined,
    usOnly: sp.get("usOnly") !== "false",
    hiringOnly: sp.get("hiringOnly") === "true",
    industry: sp.get("industry") || undefined,
    teamSizePreset: (sp.get("teamSize") as "any" | "tiny" | "seed" | "growth") || "any",
    pipelineStage: sp.get("stage") || undefined,
    limit: Number(sp.get("limit") || 60),
    offset: Number(sp.get("offset") || 0),
  });

  const stats = getPipelineStats();
  return NextResponse.json({ ...result, stats });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      name: string;
      website: string;
      location?: string;
      batch?: string;
      oneLiner?: string;
      industry?: string;
      teamSize?: number | null;
      founderName?: string;
      founderTitle?: string;
      founderEmail?: string;
    };

    if (!body.name?.trim() || !body.website?.trim()) {
      return NextResponse.json(
        { error: "Startup name and website URL are required." },
        { status: 400 }
      );
    }

    const normalizedUrl = body.website.trim().startsWith("http")
      ? body.website.trim()
      : `https://${body.website.trim()}`;
    const domain = extractDomain(normalizedUrl);
    const slug = `custom-${domain.replace(/[^a-z0-9]+/g, "-")}-${Date.now().toString().slice(-4)}`;

    upsertStartupsBatch([
      {
        slug,
        name: body.name.trim(),
        website: normalizedUrl,
        batch: body.batch?.trim() || "US Startup",
        oneLiner: body.oneLiner?.trim() || "",
        location: body.location?.trim() || "United States",
        isUsBased: true,
        teamSize: body.teamSize ?? null,
        industry: body.industry?.trim() || "B2B",
        tags: [body.industry?.trim() || "Startup", "Custom"],
        stage: "Seed",
        isHiring: true,
        source: "custom",
      },
    ]);

    const { startups } = listStartups({ search: domain, usOnly: false, limit: 5 });
    const created = startups.find((s) => s.slug === slug) || startups[0];

    if (created && (body.founderName || body.founderEmail)) {
      const { updateStartupFields } = await import("@/lib/db");
      updateStartupFields(created.id, {
        selectedContactName: body.founderName?.trim() || "",
        selectedContactTitle: body.founderTitle?.trim() || "Founder",
        selectedContactEmail: body.founderEmail?.trim() || "",
      });
    }

    return NextResponse.json({ startup: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to add startup" },
      { status: 400 }
    );
  }
}
