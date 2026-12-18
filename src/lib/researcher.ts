import dns from "node:dns/promises";
import * as cheerio from "cheerio";
import { extractDomain } from "./db";
import type {
  FounderInfo,
  SignalEvent,
  Startup,
  StartupJob,
  WebsiteSignals,
} from "./types";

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

const FUNDING_REGEX =
  /\b(raised\s+\$[\d,.]+\s*[mkb]?|seed round|pre-seed|series\s+[a-d]\b|funding round|backed by\s+[A-Za-z0-9\s,&-]{3,50}|announc(?:ing|ed)\s+\$[\d,.]+|tender offer)\b/i;

const LAUNCH_REGEX =
  /\b(introducing|announcing|just launched|now available|we launched|v2\.0|release notes|changelog|public beta|generally available)\b/i;

function cleanText(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function extractSentencesMatching(text: string, regex: RegExp, max = 2): string[] {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => cleanText(s))
    .filter((s) => s.length >= 20 && s.length <= 240);

  const hits: string[] = [];
  for (const s of sentences) {
    if (regex.test(s) && !hits.includes(s)) {
      hits.push(s);
      if (hits.length >= max) break;
    }
  }
  return hits;
}

export function generateFounderEmailGuesses(
  fullName: string,
  domain: string,
  knownEmails: Array<{ email: string; source: string }> = []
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

  const parts = fullName
    .toLowerCase()
    .replace(/[^a-z\s-]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const first = parts[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1] : "";

  for (const item of knownEmails) {
    const lower = item.email.toLowerCase();
    if (lower.endsWith(`@${domain}`) && first && lower.includes(first)) {
      pushGuess(lower, item.source, "high");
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
  signals: SignalEvent[];
  launchEmails: string[];
  launchExcerpt: string;
}

async function scrapeYcCompanyPage(ycUrlOrSlug: string): Promise<YcPageScrapeResult> {
  if (!ycUrlOrSlug) {
    return { founders: [], jobs: [], signals: [], launchEmails: [], launchExcerpt: "" };
  }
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
    if (!res.ok) {
      return { founders: [], jobs: [], signals: [], launchEmails: [], launchExcerpt: "" };
    }

    const html = await res.text();
    const $ = cheerio.load(html);
    const dataPageAttr = $("[data-page]").attr("data-page");
    if (!dataPageAttr) {
      return { founders: [], jobs: [], signals: [], launchEmails: [], launchExcerpt: "" };
    }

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
          prettyRole?: string;
          location?: string;
          salaryRange?: string;
          createdAt?: string;
          applyUrl?: string;
          url?: string;
        }>;
        launches?: Array<{
          id?: number;
          title?: string;
          tagline?: string;
          body?: string;
          created_at?: string;
          ycdc_launch_url?: string;
          url?: string;
        }>;
        newsItems?: Array<{
          title?: string;
          url?: string;
          date?: string;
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
      role: j.prettyRole || j.role || undefined,
      location: j.location || undefined,
      url: j.applyUrl || (j.url ? `https://www.ycombinator.com${j.url}` : undefined),
    }));

    const signals: SignalEvent[] = [];
    const launchEmails = new Set<string>();
    let launchExcerpt = "";

    for (const l of (props.launches ?? []).slice(0, 3)) {
      const cleanBody = cleanText((l.body || "").replace(/!\[[^\]]*\]\([^)]+\)/g, ""));
      const emailHits = (l.body || "").match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g);
      if (emailHits) {
        for (const em of emailHits) {
          const lower = em.toLowerCase();
          if (!EMAIL_BLOCKLIST_PATTERNS.some((re) => re.test(lower))) {
            launchEmails.add(lower);
          }
        }
      }
      if (!launchExcerpt && cleanBody) {
        launchExcerpt = cleanBody.slice(0, 900);
      }
      signals.push({
        id: `yc-launch-${l.id ?? signals.length}`,
        category: "launch",
        title: l.title || "Launch YC Post",
        detail: cleanBody.slice(0, 220) || l.tagline || "Launched on YC",
        date: l.created_at ? l.created_at.slice(0, 10) : undefined,
        sourceUrl: l.ycdc_launch_url || l.url || targetUrl,
        sourceLabel: "Launch YC",
      });
    }

    for (const n of (props.newsItems ?? []).slice(0, 5)) {
      if (!n.title) continue;
      const isFunding = FUNDING_REGEX.test(n.title);
      signals.push({
        id: `yc-news-${signals.length}`,
        category: isFunding ? "funding" : "launch",
        title: n.title,
        detail: isFunding ? "Funding / valuation coverage listed on YC" : "Press / milestone listed on YC",
        date: n.date || undefined,
        sourceUrl: n.url || targetUrl,
        sourceLabel: "YC News",
      });
    }

    if (jobs.length > 0) {
      const gtmJobs = jobs.filter((j) =>
        /(growth|gtm|marketing|sales|business development|founder.?s associate|revenue|partnerships)/i.test(
          `${j.title} ${j.role ?? ""}`
        )
      );
      signals.push({
        id: "yc-jobs-summary",
        category: "hiring",
        title:
          gtmJobs.length > 0
            ? `Hiring ${gtmJobs.length} GTM/Growth & ${jobs.length - gtmJobs.length} other role(s)`
            : `Hiring ${jobs.length} non-GTM role(s) — 0 GTM/Growth hires posted`,
        detail: jobs.map((j) => `${j.title}${j.location ? ` (${j.location})` : ""}`).join(" • "),
        sourceUrl: targetUrl,
        sourceLabel: "YC Jobs",
      });
    }

    return {
      founders,
      jobs,
      signals,
      launchEmails: Array.from(launchEmails),
      launchExcerpt,
    };
  } catch {
    return { founders: [], jobs: [], signals: [], launchEmails: [], launchExcerpt: "" };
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
  ycJobs: StartupJob[],
  launchExcerpt: string
): Promise<{ websiteSignals: WebsiteSignals; webSignalEvents: SignalEvent[] }> {
  const mxPromise = checkDomainMx(domain);

  if (!website) {
    const mx = await mxPromise;
    return {
      websiteSignals: {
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
        textSnippet: launchExcerpt,
        ...mx,
      },
      webSignalEvents: [],
    };
  }

  const home = await fetchHtmlSafely(website);
  if (!home) {
    const mx = await mxPromise;
    return {
      websiteSignals: {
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
        textSnippet: launchExcerpt,
        ...mx,
      },
      webSignalEvents: [],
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

  let pricingHref = "";
  let careersHref = "";
  let blogHref = "";
  const externalAtsLinks = new Set<string>();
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

    if (/(ashbyhq\.com|greenhouse\.io|lever\.co|workable\.com|workatastartup\.com)/i.test(href)) {
      externalAtsLinks.add(href);
      if (!careersHref) careersHref = href;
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
      (resolved.includes("career") || resolved.includes("jobs") || label.includes("career") || label.includes("hiring"))
    ) {
      careersHref = resolved;
    } else if (
      !blogHref &&
      (resolved.includes("changelog") ||
        resolved.includes("blog") ||
        resolved.includes("news") ||
        label.includes("changelog") ||
        label.includes("blog"))
    ) {
      blogHref = resolved;
    }
  });

  const subPages = await Promise.all([
    pricingHref ? fetchHtmlSafely(pricingHref) : Promise.resolve(null),
    blogHref ? fetchHtmlSafely(blogHref) : Promise.resolve(null),
    careersHref && careersHref.startsWith(baseOrigin)
      ? fetchHtmlSafely(careersHref)
      : Promise.resolve(null),
  ]);

  const scrapedEmails = new Set(extractEmailsFromHtml($, home.html));
  const homeBodyText = cleanText($("main, body").first().text());
  let combinedText = homeBodyText;
  let blogText = "";
  let careersText = "";

  subPages.forEach((sub, idx) => {
    if (!sub) return;
    const sub$ = cheerio.load(sub.html);
    for (const em of extractEmailsFromHtml(sub$, sub.html)) {
      scrapedEmails.add(em);
    }
    const snippet = cleanText(sub$("main, body").first().text()).slice(0, 1400);
    combinedText += " " + snippet;
    if (idx === 1) blogText = snippet;
    if (idx === 2) careersText = snippet;
  });

  const webSignalEvents: SignalEvent[] = [];

  // Funding detection across home + blog/news
  const fundingHits = extractSentencesMatching(`${homeBodyText} ${blogText}`, FUNDING_REGEX, 2);
  for (const hit of fundingHits) {
    webSignalEvents.push({
      id: `web-funding-${webSignalEvents.length}`,
      category: "funding",
      title: "Funding / Investor Mention Detected",
      detail: hit,
      sourceUrl: blogHref || home.finalUrl,
      sourceLabel: blogHref ? "Website Blog/News" : "Website",
    });
  }

  // Launch / changelog detection
  const launchHits = extractSentencesMatching(`${heroHeadings.join(". ")}. ${blogText}`, LAUNCH_REGEX, 2);
  for (const hit of launchHits) {
    webSignalEvents.push({
      id: `web-launch-${webSignalEvents.length}`,
      category: "launch",
      title: blogHref ? "Product Launch / Changelog Signal" : "Product Launch Mention",
      detail: hit,
      sourceUrl: blogHref || home.finalUrl,
      sourceLabel: blogHref ? "Blog/Changelog" : "Website",
    });
  }

  // Hiring detection on website
  if (careersHref || externalAtsLinks.size > 0 || /we['’]re hiring|join our team/i.test(homeBodyText)) {
    const hasGtmMention = /\b(growth|gtm|go-to-market|marketing|sales|account executive|sdr|bdr|partnerships|intern)\b/i.test(
      careersText || ""
    );
    webSignalEvents.push({
      id: "web-hiring",
      category: "hiring",
      title: careersHref
        ? hasGtmMention
          ? "Careers Page Mentions GTM / Growth / Sales"
          : "Active Careers Page Found"
        : "Hiring Callout on Homepage",
      detail:
        careersText.slice(0, 200) ||
        (externalAtsLinks.size > 0
          ? `Job board linked: ${Array.from(externalAtsLinks)[0]}`
          : "Homepage mentions hiring / joining the team."),
      sourceUrl: careersHref || home.finalUrl,
      sourceLabel: "Careers",
    });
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

  const hasGtmRole = ycJobs.some((j) =>
    /(growth|gtm|marketing|sales|business development|founder.?s associate|revenue|partnerships)/i.test(
      `${j.title} ${j.role ?? ""}`
    )
  );
  if (ycJobs.length > 0 && !hasGtmRole) {
    gtmSignals.push(`Hiring ${ycJobs.length} role(s) on YC, 0 dedicated GTM/Growth hires posted`);
  } else if (hasGtmRole) {
    gtmSignals.push("Explicitly hiring GTM/Growth/Sales roles on YC");
  }

  if (pricingModel !== "unknown") {
    webSignalEvents.push({
      id: "web-gtm-motion",
      category: "gtm_motion",
      title:
        pricingModel === "plg_self_serve"
          ? "PLG / Self-Serve Funnel Detected"
          : pricingModel === "book_demo_sales"
            ? "Sales-Led Demo Funnel Detected"
            : "Hybrid PLG + Sales Funnel Detected",
      detail: pricingClues.join(" • ") || "Detected from homepage CTA and pricing copy",
      sourceUrl: pricingHref || home.finalUrl,
      sourceLabel: pricingHref ? "Pricing Page" : "Homepage",
    });
  }

  const mx = await mxPromise;
  const fullSnippet = launchExcerpt
    ? `${combinedText.slice(0, 2600)}\n\nLAUNCH YC EXCERPT:\n${launchExcerpt}`
    : combinedText.slice(0, 3200);

  return {
    websiteSignals: {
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
      textSnippet: fullSnippet,
      ...mx,
    },
    webSignalEvents,
  };
}

export async function researchStartup(startup: Startup): Promise<{
  founders: FounderInfo[];
  jobs: StartupJob[];
  signalEvents: SignalEvent[];
  websiteSignals: WebsiteSignals;
  selectedContactName: string;
  selectedContactTitle: string;
  selectedContactEmail: string;
}> {
  const domain = startup.domain || extractDomain(startup.website);

  const ycData =
    startup.source === "yc" && (startup.ycUrl || startup.slug)
      ? await scrapeYcCompanyPage(startup.ycUrl || startup.slug)
      : { founders: [], jobs: [], signals: [], launchEmails: [], launchExcerpt: "" };

  const { websiteSignals, webSignalEvents } = await scrapeStartupWebsite(
    startup.website,
    domain,
    ycData.jobs,
    ycData.launchExcerpt
  );

  // Merge scraped emails from both website and Launch YC posts
  const combinedKnownEmails = [
    ...ycData.launchEmails.map((email) => ({
      email,
      source: "Published in Launch YC post",
    })),
    ...websiteSignals.scrapedEmails.map((email) => ({
      email,
      source: "Found directly on website",
    })),
  ];

  const mergedScraped = Array.from(
    new Set([...ycData.launchEmails, ...websiteSignals.scrapedEmails])
  );
  websiteSignals.scrapedEmails = mergedScraped;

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
    guessedEmails: generateFounderEmailGuesses(f.name, domain, combinedKnownEmails),
  }));

  const preferredFounder =
    founders.find((f) => /(ceo|growth|gtm|coo|sales|marketing)/i.test(f.title)) || founders[0];

  const selectedContactName =
    startup.selectedContactName || preferredFounder?.name || "Founding Team";
  const selectedContactTitle =
    startup.selectedContactTitle || preferredFounder?.title || "Co-founder";
  const selectedContactEmail =
    startup.selectedContactEmail ||
    preferredFounder?.guessedEmails[0]?.email ||
    mergedScraped[0] ||
    (domain ? `founders@${domain}` : "");

  const signalEvents = [...ycData.signals, ...webSignalEvents];

  return {
    founders,
    jobs: ycData.jobs,
    signalEvents,
    websiteSignals,
    selectedContactName,
    selectedContactTitle,
    selectedContactEmail,
  };
}
