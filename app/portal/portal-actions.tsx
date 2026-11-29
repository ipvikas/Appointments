"use client";

import { CalendarPlus2, Clock3, LoaderCircle, X } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";

const slotsResponseSchema = z.object({
  slots: z.array(z.object({
    id: z.string().uuid(),
    start_utc: z.string(),
    end_utc: z.string(),
  })),
});

const errorResponseSchema = z.object({ error: z.string() });

function messageFromResponse(value: unknown, fallback: string) {
  const parsed = errorResponseSchema.safeParse(value);
  return parsed.success ? parsed.data.error : fallback;
}

export function AvailableSlots({ date, timeZone }: { date: string; timeZone: string }) {
  const [selectedDate, setSelectedDate] = useState(date);
  const [slots, setSlots] = useState<z.infer<typeof slotsResponseSchema>["slots"]>([]);
  const [loading, setLoading] = useState(false);
  const [bookingSlot, setBookingSlot] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    const controller = new AbortController();
    async function loadSlots() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(`/api/slots?date=${encodeURIComponent(selectedDate)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (!response.ok) {
          setSlots([]);
          setError(messageFromResponse(payload, "Could not load available times."));
          return;
        }
        const parsed = slotsResponseSchema.safeParse(payload);
        if (!parsed.success) {
          setSlots([]);
          setError("The availability response was invalid.");
          return;
        }
        setSlots(parsed.data.slots);
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === "AbortError") return;
        setSlots([]);
        setError("Could not load available times. Check your connection and try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadSlots();
    return () => controller.abort();
  }, [selectedDate]);

  async function bookSlot(slotId: string) {
    setBookingSlot(slotId);
    setError("");
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotId }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        setError(messageFromResponse(payload, "Could not book this time."));
        return;
      }
      router.refresh();
    } catch {
      setError("Could not book this time. Check your connection and try again.");
    } finally {
      setBookingSlot("");
    }
  }

  return (
    <div className="portal-slot-picker">
      <div className="portal-slot-heading"><CalendarPlus2 size={16} /><strong>Find another appointment</strong><input type="date" min={date} value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} aria-label="Choose appointment date" /></div>
      {loading ? <span className="portal-slot-loading"><LoaderCircle size={15} /> Checking availability…</span> : slots.length ? <div className="portal-slot-list">{slots.map((slot) => <button key={slot.id} disabled={bookingSlot !== ""} onClick={() => void bookSlot(slot.id)}>{bookingSlot === slot.id ? <LoaderCircle size={13} className="spin" /> : <Clock3 size={13} />}{new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(slot.start_utc))}<span>10 min</span></button>)}</div> : <p className="portal-slot-empty">{error || "No free appointments on this date. Try another day."}</p>}
      {error && slots.length > 0 && <p className="portal-action-error" role="alert">{error}</p>}
    </div>
  );
}

export function PaymentSubmission({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [utr, setUtr] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingId, utr }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        setError(messageFromResponse(payload, "Could not submit the payment reference."));
        return;
      }
      setSubmitted(true);
      router.refresh();
    } catch {
      setError("Could not submit the payment reference. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  if (submitted) return <span className="payment-submitted">UTR sent for verification</span>;
  return <form className="utr-form" onSubmit={submit}><label htmlFor={`utr-${bookingId}`}>UPI transaction reference</label><div><input id={`utr-${bookingId}`} value={utr} onChange={(event) => setUtr(event.target.value)} minLength={6} maxLength={64} required placeholder="Enter UTR / transaction ID" /><button type="submit" disabled={loading}>{loading ? "Sending…" : "Submit UTR"}</button></div>{error && <span className="portal-action-error" role="alert">{error}</span>}</form>;
}

export function CancelBooking({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function cancel() {
    if (!window.confirm("Cancel this appointment? The provider's cancellation cutoff applies.")) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}`, { method: "DELETE" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        setError(messageFromResponse(payload, "Could not cancel this appointment."));
        return;
      }
      router.refresh();
    } catch {
      setError("Could not cancel this appointment. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return <span className="portal-cancel-wrap"><button className="portal-cancel" onClick={() => void cancel()} disabled={loading}>{loading ? "Cancelling…" : <><X size={13} /> Cancel appointment</>}</button>{error && <span className="portal-action-error" role="alert">{error}</span>}</span>;
}
