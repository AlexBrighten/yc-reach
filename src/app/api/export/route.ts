import { connection } from "next/server";
import { listEmails, listStartups } from "@/lib/db";

function csvEscape(val: unknown): string {
  const str = String(val ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET() {
  await connection();
  const { startups } = listStartups({ usOnly: false, limit: 500 });
  const emails = listEmails();
  const latestEmailByStartup = new Map<number, (typeof emails)[number]>();
  for (const e of emails) {
    if (!latestEmailByStartup.has(e.startupId)) {
      latestEmailByStartup.set(e.startupId, e);
    }
  }

  const headers = [
    "Startup",
    "Batch",
    "Location",
    "Team Size",
    "Website",
    "Pipeline Stage",
    "Recipient Name",
    "Recipient Title",
    "Recipient Email",
    "Email Status",
    "Hook Category",
    "Angle Used",
    "Reply Outcome",
    "Reply Notes",
    "Subject",
    "Sent At",
    "Next Follow-up",
    "Notes",
  ];

  const rows = startups
    .filter((s) => s.pipelineStage !== "discovered" || latestEmailByStartup.has(s.id))
    .map((s) => {
      const em = latestEmailByStartup.get(s.id);
      return [
        s.name,
        s.batch,
        s.location,
        s.teamSize ?? "",
        s.website,
        s.pipelineStage,
        em?.recipientName || s.selectedContactName,
        em?.recipientTitle || s.selectedContactTitle,
        em?.recipientEmail || s.selectedContactEmail,
        em?.status || "",
        em?.hookCategory || "",
        em?.angleUsed || "",
        em?.replyOutcome || "",
        em?.replyNotes || "",
        em?.subject || "",
        em?.sentAt || s.lastContactedAt || "",
        s.nextFollowUpAt || "",
        s.notes,
      ]
        .map(csvEscape)
        .join(",");
    });

  const csv = [headers.join(","), ...rows].join("\r\n");

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="yc-gtm-intern-outreach.csv"',
    },
  });
}
