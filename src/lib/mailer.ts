import nodemailer from "nodemailer";
import {
  getCandidateProfile,
  getEmailById,
  getSentTodayCount,
  recordSendLog,
  resolveRuntimeCredentials,
  updateOutreachEmail,
  updateStartupFields,
} from "./db";
import type { OutreachEmail } from "./types";

function createGmailTransporter() {
  const creds = resolveRuntimeCredentials();
  if (!creds.gmailUser || !creds.gmailAppPassword) {
    throw new Error(
      "Gmail SMTP credentials are missing. Add your Gmail address and 16-character App Password in Profile & Setup (or .env.local)."
    );
  }
  const cleanPassword = creds.gmailAppPassword.replace(/\s+/g, "");
  const profile = getCandidateProfile();
  const senderName = creds.senderName || profile.fullName || creds.gmailUser.split("@")[0];

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: {
      user: creds.gmailUser,
      pass: cleanPassword,
    },
  });

  return {
    transporter,
    fromHeader: `"${senderName.replace(/"/g, "")}" <${creds.gmailUser}>`,
    creds,
  };
}

export async function testGmailConnection(): Promise<{
  ok: boolean;
  gmailUser?: string;
  error?: string;
}> {
  try {
    const { transporter, creds } = createGmailTransporter();
    await transporter.verify();
    return { ok: true, gmailUser: creds.gmailUser };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Gmail SMTP verification failed",
    };
  }
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export async function sendOutreachEmailStep(
  emailId: number,
  step: "initial" | "follow_up_1" | "follow_up_2" = "initial"
): Promise<OutreachEmail> {
  const email = getEmailById(emailId);
  if (!email) {
    throw new Error("Email draft not found");
  }
  if (!isValidEmail(email.recipientEmail)) {
    throw new Error(`Invalid recipient email: "${email.recipientEmail}"`);
  }

  const creds = resolveRuntimeCredentials();
  const sentToday = getSentTodayCount();
  if (sentToday >= creds.dailySendLimit) {
    throw new Error(
      `Daily send limit reached (${sentToday}/${creds.dailySendLimit}). Raise the cap in Settings or wait until tomorrow to protect Gmail deliverability.`
    );
  }

  let subjectToSend = email.subject.trim();
  let textToSend = email.body.trim();
  let headers: Record<string, string> = {};

  if (step === "follow_up_1") {
    if (!email.followUp1Body.trim()) {
      throw new Error("Follow-up #1 text is empty.");
    }
    subjectToSend = subjectToSend.toLowerCase().startsWith("re:")
      ? subjectToSend
      : `Re: ${subjectToSend}`;
    textToSend = email.followUp1Body.trim();
    if (email.smtpMessageId) {
      headers = {
        "In-Reply-To": email.smtpMessageId,
        References: email.smtpMessageId,
      };
    }
  } else if (step === "follow_up_2") {
    if (!email.followUp2Body.trim()) {
      throw new Error("Follow-up #2 text is empty.");
    }
    subjectToSend = subjectToSend.toLowerCase().startsWith("re:")
      ? subjectToSend
      : `Re: ${subjectToSend}`;
    textToSend = email.followUp2Body.trim();
    if (email.smtpMessageId) {
      headers = {
        "In-Reply-To": email.smtpMessageId,
        References: email.smtpMessageId,
      };
    }
  }

  if (!subjectToSend || !textToSend) {
    throw new Error("Email subject and body cannot be empty.");
  }

  const { transporter, fromHeader } = createGmailTransporter();

  try {
    const info = await transporter.sendMail({
      from: fromHeader,
      to: email.recipientEmail.trim(),
      subject: subjectToSend,
      text: textToSend,
      headers,
    });

    const nowIso = new Date().toISOString();
    const messageId = info.messageId || `<${Date.now()}.${email.id}@coldemail.local>`;

    recordSendLog({
      emailId: email.id,
      stepType: step,
      recipientEmail: email.recipientEmail.trim(),
      subject: subjectToSend,
      smtpMessageId: messageId,
    });

    if (step === "initial") {
      const nextFollowUp = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
      const updated = updateOutreachEmail(email.id, {
        status: "sent",
        smtpMessageId: messageId,
        sentAt: nowIso,
        errorMessage: null,
      });
      updateStartupFields(email.startupId, {
        pipelineStage: "sent",
        lastContactedAt: nowIso,
        nextFollowUpAt: nextFollowUp,
      });
      return updated!;
    }

    if (step === "follow_up_1") {
      const nextFollowUp = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString();
      const updated = updateOutreachEmail(email.id, {
        status: "follow_up_1_sent",
        followUp1SentAt: nowIso,
        errorMessage: null,
      });
      updateStartupFields(email.startupId, {
        pipelineStage: "sent",
        lastContactedAt: nowIso,
        nextFollowUpAt: nextFollowUp,
      });
      return updated!;
    }

    const updated = updateOutreachEmail(email.id, {
      status: "follow_up_2_sent",
      followUp2SentAt: nowIso,
      errorMessage: null,
    });
    updateStartupFields(email.startupId, {
      pipelineStage: "sent",
      lastContactedAt: nowIso,
      nextFollowUpAt: null,
    });
    return updated!;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Failed to send email";
    updateOutreachEmail(email.id, {
      status: step === "initial" ? "failed" : email.status,
      errorMessage: errMsg,
    });
    throw new Error(errMsg);
  }
}
