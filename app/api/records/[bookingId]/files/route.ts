import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isSameOrigin, requireHost } from "@/lib/supabase/server";

const idSchema = z.string().uuid();
const maxFileSize = 10 * 1024 * 1024;
const pdfSignature = Buffer.from("%PDF-");

function isAllowedImage(mime: string, bytes: Buffer) {
  if (mime === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  return mime === "image/webp"
    && bytes.toString("ascii", 0, 4) === "RIFF"
    && bytes.toString("ascii", 8, 12) === "WEBP";
}

export async function POST(request: Request, context: { params: Promise<{ bookingId: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  const auth = await requireHost();
  if ("response" in auth) return auth.response;
  const { bookingId: recordId } = await context.params;
  if (!idSchema.safeParse(recordId).success) return NextResponse.json({ error: "Invalid record ID." }, { status: 400 });

  const length = Number(request.headers.get("content-length"));
  if (Number.isFinite(length) && length > maxFileSize + 100_000) {
    return NextResponse.json({ error: "File exceeds the 10 MB limit." }, { status: 413 });
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a JPG, PNG, WebP, or PDF file." }, { status: 400 });
  if (file.size < 1 || file.size > maxFileSize) return NextResponse.json({ error: "File must be smaller than 10 MB." }, { status: 413 });

  const { data: record, error: recordError } = await auth.supabase
    .from("consultation_records")
    .select("id")
    .eq("id", recordId)
    .maybeSingle();
  if (recordError) return NextResponse.json({ error: "Could not verify the consultation record." }, { status: 500 });
  if (!record) return NextResponse.json({ error: "Consultation record not found." }, { status: 404 });

  const original = Buffer.from(await file.arrayBuffer());
  let contents = original;
  let mime = file.type;
  let extension = "pdf";
  if (mime === "application/pdf") {
    if (!original.subarray(0, pdfSignature.length).equals(pdfSignature)) {
      return NextResponse.json({ error: "The file content does not match a PDF." }, { status: 415 });
    }
  } else {
    if (!isAllowedImage(mime, original)) {
      return NextResponse.json({ error: "Only valid JPG, PNG, WebP, or PDF files are accepted." }, { status: 415 });
    }
    try {
      contents = await sharp(original, { limitInputPixels: 40_000_000 }).rotate().jpeg({ quality: 85 }).toBuffer();
    } catch {
      return NextResponse.json({ error: "The image could not be safely decoded." }, { status: 415 });
    }
    mime = "image/jpeg";
    extension = "jpg";
  }
  if (contents.byteLength > maxFileSize) {
    return NextResponse.json({ error: "The processed file exceeds the 10 MB limit." }, { status: 413 });
  }

  const storageKey = `${recordId}/${randomUUID()}.${extension}`;
  const { error: uploadError } = await auth.supabase.storage
    .from("clinical-records")
    .upload(storageKey, contents, { contentType: mime, upsert: false });
  if (uploadError) return NextResponse.json({ error: "Could not upload the private record file." }, { status: 500 });

  const { data: fileRecord, error: insertError } = await auth.supabase
    .from("record_files")
    .insert({ record_id: recordId, storage_key: storageKey, mime, size_bytes: contents.byteLength })
    .select("id")
    .single();
  if (insertError) {
    const { error: cleanupError } = await auth.supabase.storage.from("clinical-records").remove([storageKey]);
    if (cleanupError) {
      return NextResponse.json({ error: "File metadata failed to save and storage cleanup also failed." }, { status: 500 });
    }
    return NextResponse.json({ error: "Could not save private file metadata." }, { status: 500 });
  }
  return NextResponse.json({ fileId: fileRecord.id }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
