import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin, requireUser } from "@/lib/supabase/server";

const paymentSchema = z.object({
  bookingId: z.string().uuid(),
  utr: z.string().trim().min(6).max(64),
});

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const body: unknown = await request.json().catch(() => null);
  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "A valid bookingId and UPI reference are required." }, { status: 400 });

  const { error } = await auth.supabase.rpc("submit_payment", {
    p_booking_id: parsed.data.bookingId,
    p_utr: parsed.data.utr,
  });
  if (error) {
    const duplicate = error.code === "23505";
    return NextResponse.json(
      { error: duplicate ? "This UPI reference has already been used." : "Could not submit payment for this booking." },
      { status: duplicate ? 409 : 400 },
    );
  }
  return NextResponse.json({ submitted: true }, { status: 202, headers: { "Cache-Control": "no-store" } });
}
