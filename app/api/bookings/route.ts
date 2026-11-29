import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin, requireUser } from "@/lib/supabase/server";

const bookingSchema = z.object({ slotId: z.string().uuid() });

export async function GET() {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const { data, error } = await auth.supabase
    .from("bookings")
    .select("id, attendee_id, status, fee_paise, hold_expires_at, created_at, slot:slots(start_utc, end_utc), attendee:profiles!bookings_attendee_id_fkey(name, email, phone)")
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: "Could not load appointments." }, { status: 500 });
  return NextResponse.json({ bookings: data }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const body: unknown = await request.json().catch(() => null);
  const parsed = bookingSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "A valid slotId is required." }, { status: 400 });

  const { data: bookingId, error } = await auth.supabase.rpc("book_slot", { p_slot_id: parsed.data.slotId });
  if (error) {
    const unavailable = error.message.includes("no longer available");
    return NextResponse.json(
      { error: unavailable ? "This appointment slot is no longer available." : "Could not reserve this appointment slot." },
      { status: unavailable ? 409 : 400 },
    );
  }
  return NextResponse.json({ bookingId }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
