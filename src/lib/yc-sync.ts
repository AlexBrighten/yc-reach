import { saveInternalSettings, upsertStartupsBatch, type UpsertStartupInput } from "./db";

interface YcOssCompany {
  id: number;
  name: string;
  slug: string;
  small_logo_thumb_url?: string;
  website?: string;
  all_locations?: string;
  long_description?: string;
  one_liner?: string;
  team_size?: number | null;
  industry?: string;
  subindustry?: string;
  tags?: string[];
  top_company?: boolean;
  isHiring?: boolean;
  batch?: string;
  status?: string;
  industries?: string[];
  regions?: string[];
  stage?: string;
  url?: string;
}

interface YcMetaResponse {
  last_updated?: string;
  batches?: Record<
    string,
    {
      name: string;
      count: number;
      api: string;
    }
  >;
}

const US_STATE_CODES = new Set([
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA",
  "KS","KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
  "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT",
  "VA","WA","WV","WI","WY","DC",
]);

const US_CITY_HINTS = [
  "san francisco",
  "new york",
  "nyc",
  "los angeles",
  "austin",
  "boston",
  "cambridge, ma",
  "seattle",
  "chicago",
  "palo alto",
  "mountain view",
  "menlo park",
  "san mateo",
  "redwood city",
  "berkeley",
  "oakland",
  "brooklyn",
  "manhattan",
  "miami",
  "denver",
  "atlanta",
  "remote (us)",
  "united states",
  "usa",
];

export function detectUsBased(company: {
  regions?: string[];
  all_locations?: string;
}): boolean {
  const regions = (company.regions ?? []).map((r) => r.toLowerCase());
  if (regions.some((r) => r.includes("united states"))) {
    return true;
  }

  const loc = (company.all_locations ?? "").trim();
  if (!loc) return false;
  const lowerLoc = loc.toLowerCase();

  if (US_CITY_HINTS.some((hint) => lowerLoc.includes(hint))) {
    return true;
  }

  // Match ", CA" or ", NY, USA" style state codes
  const stateMatches = loc.match(/,\s*([A-Z]{2})(?:\b|,)/g);
  if (stateMatches) {
    for (const m of stateMatches) {
      const code = m.replace(/[^A-Z]/g, "");
      if (US_STATE_CODES.has(code)) return true;
    }
  }

  return false;
}

export type SyncPreset = "recent_batches" | "hiring" | "all";

export async function syncYcCompanies(options: {
  preset?: SyncPreset;
  usOnly?: boolean;
  activeOnly?: boolean;
  batchSlugs?: string[];
}): Promise<{
  fetched: number;
  kept: number;
  inserted: number;
  updated: number;
  batchesSynced: string[];
}> {
  const preset = options.preset ?? "recent_batches";
  const usOnly = options.usOnly ?? true;
  const activeOnly = options.activeOnly ?? true;

  let rawCompanies: YcOssCompany[] = [];
  const batchesSynced: string[] = [];

  if (preset === "hiring") {
    const res = await fetch("https://yc-oss.github.io/api/companies/hiring.json", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`YC Hiring API returned HTTP ${res.status}`);
    rawCompanies = (await res.json()) as YcOssCompany[];
    batchesSynced.push("Currently Hiring");
  } else if (preset === "all") {
    const res = await fetch("https://yc-oss.github.io/api/companies/all.json", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`YC All API returned HTTP ${res.status}`);
    rawCompanies = (await res.json()) as YcOssCompany[];
    batchesSynced.push("All YC Batches");
  } else {
    const metaRes = await fetch("https://yc-oss.github.io/api/meta.json", {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!metaRes.ok) throw new Error(`YC Meta API returned HTTP ${metaRes.status}`);
    const meta = (await metaRes.json()) as YcMetaResponse;
    const allBatchEntries = Object.entries(meta.batches ?? {});

    // Pick explicitly requested batches OR top 10 newest batches (excluding tiny future placeholders if needed, include all recent)
    const selectedEntries =
      options.batchSlugs && options.batchSlugs.length > 0
        ? allBatchEntries.filter(([slug]) => options.batchSlugs!.includes(slug))
        : allBatchEntries
            .filter(([slug, info]) => slug !== "unspecified" && info.count > 0)
            .slice(0, 10);

    const results = await Promise.all(
      selectedEntries.map(async ([slug, info]) => {
        const res = await fetch(info.api, {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(20000),
        });
        if (!res.ok) return [] as YcOssCompany[];
        batchesSynced.push(info.name || slug);
        return (await res.json()) as YcOssCompany[];
      })
    );

    const seen = new Set<number>();
    for (const list of results) {
      for (const item of list) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          rawCompanies.push(item);
        }
      }
    }
  }

  const filtered = rawCompanies.filter((c) => {
    if (!c.name || !c.slug) return false;
    if (activeOnly && c.status && c.status.toLowerCase() !== "active") {
      return false;
    }
    const isUs = detectUsBased(c);
    if (usOnly && !isUs) return false;
    return true;
  });

  const mapped: UpsertStartupInput[] = filtered.map((c) => ({
    ycId: c.id,
    slug: c.slug,
    name: c.name,
    website: c.website ?? "",
    batch: c.batch ?? "",
    oneLiner: c.one_liner ?? "",
    longDescription: c.long_description ?? "",
    location: c.all_locations ?? "",
    isUsBased: detectUsBased(c),
    teamSize: c.team_size ?? null,
    industry: c.industry || c.industries?.[0] || "",
    subindustry: c.subindustry ?? "",
    tags: Array.isArray(c.tags) ? c.tags : [],
    stage: c.stage ?? "Early",
    isHiring: Boolean(c.isHiring),
    ycUrl: c.url || `https://www.ycombinator.com/companies/${c.slug}`,
    logoUrl: c.small_logo_thumb_url ?? "",
    source: "yc",
  }));

  const { inserted, updated } = upsertStartupsBatch(mapped);
  saveInternalSettings({ lastYcSyncAt: new Date().toISOString() });

  return {
    fetched: rawCompanies.length,
    kept: mapped.length,
    inserted,
    updated,
    batchesSynced,
  };
}
