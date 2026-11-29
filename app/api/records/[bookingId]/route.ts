import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin, requireHost, requireUser } from "@/lib/supabase/server";

const idSchema = z.string().uuid();
const recordSchema = z.object({
  notesText: z.string().max(50000).default(""),
  followUpDays: z.number().int().min(1).max(3650).nullable().optional(),
});

function requestIp(request: Request) {
  const candidate = request.headers.get("x-real-ip")?.trim();
  return candidate && isIP(candidate) ? candidate : null;
}

export async function GET(request: Request, context: { params: Promise<{ bookingId: string }> }) {
  const auth = await requireUser();
  if ("response" in auth) return auth.response;
  const { bookingId } = await context.params;
  if (!idSchema.safeParse(bookingId).success) return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });

  const { data: records, error: recordError } = await auth.supabase
    .from("consultation_records")
    .select("id, booking_id, attendee_id, notes_text, follow_up_days, version, created_at")
    .eq("booking_id", bookingId)
    .order("version", { ascending: false });
  if (recordError) return NextResponse.json({ error: "Could not load consultation records." }, { status: 500 });

  const { data: auditResult, error: auditError } = await auth.supabase.rpc("audit_clinical_access", {
    p_action: "read",
    p_resource: "booking_records",
    p_resource_id: bookingId,
    p_ip: requestIp(request),
  });
  if (auditError) {
    const denied = auditError.message.includes("Record access denied");
    return NextResponse.json(
      { error: denied ? "You cannot access these consultation records." : "Could not record clinical-record access." },
      { status: denied ? 403 : 500 },
    );
  }
  void auditResult;

  if (!records?.length) {
    return NextResponse.json({ records: [] }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const recordIds = records.map((record) => record.id);
  const { data: files, error: filesError } = await auth.supabase
    .from("record_files")
    .select("id, record_id, storage_key, mime, size_bytes, created_at")
    .in("record_id", recordIds);
  if (filesError) return NextResponse.json({ error: "Could not load private record files." }, { status: 500 });

  const filesWithLinks = await Promise.all((files ?? []).map(async (file) => {
    const { data, error } = await auth.supabase.storage
      .from("clinical-records")
      .createSignedUrl(file.storage_key, 60, { download: true });
    if (error || !data) return null;

    const { error: fileAuditError } = await auth.supabase.rpc("audit_clinical_access", {
      p_action: "download",
      p_resource: "record_file",
      p_resource_id: file.record_id,
      p_ip: requestIp(request),
    });
    if (fileAuditError) return null;
    return { ...file, signedUrl: data.signedUrl };
  }));
  const failedFile = filesWithLinks.some((file) => file === null);
  if (failedFile) {
    return NextResponse.json({ error: "Could not issue an audited private file link." }, { status: 500 });
  }
  const accessibleFiles = filesWithLinks.filter((file): file is NonNullable<typeof file> => file !== null);

  return NextResponse.json({
    records: records.map((record) => ({
      ...record,
      files: accessibleFiles.filter((file) => file.record_id === record.id),
    })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request, context: { params: Promise<{ bookingId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireHost();
  if ("response" in auth) return auth.response;
  const { bookingId } = await context.params;
  if (!idSchema.safeParse(bookingId).success) return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });

  const body: unknown = await request.json().catch(() => null);
  const parsed = recordSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid consultation record." }, { status: 400 });

  const { data: recordId, error } = await auth.supabase.rpc("create_consultation_record", {
    p_booking_id: bookingId,
    p_notes_text: parsed.data.notesText,
    p_follow_up_days: parsed.data.followUpDays ?? null,
  });
  if (error) return NextResponse.json({ error: "Records can only be added to a completed visit." }, { status: 409 });
  return NextResponse.json({ recordId }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
