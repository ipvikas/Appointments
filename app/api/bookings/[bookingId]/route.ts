import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin, requireUser } from "@/lib/supabase/server";

const idSchema = z.string().uuid();

export async function DELETE(request: Request, context: { params: Promise<{ bookingId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const { bookingId } = await context.params;
  if (!idSchema.safeParse(bookingId).success) return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });

  const { error } = await auth.supabase.rpc("cancel_booking", { p_booking_id: bookingId });
  if (error) return NextResponse.json({ error: "This booking could not be cancelled. Check ownership and the cancellation cutoff." }, { status: 409 });
  return NextResponse.json({ cancelled: true }, { headers: { "Cache-Control": "no-store" } });
}
