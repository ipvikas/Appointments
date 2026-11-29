import { isIP } from "node:net";
import { CalendarDays, Clock3, FileText, HeartPulse, ShieldCheck } from "lucide-react";
import Image from "next/image";
import QRCode from "qrcode";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createSupabaseServerClient, hasSupabaseConfig } from "@/lib/supabase/server";
import { AvailableSlots, CancelBooking, PaymentSubmission } from "./portal-actions";

type Booking = {
  id: string;
  status: string;
  fee_paise: number;
  hold_expires_at: string | null;
  slot: { start_utc: string; end_utc: string } | { start_utc: string; end_utc: string }[] | null;
};

function dateLabel(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone,
  }).format(new Date(value));
}

function timeLabel(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(value));
}

function isUpcoming(booking: Booking) {
  const slot = getBookingSlot(booking);
  return slot && new Date(slot.start_utc).getTime() >= Date.now()
    && !["CANCELLED", "NO_SHOW", "COMPLETED"].includes(booking.status);
}

function getBookingSlot(booking: Booking) {
  return Array.isArray(booking.slot) ? booking.slot[0] ?? null : booking.slot;
}

export default function AttendeePortal() {
  if (!hasSupabaseConfig()) redirect("/login");

  return (
    <Suspense fallback={<main className="portal-shell auth-loading" role="status">Loading your portal…</main>}>
      <AuthenticatedPortal />
    </Suspense>
  );
}

