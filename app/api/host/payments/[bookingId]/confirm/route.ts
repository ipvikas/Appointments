import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin, requireHost } from "@/lib/supabase/server";

const idSchema = z.string().uuid();

export async function POST(request: Request, context: { params: Promise<{ bookingId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireHost();
  if ("response" in auth) return auth.response;
  const { bookingId } = await context.params;
  if (!idSchema.safeParse(bookingId).success) return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });

  const { error } = await auth.supabase.rpc("confirm_payment", { p_booking_id: bookingId });
  if (error) return NextResponse.json({ error: "Could not confirm payment. Verify the submitted UPI payment first." }, { status: 409 });
  return NextResponse.json({ confirmed: true }, { headers: { "Cache-Control": "no-store" } });
}
