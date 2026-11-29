export type AvailableSlot = {
  date: string;
  time: string;
};

export type SlotPreference = {
  followUpDate?: string;
  followUpDays?: number;
  preferredWeekday?: number;
  preferredTimeOfDay?: "morning" | "afternoon" | "evening";
};

export type SlotRecommendation = AvailableSlot & {
  reason: string;
  score: number;
};

function toMinutes(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) throw new RangeError(`Invalid 24-hour time: ${value}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

function isIsoDate(value: string) {
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(timestamp)
    && new Date(timestamp).toISOString().slice(0, 10) === value;
}

export function generateTenMinuteSlots(start: string, end: string): string[] {
  const startMinutes = toMinutes(start);
  const endMinutes = toMinutes(end);
  if (endMinutes <= startMinutes) throw new RangeError("Availability end must be after its start.");

  const slots: string[] = [];
  for (let minute = startMinutes; minute + 10 <= endMinutes; minute += 10) {
    slots.push(`${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`);
  }
  return slots;
}

function timeOfDay(time: string): SlotPreference["preferredTimeOfDay"] {
  const hour = Number(time.slice(0, 2));
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

export function recommendSlots(
  slots: AvailableSlot[],
  preference: SlotPreference,
  limit = 3,
): SlotRecommendation[] {
  if (!Number.isInteger(limit) || limit < 0) throw new RangeError("Recommendation limit must be a non-negative integer.");
  const available = slots
    .filter((slot) => isIsoDate(slot.date))
    .map((slot) => {
      toMinutes(slot.time);
      return slot;
    })
    .sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`));

  if (!preference.followUpDate) {
    return available.slice(0, limit).map((slot) => ({ ...slot, reason: "Earliest available appointment", score: 0 }));
  }
  const followUpDate = preference.followUpDate;
  if (!isIsoDate(followUpDate)) throw new RangeError(`Invalid follow-up date: ${followUpDate}`);

  return available
    .map((slot) => {
      const afterFollowUp = slot.date >= followUpDate;
      const weekdayMatch = preference.preferredWeekday !== undefined
        && new Date(`${slot.date}T12:00:00Z`).getUTCDay() === preference.preferredWeekday;
      const timeMatch = preference.preferredTimeOfDay !== undefined
        && timeOfDay(slot.time) === preference.preferredTimeOfDay;
      const score = (afterFollowUp ? 1000 : 0) + (weekdayMatch ? 20 : 0) + (timeMatch ? 10 : 0);
      const followUpLabel = preference.followUpDays
        ? `${preference.followUpDays}-day`
        : "scheduled";
      const reason = afterFollowUp
        ? `Matches your ${followUpLabel} follow-up`
        : weekdayMatch || timeMatch
          ? "Matches your usual appointment time"
          : "Available before your follow-up";
      return { ...slot, score, reason };
    })
    .sort((a, b) => Number(b.date >= followUpDate) - Number(a.date >= followUpDate)
      || b.score - a.score
      || `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`))
    .slice(0, limit);
}