async function AuthenticatedPortal() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, name, email")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) throw new Error("Could not load attendee profile.");
  if (!profile || profile.role !== "attendee") redirect("/");

  const [{ data: settings, error: settingsError }, { data: bookingRows, error: bookingsError }, { data: records, error: recordsError }] = await Promise.all([
    supabase.from("host_settings").select("timezone, vpa, display_name, host_phone, fee_paise").eq("singleton", true).maybeSingle(),
    supabase.from("bookings").select("id, status, fee_paise, hold_expires_at, slot:slots(start_utc, end_utc)").order("created_at", { ascending: false }),
    supabase.from("consultation_records").select("id, booking_id, notes_text, follow_up_days, version, created_at").eq("attendee_id", user.id).order("created_at", { ascending: false }),
  ]);
  if (settingsError || bookingsError || recordsError) throw new Error("Could not load your private appointment information.");

  const timezone = settings?.timezone ?? "Asia/Kolkata";
  const bookings: Booking[] = bookingRows ?? [];
  const recordRows = records ?? [];
  const requestHeaders = await headers();
  const ipHeader = requestHeaders.get("x-real-ip");
  const ip = ipHeader && isIP(ipHeader) ? ipHeader : null;

  for (const record of recordRows) {
    const { error } = await supabase.rpc("audit_clinical_access", {
      p_action: "read",
      p_resource: "consultation_record",
      p_resource_id: record.id,
      p_ip: ip,
    });
    if (error) throw new Error("Could not record access to a private consultation record.");
  }

  const recordIds = recordRows.map(({ id }) => id);
  const { data: files, error: filesError } = recordIds.length
    ? await supabase.from("record_files").select("id, record_id, storage_key, mime, created_at").in("record_id", recordIds)
    : { data: [], error: null };
  if (filesError) throw new Error("Could not load private record attachments.");
  const privateFiles = await Promise.all((files ?? []).map(async (file) => {
    const { data, error } = await supabase.storage.from("clinical-records").createSignedUrl(file.storage_key, 60, { download: true });
    if (error || !data) throw new Error("Could not issue a private attachment link.");
    const { error: auditError } = await supabase.rpc("audit_clinical_access", {
      p_action: "download",
      p_resource: "record_file",
      p_resource_id: file.record_id,
      p_ip: ip,
    });
    if (auditError) throw new Error("Could not audit a private attachment download.");
    return { ...file, signedUrl: data.signedUrl };
  }));

  const upcoming = bookings.filter(isUpcoming);
  const hostVpa = settings?.vpa ?? "";
  const hostName = settings?.display_name || "Your provider";
  const paymentQrs = await Promise.all(upcoming
    .filter((booking) => booking.status === "PENDING_PAYMENT")
    .map(async (booking) => {
      const link = `upi://pay?pa=${encodeURIComponent(hostVpa)}&pn=${encodeURIComponent(hostName)}&am=${(booking.fee_paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(booking.id)}`;
      return [booking.id, await QRCode.toDataURL(link, { width: 180, margin: 1 })] as const;
    }));
  const qrByBooking = new Map(paymentQrs);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());

  return (
    <main className="portal-shell">
      <header className="portal-topbar">
        <div className="portal-logo"><span><HeartPulse size={19} /></span><strong>wellnest</strong></div>
        <div className="portal-user"><span>{profile.name || profile.email}</span><span className="portal-user-mark">{(profile.name || profile.email).slice(0, 1).toUpperCase()}</span></div>
      </header>
      <div className="portal-content">
        <div className="portal-welcome"><div className="portal-welcome-icon"><HeartPulse size={20} /></div><div><span>YOUR CARE, ALL IN ONE PLACE</span><h1>Hello, {profile.name || "there"}.</h1><p>Appointments, visit notes, and follow-ups, kept together.</p></div></div>

        <section className="portal-section">
          <div className="portal-section-heading"><div><span>YOUR SCHEDULE</span><h2>Upcoming appointments</h2></div><CalendarDays size={19} /></div>
          {upcoming.length ? <div className="portal-bookings">{upcoming.map((booking) => {
            const slot = getBookingSlot(booking);
            if (!slot) return null;
            const qrImage = qrByBooking.get(booking.id);
            const waText = `Hello ${hostName}, I’m following up about my appointment on ${dateLabel(slot.start_utc, timezone)} at ${timeLabel(slot.start_utc, timezone)}. Booking ID: ${booking.id}.`;
            const waUrl = settings?.host_phone
              ? `https://wa.me/${settings.host_phone.replace(/\D/g, "")}?text=${encodeURIComponent(waText)}`
              : null;
            return <article className="portal-booking" key={booking.id}>
              <div className="portal-booking-date"><span>{new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: timezone }).format(new Date(slot.start_utc)).toUpperCase()}</span><strong>{new Intl.DateTimeFormat("en-IN", { day: "2-digit", timeZone: timezone }).format(new Date(slot.start_utc))}</strong></div>
              <div className="portal-booking-main"><span className="portal-booking-status">{booking.status.replaceAll("_", " ")}</span><h3>{dateLabel(slot.start_utc, timezone)}</h3><p><Clock3 size={14} /> {timeLabel(slot.start_utc, timezone)} · 10 minutes <span>·</span> ₹{(booking.fee_paise / 100).toLocaleString("en-IN")}</p><small>Booking ID · {booking.id}</small></div>
              {booking.status === "PENDING_PAYMENT" && <div className="portal-payment">{qrImage && <Image src={qrImage} alt={`UPI payment QR for booking ${booking.id}`} width={100} height={100} unoptimized />}<div><strong>Payment pending</strong><span>Pay and submit the UTR for verification.</span><PaymentSubmission bookingId={booking.id} /><a href={`upi://pay?pa=${encodeURIComponent(hostVpa)}&pn=${encodeURIComponent(hostName)}&am=${(booking.fee_paise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(booking.id)}`}>Pay with UPI app</a></div></div>}
              {booking.status === "PAYMENT_SUBMITTED" && <div className="portal-awaiting">Payment submitted · Waiting for provider verification</div>}
              <div className="portal-booking-actions">{waUrl && <a href={waUrl} target="_blank" rel="noreferrer">Message your provider</a>}<CancelBooking bookingId={booking.id} /></div>
            </article>;
          })}</div> : <div className="portal-empty"><CalendarDays size={20} /><strong>No upcoming appointments</strong><span>Choose an open time to book a consultation.</span></div>}
          <AvailableSlots date={today} timeZone={timezone} />
        </section>

        <section className="portal-section portal-records-section">
          <div className="portal-section-heading"><div><span>YOUR VISIT HISTORY</span><h2>Consultation records</h2></div><ShieldCheck size={19} /></div>
          {recordRows.length ? <div className="portal-records">{recordRows.map((record) => {
            const booking = bookings.find((item) => item.id === record.booking_id);
            const slot = booking && getBookingSlot(booking);
            return <article className="portal-record" key={record.id}><div className="portal-record-heading"><FileText size={17} /><div><strong>Visit on {slot ? dateLabel(slot.start_utc, timezone) : "Appointment"}</strong><span>Version {record.version} · {new Date(record.created_at).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: timezone })}</span></div>{record.follow_up_days && <span className="follow-up-chip">Review in {record.follow_up_days} days</span>}</div><p>{record.notes_text || "No written notes for this visit."}</p><div className="portal-file-list">{privateFiles.filter((file) => file.record_id === record.id).map((file) => <a key={file.id} href={file.signedUrl} target="_blank" rel="noreferrer" download>Download {file.mime === "application/pdf" ? "PDF" : "prescription image"} <span>Private link · 60 sec</span></a>)}</div></article>;
          })}</div> : <div className="portal-empty"><FileText size={20} /><strong>Your visit records will appear here</strong><span>Only records shared by your provider are shown.</span></div>}
        </section>
        <footer className="portal-footer"><ShieldCheck size={14} /> Your records are private and accessible only to you and your provider.</footer>
      </div>
    </main>
  );
}
