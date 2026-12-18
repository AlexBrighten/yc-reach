import dns from "node:dns/promises";
import * as cheerio from "cheerio";
import { extractDomain } from "./db";
import type { FounderInfo, Startup, StartupJob, WebsiteSignals } from "./types";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

const EMAIL_BLOCKLIST_PATTERNS = [
  /noreply/i,
  /no-reply/i,
  /donotreply/i,
  /sentry\.io/i,
  /example\.com/i,
  /wixpress/i,
  /schema\.org/i,
  /\.(png|jpg|jpeg|gif|svg|webp|css|js)$/i,
];

function cleanText(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

export function generateFounderEmailGuesses(
  fullName: string,
  domain: string,
  scrapedEmails: string[] = []
): FounderInfo["guessedEmails"] {
  if (!domain) return [];

  const guesses: FounderInfo["guessedEmails"] = [];
  const seen = new Set<string>();

  const pushGuess = (
    email: string,
    pattern: string,
    confidence: "high" | "medium" | "low"
  ) => {
    const normalized = email.toLowerCase().trim();
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    guesses.push({ email: normalized, pattern, confidence });
  };

  // Surface matching scraped site emails first
  const parts = fullName
    .toLowerCase()
    .replace(/[^a-z\s-]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1] : "";

  for (const scraped of scrapedEmails) {
    const lower = scraped.toLowerCase();
    if (lower.endsWith(`@${domain}`) && first && lower.includes(first)) {
      pushGuess(lower, "Found directly on website", "high");
    }
  }

  if (first) {
    pushGuess(`${first}@${domain}`, "{first}@domain (YC standard)", "high");
  }
  if (first && last) {
    pushGuess(`${first}.${last}@${domain}`, "{first}.{last}@domain", "medium");
    pushGuess(`${first[0]}${last}@${domain}`, "{f}{last}@domain", "medium");
    pushGuess(`${first}${last[0]}@${domain}`, "{first}{l}@domain", "low");
  }
  pushGuess(`founders@${domain}`, "founders@domain (team alias)", "low");

  return guesses;
}

async function checkDomainMx(domain: string): Promise<{
  hasValidMx: boolean;
  mxProvider: string;
  mxRecords: string[];
}> {
  if (!domain) {
    return { hasValidMx: false, mxProvider: "No domain", mxRecords: [] };
  }
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("MX lookup timeout")), 3500)
      ),
    ]);
    const sorted = [...records]
      .sort((a, b) => a.priority - b.priority)
      .map((r) => r.exchange.toLowerCase());

    if (sorted.length === 0) {
      return { hasValidMx: false, mxProvider: "No MX records", mxRecords: [] };
    }

    const joined = sorted.join(" ");
    let mxProvider = "Custom / Other SMTP";
    if (joined.includes("google") || joined.includes("aspmx")) {
      mxProvider = "Google Workspace";
    } else if (joined.includes("outlook") || joined.includes("protection.outlook")) {
      mxProvider = "Microsoft 365";
    } else if (joined.includes("protonmail")) {
      mxProvider = "Proton Mail";
    } else if (joined.includes("zoho")) {
      mxProvider = "Zoho Mail";
    } else if (joined.includes("fastmail")) {
      mxProvider = "Fastmail";
    } else if (joined.includes("improvmx") || joined.includes("forwardemail")) {
      mxProvider = "Email Forwarding";
    }

    return {
      hasValidMx: true,
      mxProvider,
      mxRecords: sorted.slice(0, 3),
    };
  } catch {
    return { hasValidMx: false, mxProvider: "Unverified / No MX", mxRecords: [] };
  }
}

interface YcPageScrapeResult {
  founders: Array<{
    name: string;
    title: string;
    bio: string;
    linkedinUrl?: string;
    twitterUrl?: string;
  }>;
  jobs: StartupJob[];
  launchesSummary: string[];
}

