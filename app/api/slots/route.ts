import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
});

function localMidnightUtc(date: string, timeZone: string) {
  const [year, month, day] = date.split("-").map(Number);
  const target = Date.UTC(year, month - 1, day);
  let candidate = target;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map(({ type, value }) => [type, value]));
    const actualAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    candidate += target - actualAsUtc;
  }
  return new Date(candidate);
}

function nextCalendarDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

export async function GET(request: NextRequest) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;

  const parsedDate = dateSchema.safeParse(request.nextUrl.searchParams.get("date"));
  if (!parsedDate.success) return NextResponse.json({ error: "Provide date as YYYY-MM-DD." }, { status: 400 });

  const { data: settings, error: settingsError } = await auth.supabase
    .from("host_settings")
    .select("timezone")
    .eq("singleton", true)
    .maybeSingle();
  if (settingsError) return NextResponse.json({ error: "Could not load appointment settings." }, { status: 500 });
  if (!settings) return NextResponse.json({ error: "Appointment availability is not configured." }, { status: 503 });

  const timeZone = settings.timezone;
  let start: Date;
  let end: Date;
  try {
    start = localMidnightUtc(parsedDate.data, timeZone);
    end = localMidnightUtc(nextCalendarDate(parsedDate.data), timeZone);
  } catch {
    return NextResponse.json({ error: "The configured host timezone is invalid." }, { status: 500 });
  }

  const { data, error } = await auth.supabase
    .from("slots")
    .select("id, start_utc, end_utc")
    .eq("state", "free")
    .gte("start_utc", start.toISOString())
    .lt("start_utc", end.toISOString())
    .order("start_utc");
  if (error) return NextResponse.json({ error: "Could not load available appointments." }, { status: 500 });
  return NextResponse.json({ slots: data }, { headers: { "Cache-Control": "private, max-age=15, stale-while-revalidate=30" } });
}
