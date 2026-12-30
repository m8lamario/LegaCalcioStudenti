import { NextResponse } from "next/server";
import { destroyPlayerSession } from "@/lib/player-auth/session";

export async function POST(request: Request) {
  await destroyPlayerSession();
  return NextResponse.redirect(new URL("/area-giocatore/login", request.url));
}
