import { describe, expect, it } from "vitest";
import { generateTenMinuteSlots, recommendSlots } from "./appointments";

describe("generateTenMinuteSlots", () => {
  it("creates fixed, non-overlapping ten-minute starts and omits partial slots", () => {
    expect(generateTenMinuteSlots("09:00", "09:35")).toEqual(["09:00", "09:10", "09:20"]);
  });

  it("rejects malformed or backwards availability windows", () => {
    expect(() => generateTenMinuteSlots("9am", "10:00")).toThrow(RangeError);
    expect(() => generateTenMinuteSlots("10:00", "09:00")).toThrow(RangeError);
  });
});

describe("recommendSlots", () => {
  const slots = [
    { date: "2026-12-09", time: "09:30" },
    { date: "2026-12-06", time: "17:00" },
    { date: "2026-12-06", time: "10:00" },
    { date: "2026-12-04", time: "10:00" },
  ];

  it("prefers slots on or after the follow-up date and boosts familiar times", () => {
    const result = recommendSlots(slots, {
      followUpDate: "2026-12-06",
      preferredWeekday: 0,
      preferredTimeOfDay: "morning",
    });

    expect(result.map(({ date, time }) => `${date} ${time}`)).toEqual([
      "2026-12-06 10:00",
      "2026-12-06 17:00",
      "2026-12-09 09:30",
    ]);
    expect(result[0].reason).toContain("follow-up");
  });

  it("recommends the earliest slots when there is no follow-up date", () => {
    expect(recommendSlots(slots, {}).map(({ date }) => date)).toEqual([
      "2026-12-04",
      "2026-12-06",
      "2026-12-06",
    ]);
  });

  it("ignores impossible calendar dates and rejects malformed slot times", () => {
    expect(recommendSlots([{ date: "2026-02-31", time: "09:00" }], {})).toEqual([]);
    expect(() => recommendSlots([{ date: "2026-12-01", time: "9am" }], {})).toThrow(RangeError);
  });
});
