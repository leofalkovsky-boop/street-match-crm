/**
 * Turns an email design into email-safe HTML: table layout, inline styles, 600px wide,
 * no external CSS or scripts. Pure, so the editor can preview it live in the browser.
 */
import type { EmailBlock, Listing, Settings } from "@/lib/types";

export interface RenderContext {
  settings: Settings;
  listings: Record<string, Pick<Listing, "address" | "city" | "price" | "beds" | "baths" | "url">>;
  /** Recipient for {first}/{name}; preview uses a sample name. */
  recipient?: { name?: string; address?: string };
  /** Unsubscribe link; required for real sends (CASL). */
  unsubscribeUrl?: string;
}

const esc = (s = "") => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const safeUrl = (u = "") => (/^(https?:|mailto:|tel:)/i.test(u.trim()) ? u.trim() : "#");
const money = (n?: number) => (n ? "$" + Math.round(n).toLocaleString("en-CA") : "");

export function personalize(text: string, ctx: RenderContext) {
  const name = ctx.recipient?.name || "";
  const first = name.split(" ")[0] || "there";
  return text.replace(/\{(first|name|address|agent)\}/g, (_, k: string) =>
    ({ first, name: name || "there", address: ctx.recipient?.address || "your home", agent: ctx.settings.agentName })[k] ?? "",
  );
}

