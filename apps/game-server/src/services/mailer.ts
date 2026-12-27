/**
 * Zero-dependency transactional email helper for TableFolk password reset emails.
 * Supports:
 * 1. Personal Gmail via Google Apps Script HTTPS Web App (MAIL_WEBHOOK_URL + MAIL_WEBHOOK_SECRET) — $0, 0 3rd-party services
 * 2. Resend HTTPS API (RESEND_API_KEY) — $0 up to 3,000/mo with custom domain
 * 3. Brevo HTTPS API (BREVO_API_KEY) — $0 up to 300/day
 * All providers use HTTPS port 443 (Render Free Tier compatible).
 */

export interface PasswordResetEmailParams {
  to: string;
  displayName: string;
  resetUrl: string;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: "webhook" | "resend" | "brevo" | "none";
}

export function isEmailDeliveryConfigured(): boolean {
  return Boolean(
    process.env.MAIL_WEBHOOK_URL?.trim() ||
      process.env.RESEND_API_KEY?.trim() ||
      process.env.BREVO_API_KEY?.trim()
  );
}

export function getPublicWebOrigin(): string {
  const raw = process.env.WEB_ORIGIN?.trim() || "";
  const firstOrigin = raw
    .split(",")
    .map((s) => s.trim())
    .find(Boolean);
  if (firstOrigin) {
    return firstOrigin.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildResetEmailContent(params: PasswordResetEmailParams): {
  subject: string;
  text: string;
  html: string;
} {
  const safeName = escapeHtml(params.displayName || "Café Regular");
  const safeUrl = escapeHtml(params.resetUrl);
  const subject = "Reset your TableFolk password";
  const text = [
    `Hi ${params.displayName || "Café Regular"},`,
    "",
    "We received a request to reset your TableFolk password.",
    "Open the link below within 30 minutes to choose a new password:",
    params.resetUrl,
    "",
    "If you didn't request this, you can safely ignore this email — your password has not changed.",
    "",
    "— TableFolk Café",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#faf4ea;font-family:Nunito,system-ui,-apple-system,sans-serif;color:#2b1d12;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#fffdf8;border:1px solid #dfd3c0;border-radius:20px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;background:#215440;color:#ffffff;">
          <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;">TableFolk Café</div>
          <div style="font-size:13px;opacity:0.88;margin-top:4px;">Password reset request</div>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <p style="margin:0 0 14px;font-size:15px;line-height:1.55;">Hi <strong>${safeName}</strong>,</p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.55;">Click the button below within <strong>30 minutes</strong> to set a new password for your TableFolk account:</p>
          <p style="margin:0 0 24px;text-align:center;">
            <a href="${safeUrl}" style="display:inline-block;padding:13px 26px;background:#226047;color:#ffffff;text-decoration:none;font-weight:800;font-size:15px;border-radius:12px;">Reset Password</a>
          </p>
          <p style="margin:0 0 10px;font-size:12px;color:#6e5c4d;line-height:1.5;">Or copy and paste this link into your browser:</p>
          <p style="margin:0 0 20px;font-size:12px;word-break:break-all;color:#215440;">${safeUrl}</p>
          <p style="margin:0;font-size:12px;color:#7b6858;line-height:1.5;">If you did not request a password reset, you can safely ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendPasswordResetEmail(
  params: PasswordResetEmailParams
): Promise<EmailDeliveryResult> {
  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();
  const webhookSecret = process.env.MAIL_WEBHOOK_SECRET?.trim() || "";
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  const fromAddress =
    process.env.MAIL_FROM?.trim() || "TableFolk Café <onboarding@resend.dev>";

  const { subject, text, html } = buildResetEmailContent(params);

  // 1. Personal Gmail via Google Apps Script HTTPS Web App
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          secret: webhookSecret,
          to: params.to,
          subject,
          text,
          html,
          name: "TableFolk Café",
        }),
      });
      const rawText = await res.text().catch(() => "");
      let parsed: { ok?: boolean; error?: string } | null = null;
      try {
        parsed = JSON.parse(rawText) as { ok?: boolean; error?: string };
      } catch {
        parsed = null;
      }
      if (!res.ok || !parsed?.ok) {
        console.error(
          `[TableFolk Mailer] Mail webhook error (${res.status}):`,
          parsed?.error || rawText.slice(0, 240)
        );
        return { delivered: false, provider: "webhook" };
      }
      return { delivered: true, provider: "webhook" };
    } catch (err) {
      console.error("[TableFolk Mailer] Mail webhook network error:", err);
      return { delivered: false, provider: "webhook" };
    }
  }

  // 2. Resend HTTPS API
  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [params.to],
          subject,
          html,
          text,
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.error(`[TableFolk Mailer] Resend error (${res.status}):`, body);
        return { delivered: false, provider: "resend" };
      }
      return { delivered: true, provider: "resend" };
    } catch (err) {
      console.error("[TableFolk Mailer] Resend network error:", err);
      return { delivered: false, provider: "resend" };
    }
  }

  // 3. Brevo HTTPS API
  if (brevoKey) {
    const senderMatch = fromAddress.match(/^(.*)<([^>]+)>$/);
    const senderName = senderMatch ? senderMatch[1]!.trim() : "TableFolk Café";
    const senderEmail = senderMatch ? senderMatch[2]!.trim() : fromAddress;
    try {
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: params.to, name: params.displayName }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.error(`[TableFolk Mailer] Brevo error (${res.status}):`, body);
        return { delivered: false, provider: "brevo" };
      }
      return { delivered: true, provider: "brevo" };
    } catch (err) {
      console.error("[TableFolk Mailer] Brevo network error:", err);
      return { delivered: false, provider: "brevo" };
    }
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(
      `[TableFolk Mailer] Dev password reset link for ${params.to}: ${params.resetUrl}`
    );
  } else {
    console.warn(
      "[TableFolk Mailer] Password reset requested but MAIL_WEBHOOK_URL / RESEND_API_KEY / BREVO_API_KEY is not set."
    );
  }
  return { delivered: false, provider: "none" };
}
