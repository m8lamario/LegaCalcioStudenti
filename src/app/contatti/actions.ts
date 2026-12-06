"use server";

import { headers } from "next/headers";
import { Resend } from "resend";
import { z } from "zod";
import { consumeRateLimit } from "@/lib/auth/rate-limit";

const CONTACT_TO = "marketing@estudentsleague.com";
const CONTACT_IP_LIMIT = 3;
const CONTACT_WINDOW_MS = 15 * 60 * 1000;
const SEND_ERROR = "Il messaggio non è stato inviato. Riprova più tardi.";

const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Inserisci il nome.")
    .max(80, "Il nome è troppo lungo."),
  email: z.email("Inserisci un'email valida.").max(254, "L'email è troppo lunga."),
  message: z
    .string()
    .trim()
    .min(10, "Scrivi un messaggio più lungo.")
    .max(4000, "Il messaggio è troppo lungo."),
});

export type ContactFormState = {
  ok: boolean;
  error: string | null;
};

export async function sendContactMessage(
  _prev: ContactFormState,
  form: FormData,
): Promise<ContactFormState> {
  const honeypot = String(form.get("website") ?? "").trim();
  if (honeypot) {
    return { ok: true, error: null };
  }

  const parsed = contactSchema.safeParse({
    name: String(form.get("name") ?? ""),
    email: String(form.get("email") ?? "").trim(),
    message: String(form.get("message") ?? ""),
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Controlla i campi e riprova.",
    };
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return { ok: false, error: SEND_ERROR };
  }

  const ip = await requestIp();
  if (!consumeRateLimit(`contact:${ip}`, CONTACT_IP_LIMIT, CONTACT_WINDOW_MS)) {
    return {
      ok: false,
      error: "Hai inviato troppi messaggi. Riprova tra qualche minuto.",
    };
  }

  const { name, email, message } = parsed.data;
  const from =
    process.env.AUTH_FROM_EMAIL ?? "Lega Calcio Studenti <onboarding@resend.dev>";

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to: CONTACT_TO,
      replyTo: email,
      subject: `Messaggio dal sito — ${name.replaceAll(/\s+/g, " ")}`,
      html: contactEmailHtml(name, email, message),
    });

    if (error) {
      return { ok: false, error: SEND_ERROR };
    }
  } catch {
    return { ok: false, error: SEND_ERROR };
  }

  return { ok: true, error: null };
}

async function requestIp() {
  const h = await headers();
  return (
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    h.get("x-real-ip") ??
    "unknown"
  );
}

function contactEmailHtml(name: string, email: string, message: string) {
  const body = escapeHtml(message).replaceAll("\n", "<br />");
  return `<p>Nuovo messaggio dal sito Lega Calcio Studenti.</p>
<p><strong>Nome:</strong> ${escapeHtml(name)}</p>
<p><strong>Email:</strong> ${escapeHtml(email)}</p>
<p>${body}</p>`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
