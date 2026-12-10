// GET /api/companies -> { suppliers, buyers } for the role switcher and the upload form's buyer dropdown.
import { NextResponse } from "next/server";
import { buyers, suppliers } from "../../../lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    suppliers: suppliers.map(({ id, name }) => ({ id, name })),
    buyers: buyers.map(({ id, name, grade }) => ({ id, name, grade })),
  });
}