async function scrapeYcCompanyPage(ycUrlOrSlug: string): Promise<YcPageScrapeResult> {
  if (!ycUrlOrSlug) return { founders: [], jobs: [], launchesSummary: [] };
  const targetUrl = ycUrlOrSlug.startsWith("http")
    ? ycUrlOrSlug
    : `https://www.ycombinator.com/companies/${ycUrlOrSlug}`;

  try {
    const res = await fetch(targetUrl, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return { founders: [], jobs: [], launchesSummary: [] };

    const html = await res.text();
    const $ = cheerio.load(html);
    const dataPageAttr = $("[data-page]").attr("data-page");
    if (!dataPageAttr) return { founders: [], jobs: [], launchesSummary: [] };

    const parsed = JSON.parse(dataPageAttr) as {
      props?: {
        company?: {
          founders?: Array<{
            full_name?: string;
            title?: string;
            founder_bio?: string;
            linkedin_url?: string;
            twitter_url?: string;
          }>;
        };
        jobPostings?: Array<{
          title?: string;
          role?: string;
          location?: string;
          applyUrl?: string;
          url?: string;
        }>;
        launches?: Array<{
          title?: string;
          tagline?: string;
        }>;
      };
    };

    const props = parsed.props ?? {};
    const founders = (props.company?.founders ?? [])
      .filter((f) => Boolean(f.full_name))
      .map((f) => ({
        name: f.full_name!.trim(),
        title: (f.title || "Co-founder").trim(),
        bio: (f.founder_bio || "").trim(),
        linkedinUrl: f.linkedin_url || undefined,
        twitterUrl: f.twitter_url || undefined,
      }));

    const jobs: StartupJob[] = (props.jobPostings ?? []).map((j) => ({
      title: j.title || "Open Role",
      role: j.role || undefined,
      location: j.location || undefined,
      url: j.applyUrl || j.url || undefined,
    }));

    const launchesSummary = (props.launches ?? [])
      .map((l) => [l.title, l.tagline].filter(Boolean).join(" — "))
      .filter(Boolean);

    return { founders, jobs, launchesSummary };
  } catch {
    return { founders: [], jobs: [], launchesSummary: [] };
  }
}

async function fetchHtmlSafely(url: string): Promise<{ finalUrl: string; html: string } | null> {
  try {
    const normalized = url.startsWith("http") ? url : `https://${url}`;
    const res = await fetch(normalized, {
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(9000),
    });
    const contentType = res.headers.get("content-type") || "";
    if (!res.ok || !contentType.includes("text/html")) return null;
    const html = await res.text();
    return { finalUrl: res.url || normalized, html };
  } catch {
    return null;
  }
}

function extractEmailsFromHtml($: cheerio.CheerioAPI, rawHtml: string): string[] {
  const found = new Set<string>();
  $('a[href^="mailto:"]').each((_, el) => {
    const href = $(el).attr("href") || "";
    const email = href.replace(/^mailto:/i, "").split("?")[0].trim().toLowerCase();
    if (email && email.includes("@")) found.add(email);
  });

  const text = $("body").text();
  const matches = `${text} ${rawHtml.slice(0, 40000)}`.match(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
  );
  if (matches) {
    for (const m of matches) {
      const lower = m.toLowerCase();
      if (!EMAIL_BLOCKLIST_PATTERNS.some((re) => re.test(lower))) {
        found.add(lower);
      }
    }
  }
  return Array.from(found).slice(0, 8);
}

async function scrapeStartupWebsite(
  website: string,
  domain: string,
  launchesSummary: string[],
  jobs: StartupJob[]
): Promise<WebsiteSignals> {
  const mxPromise = checkDomainMx(domain);

  if (!website) {
    const mx = await mxPromise;
    return {
      fetchedAt: new Date().toISOString(),
      finalUrl: "",
      pageTitle: "",
      metaDescription: "",
      heroHeadings: [],
      pricingModel: "unknown",
      pricingClues: [],
      gtmSignals: [],
      scrapedEmails: [],
      socialLinks: [],
      textSnippet: "",
      ...mx,
    };
  }

  const home = await fetchHtmlSafely(website);
  if (!home) {
    const mx = await mxPromise;
    return {
      fetchedAt: new Date().toISOString(),
      finalUrl: website,
      pageTitle: "",
      metaDescription: "",
      heroHeadings: [],
      pricingModel: "unknown",
      pricingClues: [],
      gtmSignals: ["Website unreachable or JS-protected"],
      scrapedEmails: [],
      socialLinks: [],
      textSnippet: "",
      ...mx,
    };
  }

  const $ = cheerio.load(home.html);
  const pageTitle = cleanText($("title").first().text());
  const metaDescription = cleanText(
    $('meta[name="description"]').attr("content") ||
      $('meta[property="og:description"]').attr("content") ||
      ""
  );

  const heroHeadings: string[] = [];
  $("h1, h2").each((_, el) => {
    const txt = cleanText($(el).text());
    if (txt && txt.length >= 6 && txt.length <= 160 && heroHeadings.length < 8) {
      if (!heroHeadings.includes(txt)) heroHeadings.push(txt);
    }
  });

  // Discover pricing, careers, blog/changelog links on same origin
  let pricingHref = "";
  let careersHref = "";
  let blogHref = "";
  const socialLinks = new Set<string>();
  const baseOrigin = new URL(home.finalUrl).origin;

  $("a[href]").each((_, el) => {
    const href = ($(el).attr("href") || "").trim();
    const label = cleanText($(el).text()).toLowerCase();
    if (!href || href.startsWith("#") || href.startsWith("mailto:")) return;

    if (
      href.includes("linkedin.com/") ||
      href.includes("x.com/") ||
      href.includes("twitter.com/") ||
      href.includes("github.com/")
    ) {
      socialLinks.add(href);
      return;
    }

    let resolved = "";
    try {
      resolved = new URL(href, baseOrigin).toString();
    } catch {
      return;
    }
    if (!resolved.startsWith(baseOrigin)) return;

    if (!pricingHref && (resolved.includes("pricing") || label.includes("pricing"))) {
      pricingHref = resolved;
    } else if (
      !careersHref &&
      (resolved.includes("career") || resolved.includes("jobs") || label.includes("career"))
    ) {
      careersHref = resolved;
    } else if (
      !blogHref &&
      (resolved.includes("changelog") || resolved.includes("blog") || label.includes("changelog"))
    ) {
      blogHref = resolved;
    }
  });

  // Fetch up to 2 subpages in parallel
  const subPages = await Promise.all([
    pricingHref ? fetchHtmlSafely(pricingHref) : Promise.resolve(null),
    blogHref ? fetchHtmlSafely(blogHref) : Promise.resolve(null),
  ]);

  const scrapedEmails = new Set(extractEmailsFromHtml($, home.html));
  let combinedText = cleanText($("main, body").first().text());

  for (const sub of subPages) {
    if (!sub) continue;
    const sub$ = cheerio.load(sub.html);
    for (const em of extractEmailsFromHtml(sub$, sub.html)) {
      scrapedEmails.add(em);
    }
    combinedText += " " + cleanText(sub$("main, body").first().text()).slice(0, 1200);
  }

  const lowerAll = `${pageTitle} ${metaDescription} ${combinedText}`.toLowerCase();
  const pricingClues: string[] = [];
  let hasSelfServe = false;
  let hasDemoSales = false;

  if (/(\$\d+|\/mo|\/month|free trial|start for free|get started free|sign up free)/i.test(lowerAll)) {
    hasSelfServe = true;
    pricingClues.push("Self-serve / transparent pricing cues detected");
  }
  if (/(book a demo|request a demo|schedule a demo|talk to sales|contact sales|request access)/i.test(lowerAll)) {
    hasDemoSales = true;
    pricingClues.push("Demo / sales-led CTA detected");
  }
  if (pricingHref) {
    pricingClues.push(`Public pricing page found (${new URL(pricingHref).pathname})`);
  }

  const pricingModel: WebsiteSignals["pricingModel"] =
    hasSelfServe && hasDemoSales
      ? "hybrid"
      : hasSelfServe
        ? "plg_self_serve"
        : hasDemoSales
          ? "book_demo_sales"
          : "unknown";

  const gtmSignals: string[] = [];
  if (pricingModel === "plg_self_serve") gtmSignals.push("PLG / Self-serve signup motion");
  if (pricingModel === "book_demo_sales") gtmSignals.push("Founder-led / Demo-driven B2B sales");
  if (pricingModel === "hybrid") gtmSignals.push("Hybrid PLG + Enterprise Demo motion");
  if (blogHref) gtmSignals.push("Publishes blog or product changelog");
  if (careersHref) gtmSignals.push("Has public careers page");
  if (/soc\s*2|hipaa|gdpr|enterprise/i.test(lowerAll)) {
    gtmSignals.push("Targets mid-market / enterprise compliance buyers");
  }
  if (launchesSummary.length > 0) {
    gtmSignals.push(`Launch YC posts: ${launchesSummary[0].slice(0, 90)}`);
  }

  const hasGtmRole = jobs.some((j) =>
    /(growth|gtm|marketing|sales|business development|founder.?s associate|revenue|partnerships)/i.test(
      `${j.title} ${j.role ?? ""}`
    )
  );
  if (jobs.length > 0 && !hasGtmRole) {
    gtmSignals.push(`Hiring ${jobs.length} role(s) on YC, 0 dedicated GTM/Growth hires posted`);
  } else if (hasGtmRole) {
    gtmSignals.push("Explicitly hiring GTM/Growth/Sales roles on YC");
  }

  const mx = await mxPromise;

  return {
    fetchedAt: new Date().toISOString(),
    finalUrl: home.finalUrl,
    pageTitle,
    metaDescription,
    heroHeadings,
    pricingModel,
    pricingClues,
    gtmSignals,
    scrapedEmails: Array.from(scrapedEmails),
    careersUrl: careersHref || undefined,
    socialLinks: Array.from(socialLinks).slice(0, 6),
    textSnippet: combinedText.slice(0, 3200),
    ...mx,
  };
}

export async function researchStartup(startup: Startup): Promise<{
  founders: FounderInfo[];
  jobs: StartupJob[];
  websiteSignals: WebsiteSignals;
  selectedContactName: string;
  selectedContactTitle: string;
  selectedContactEmail: string;
}> {
  const domain = startup.domain || extractDomain(startup.website);

  // Run YC page scrape first (gives us launches & jobs) and website scrape in parallel when non-YC
  const ycPromise =
    startup.source === "yc" && (startup.ycUrl || startup.slug)
      ? scrapeYcCompanyPage(startup.ycUrl || startup.slug)
      : Promise.resolve({ founders: [], jobs: [], launchesSummary: [] });

  const ycData = await ycPromise;
  const websiteSignals = await scrapeStartupWebsite(
    startup.website,
    domain,
    ycData.launchesSummary,
    ycData.jobs
  );

  // Merge existing manually-added founders if YC scrape returned none
  const rawFounders =
    ycData.founders.length > 0
      ? ycData.founders
      : startup.founders.map((f) => ({
          name: f.name,
          title: f.title,
          bio: f.bio,
          linkedinUrl: f.linkedinUrl,
          twitterUrl: f.twitterUrl,
        }));

  const founders: FounderInfo[] = rawFounders.map((f) => ({
    ...f,
    guessedEmails: generateFounderEmailGuesses(f.name, domain, websiteSignals.scrapedEmails),
  }));

  // Pick best default recipient: prefer CEO / GTM / Growth / COO founder, else first founder, else generic domain alias
  const preferredFounder =
    founders.find((f) => /(ceo|growth|gtm|coo|sales|marketing)/i.test(f.title)) || founders[0];

  const selectedContactName =
    startup.selectedContactName || preferredFounder?.name || "Founding Team";
  const selectedContactTitle =
    startup.selectedContactTitle || preferredFounder?.title || "Co-founder";
  const selectedContactEmail =
    startup.selectedContactEmail ||
    preferredFounder?.guessedEmails[0]?.email ||
    websiteSignals.scrapedEmails[0] ||
    (domain ? `founders@${domain}` : "");

  return {
    founders,
    jobs: ycData.jobs,
    websiteSignals,
    selectedContactName,
    selectedContactTitle,
    selectedContactEmail,
  };
}
