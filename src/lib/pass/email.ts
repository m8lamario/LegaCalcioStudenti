import { Resend } from "resend";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function send({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.info(`[pass] Email per ${to} — ${subject}\n${text}`);
    return { ok: true as const };
  }
  const from = process.env.AUTH_FROM_EMAIL ?? "Lega Calcio Studenti <onboarding@resend.dev>";
  try {
    const { error } = await new Resend(apiKey).emails.send({ from, to, subject, html, text });
    if (error) {
      console.error(`[pass] Invio non riuscito a ${to}: ${error.message}`);
      return { ok: false as const };
    }
    return { ok: true as const };
  } catch (error) {
    console.error("[pass] Invio non riuscito", error);
    return { ok: false as const };
  }
}

export function sendPassEmail({
  to,
  holderName,
  competitionName,
  printUrl,
  walletUrl,
  areaUrl,
}: {
  to: string;
  holderName: string;
  competitionName: string;
  printUrl: string;
  walletUrl: string | null;
  areaUrl: string;
}) {
  const name = escapeHtml(holderName);
  const cup = escapeHtml(competitionName);
  const html = [
    `<p>Ciao ${name},</p>`,
    `<p>il tuo pass gironi per la ${cup} è attivo. Al cancello basta il QR, sul telefono o stampato.</p>`,
    `<p><a href="${printUrl}">Apri o stampa il pass</a></p>`,
    walletUrl ? `<p><a href="${walletUrl}">Aggiungi a Google Wallet</a></p>` : "",
    `<p>Tutti i tuoi pass, quando ti servono: <a href="${areaUrl}">${areaUrl}</a></p>`,
    `<p>Lega Calcio Studenti</p>`,
  ].join("");
  const text = [
    `Ciao ${holderName},`,
    `il tuo pass gironi per la ${competitionName} è attivo. Al cancello basta il QR, sul telefono o stampato.`,
    `Apri o stampa il pass: ${printUrl}`,
    walletUrl ? `Aggiungi a Google Wallet: ${walletUrl}` : "",
    `Tutti i tuoi pass: ${areaUrl}`,
    "Lega Calcio Studenti",
  ]
    .filter(Boolean)
    .join("\n\n");
  return send({ to, subject: `Il tuo pass · ${competitionName}`, html, text });
}

export function sendAreaLinkEmail({ to, link }: { to: string; link: string }) {
  const html = [
    "<p>Ciao,</p>",
    "<p>apri questo link per vedere i tuoi pass della Lega Calcio Studenti. Vale 30 minuti e una sola volta.</p>",
    `<p><a href="${link}">Apri i tuoi pass</a></p>`,
    "<p>Se non hai chiesto tu il link, ignora questa email.</p>",
  ].join("");
  const text = [
    "Ciao,",
    "apri questo link per vedere i tuoi pass della Lega Calcio Studenti. Vale 30 minuti e una sola volta.",
    link,
    "Se non hai chiesto tu il link, ignora questa email.",
  ].join("\n\n");
  return send({ to, subject: "I tuoi pass · Lega Calcio Studenti", html, text });
}
