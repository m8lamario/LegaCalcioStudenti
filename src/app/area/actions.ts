"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { requestAreaLink } from "@/lib/pass/holder";

export type AreaLinkState =
  | { status: "idle"; error: string | null }
  | { status: "sent"; email: string };

export async function askAreaLink(_prev: AreaLinkState, form: FormData): Promise<AreaLinkState> {
  const parsed = z.email().max(254).safeParse(String(form.get("email") ?? "").trim());
  if (!parsed.success) {
    return { status: "idle", error: "Scrivi l'email con cui hai preso il pass." };
  }
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown";
  await requestAreaLink(parsed.data, ip);
  return { status: "sent", email: parsed.data.toLowerCase() };
}