/** Text with blank-line paragraphs and **bold**, escaped. */
function paragraphs(text: string, ctx: RenderContext, color: string) {
  return personalize(text, ctx)
    .split(/\n{2,}/)
    .map((p) => esc(p.trim()).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>"))
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:${color};">${p}</p>`)
    .join("");
}

const row = (inner: string, pad = "8px 32px") => `<tr><td style="padding:${pad};">${inner}</td></tr>`;

function block(b: EmailBlock, ctx: RenderContext): string {
  const s = ctx.settings;
  const ink = "#1f2430";
  switch (b.type) {
    case "header": {
      const photo = b.showPhoto && s.headshotUrl
        ? `<td width="64" style="padding-right:14px;"><img src="${esc(safeUrl(s.headshotUrl))}" width="64" height="64" alt="${esc(s.agentName)}" style="display:block;border-radius:32px;border:0;"></td>`
        : "";
      const logo = s.logoUrl
        ? `<img src="${esc(safeUrl(s.logoUrl))}" alt="${esc(s.agentName)}" height="40" style="display:block;border:0;max-width:220px;">`
        : `<div style="font-family:Georgia,'Times New Roman',serif;font-size:24px;color:#ffffff;">${esc(s.agentName)}</div>`;
      return `<tr><td style="background:${s.brandColor};padding:22px 32px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${photo}<td>${logo}<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:${s.accentColor};padding-top:4px;">${esc(s.agentTitle)}</div></td></tr></table></td></tr>`;
    }
    case "heading":
      return row(`<h1 style="margin:8px 0 4px;font-family:Georgia,'Times New Roman',serif;font-weight:normal;font-size:28px;line-height:1.2;color:${s.brandColor};">${esc(personalize(b.text, ctx))}</h1>`, "24px 32px 4px");
    case "text":
      return row(paragraphs(b.text, ctx, ink));
    case "image": {
      if (!b.url) return "";
      const img = `<img src="${esc(safeUrl(b.url))}" width="536" alt="${esc(b.alt)}" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:8px;">`;
      return row(b.link ? `<a href="${esc(safeUrl(b.link))}">${img}</a>` : img);
    }
    case "button":
      return row(
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${s.accentColor};border-radius:6px;"><a href="${esc(safeUrl(b.url))}" style="display:inline-block;padding:14px 26px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;">${esc(b.label)}</a></td></tr></table>`,
        "8px 32px 20px",
      );
    case "listing": {
      const l = ctx.listings[b.listingId];
      if (!l) return row(`<p style="font-family:Arial,sans-serif;color:#888;">[Choose a listing]</p>`);
      const facts = [money(l.price), l.beds ? `${l.beds} bed` : "", l.baths ? `${l.baths} bath` : ""].filter(Boolean).join(" · ");
      const link = l.url ? `<a href="${esc(safeUrl(l.url))}" style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:${s.accentColor};">View details</a>` : "";
      return row(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #e3e5ec;border-radius:8px;"><tr><td style="padding:18px 20px;"><div style="font-family:Georgia,'Times New Roman',serif;font-size:20px;color:${s.brandColor};">${esc(l.address)}${l.city && !l.address.includes(l.city) ? `, ${esc(l.city)}` : ""}</div><div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${ink};padding:4px 0 8px;">${esc(facts)}</div>${b.note ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${ink};padding-bottom:8px;">${esc(personalize(b.note, ctx))}</div>` : ""}${link}</td></tr></table>`,
      );
    }
    case "stats": {
      const items = b.items.filter((i) => i.value || i.label).slice(0, 3);
      if (!items.length) return "";
      const w = Math.floor(100 / items.length);
      const cells = items
        .map((i) => `<td width="${w}%" align="center" style="padding:14px 6px;background:#f4f3f1;"><div style="font-family:Georgia,'Times New Roman',serif;font-size:26px;color:${s.brandColor};">${esc(i.value)}</div><div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#5d6170;padding-top:4px;">${esc(i.label)}</div></td>`)
        .join(`<td width="8" style="font-size:0;">&nbsp;</td>`);
      return row(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cells}</tr></table>`);
    }
    case "divider":
      return row(`<div style="border-top:1px solid #e3e5ec;font-size:0;line-height:0;">&nbsp;</div>`, "12px 32px");
  }
}

export function renderEmail(design: { subject: string; preheader: string; blocks: EmailBlock[] }, ctx: RenderContext) {
  const s = ctx.settings;
  const footer = `<tr><td style="padding:24px 32px 32px;background:#f6f7fb;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#5d6170;">
<strong style="color:#1f2430;">${esc(s.agentName)}</strong>, ${esc(s.agentTitle)}<br>
${esc(s.brokerage)}${s.agentPhone ? ` · ${esc(s.agentPhone)}` : ""} · <a href="mailto:${esc(s.agentEmail)}" style="color:#5d6170;">${esc(s.agentEmail)}</a><br>
${s.mailingAddress ? esc(s.mailingAddress) : "[Add your mailing address in Settings]"}<br>
Mortgage services through 8Twelve Mortgage Corp., FSRA #13230. Not intended to solicit buyers or sellers currently under contract.<br>
<a href="${esc(ctx.unsubscribeUrl ?? "#")}" style="color:#5d6170;">Unsubscribe</a> from these emails.
</td></tr>`;
  const body = design.blocks.map((b) => block(b, ctx)).join("\n");
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(design.subject)}</title></head>
<body style="margin:0;padding:0;background:#eef0f4;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(personalize(design.preheader, ctx))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#eef0f4;"><tr><td align="center" style="padding:24px 8px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden;">
${body}
<tr><td style="height:16px;font-size:0;">&nbsp;</td></tr>
${footer}
</table></td></tr></table></body></html>`;
  return { html, text: renderText(design, ctx) };
}

export function renderText(design: { blocks: EmailBlock[] }, ctx: RenderContext) {
  const s = ctx.settings;
  const parts = design.blocks.map((b) => {
    switch (b.type) {
      case "header": return `${s.agentName}, ${s.agentTitle}`;
      case "heading": return personalize(b.text, ctx).toUpperCase();
      case "text": return personalize(b.text, ctx).replace(/\*\*(.+?)\*\*/g, "$1");
      case "image": return b.link ? `${b.alt}: ${b.link}` : "";
      case "button": return `${b.label}: ${b.url}`;
      case "listing": {
        const l = ctx.listings[b.listingId];
        return l ? `${l.address} · ${money(l.price)}${l.url ? `\n${l.url}` : ""}` : "";
      }
      case "stats": return b.items.map((i) => `${i.label}: ${i.value}`).join(" | ");
      case "divider": return "----";
    }
  });
  parts.push(`--\n${s.agentName}, ${s.brokerage}\n${s.mailingAddress ?? ""}\nUnsubscribe: ${ctx.unsubscribeUrl ?? ""}`);
  return parts.filter(Boolean).join("\n\n");
}
