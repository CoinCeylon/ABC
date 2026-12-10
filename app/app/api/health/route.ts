// GET /api/health -> is the backend up, and can it reach midnight-service?
import { NextResponse } from "next/server";
import { midnightHealth } from "../../../lib/midnightClient";

export const dynamic = "force-dynamic";

export async function GET() {
  const midnight = await midnightHealth().catch((e: Error) => ({ ok: false, error: e.message }));
  return NextResponse.json({ ok: true, midnight, fakeCardano: process.env.FAKE_CARDANO === "1" });
}
