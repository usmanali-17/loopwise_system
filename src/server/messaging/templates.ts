export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

type Mail = { subject: string; intro: string; label?: string | null; url?: string | null; from?: string; footerHtml?: string; footerText?: string };
/** Plain, table-based layout: the one thing every email client renders the same way. */
export function actionEmail({ subject, intro, label, url, from = "Loopwise", footerHtml = "", footerText = "" }: Mail) {
  const paragraphs = intro.split(/\n{2,}/).map((p) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:#14211c">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("");
  const button = label && url ? `<p style="margin:24px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#0e3b2e;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:13px 22px;border-radius:6px">${escapeHtml(label)}</a></p>` : "";
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#eef2ef;font-family:Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:8px"><tr><td style="padding:32px"><p style="margin:0 0 24px;font-size:14px;font-weight:700;color:#0e3b2e">${escapeHtml(from)}</p>${paragraphs}${button}</td></tr></table>${footerHtml ? `<p style="max-width:520px;font-size:12px;line-height:1.5;color:#56655e">${footerHtml}</p>` : ""}</td></tr></table></body></html>`;
  return { subject, html, text: [intro, label && url ? `${label}: ${url}` : "", footerText].filter(Boolean).join("\n\n") };
}
