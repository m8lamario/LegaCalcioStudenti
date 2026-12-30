import { NextResponse } from "next/server";
import { PhotoValidationError } from "@/lib/blob-photos";
import { isPlayerAccountsEnabled } from "@/lib/integrations/flags";
import { getCurrentPlayer } from "@/lib/player-auth/session";
import { PhotoNotAllowedError, removeLinkedPlayerPhoto, uploadLinkedPlayerPhoto } from "@/lib/player-auth/photos";

function notFound() {
  return NextResponse.json({ error: "not_found" }, { status: 404 });
}

export async function POST(request: Request) {
  if (!isPlayerAccountsEnabled()) return notFound();
  const player = await getCurrentPlayer();
  if (!player) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const form = await request.formData();
  const file = form.get("photo");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  try {
    const uploaded = await uploadLinkedPlayerPhoto({ playerAccountId: player.id, bytes });
    return NextResponse.json({ ok: true, uploaded });
  } catch (error) {
    if (error instanceof PhotoValidationError) {
      return NextResponse.json({ error: error.code }, { status: 400 });
    }
    if (error instanceof PhotoNotAllowedError) {
      return NextResponse.json({ error: "not_allowed" }, { status: 403 });
    }
    throw error;
  }
}

export async function DELETE() {
  if (!isPlayerAccountsEnabled()) return notFound();
  const player = await getCurrentPlayer();
  if (!player) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await removeLinkedPlayerPhoto({ playerAccountId: player.id });
  return NextResponse.json({ ok: true });
}
