import { describe, it, expect } from "vitest";

import {
  parseInterviewSlot,
  formatInterviewMoment,
  InterviewSlotError,
} from "./interviewSlot";

const inAnHour = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();

describe("parseInterviewSlot", () => {
  it("accepts a date and time on its own", () => {
    const at = inAnHour();
    const slot = parseInterviewSlot({ scheduledAt: at });

    expect(slot.scheduledAt.toISOString()).toBe(at);
    expect(slot.durationMinutes).toBeNull();
    expect(slot.meetingUrl).toBeNull();
    expect(slot.notes).toBeNull();
  });

  it("keeps the optional details when they are given", () => {
    const slot = parseInterviewSlot({
      scheduledAt: inAnHour(),
      durationMinutes: 45,
      meetingUrl: "https://meet.example.com/abc",
      notes: "  2e étage, demander l'accueil  ",
    });

    expect(slot.durationMinutes).toBe(45);
    expect(slot.meetingUrl).toBe("https://meet.example.com/abc");
    expect(slot.notes).toBe("2e étage, demander l'accueil");
  });

  it("refuses a missing or empty time", () => {
    expect(() => parseInterviewSlot(undefined)).toThrow(InterviewSlotError);
    expect(() => parseInterviewSlot(null)).toThrow(InterviewSlotError);
    expect(() => parseInterviewSlot({})).toThrow(InterviewSlotError);
    expect(() => parseInterviewSlot({ scheduledAt: "   " })).toThrow(
      InterviewSlotError
    );
  });

  it("refuses something that is not a date", () => {
    // new Date("demain") does not throw; it returns Invalid Date.
    expect(() => parseInterviewSlot({ scheduledAt: "demain" })).toThrow(
      /invalide/i
    );
  });

  it("refuses a time in the past", () => {
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    expect(() => parseInterviewSlot({ scheduledAt: yesterday })).toThrow(
      /futur/i
    );
  });

  it("allows a few seconds of clock drift", () => {
    const justNow = new Date(Date.now() - 2_000).toISOString();
    expect(() => parseInterviewSlot({ scheduledAt: justNow })).not.toThrow();
  });

  it("refuses a year that is obviously a typo", () => {
    const farOff = new Date(Date.now() + 1000 * 60 * 60 * 24 * 365 * 5);
    expect(() =>
      parseInterviewSlot({ scheduledAt: farOff.toISOString() })
    ).toThrow(/éloignée/i);
  });

  it("refuses a duration outside what an interview can be", () => {
    expect(() =>
      parseInterviewSlot({ scheduledAt: inAnHour(), durationMinutes: 1 })
    ).toThrow(/durée/i);
    expect(() =>
      parseInterviewSlot({ scheduledAt: inAnHour(), durationMinutes: 600 })
    ).toThrow(/durée/i);
    expect(() =>
      parseInterviewSlot({ scheduledAt: inAnHour(), durationMinutes: "bientôt" })
    ).toThrow(/nombre/i);
  });

  it("treats an absent duration as absent, not as zero", () => {
    expect(
      parseInterviewSlot({ scheduledAt: inAnHour(), durationMinutes: "" })
        .durationMinutes
    ).toBeNull();
    expect(
      parseInterviewSlot({ scheduledAt: inAnHour(), durationMinutes: null })
        .durationMinutes
    ).toBeNull();
  });

  // The link is put in front of a candidate as something to click.
  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html;base64,PHA+",
    "vbscript:msgbox",
    "//evil.example/meet",
    "meet.example.com/abc",
    "ftp://files.example.com",
  ])("refuses %s as a meeting link", (href) => {
    expect(() =>
      parseInterviewSlot({ scheduledAt: inAnHour(), meetingUrl: href })
    ).toThrow(/http/i);
  });

  it.each([
    "http://meet.example.com/abc",
    "https://meet.example.com/abc?x=1",
  ])("accepts %s", (href) => {
    expect(
      parseInterviewSlot({ scheduledAt: inAnHour(), meetingUrl: href }).meetingUrl
    ).toBe(href);
  });

  it("caps the note rather than storing a novel", () => {
    const slot = parseInterviewSlot({
      scheduledAt: inAnHour(),
      notes: "a".repeat(5_000),
    });
    expect(slot.notes).toHaveLength(1_000);
  });
});

describe("formatInterviewMoment", () => {
  /* The server runs in UTC on Vercel. A 10:00 interview in Algiers must not
   * be announced as 09:00 to the person who has to be there. */
  it("writes the time in Algiers, not in the server's timezone", () => {
    // 09:00 UTC is 10:00 in Algiers (UTC+1, no daylight saving).
    const moment = formatInterviewMoment(new Date("2027-01-05T09:00:00.000Z"));

    expect(moment.time).toBe("10:00");
    expect(moment.date).toContain("janvier");
    expect(moment.date).toContain("2027");
    expect(moment.date).toContain("mardi");
  });

  it("does not drift across the summer, when Algeria does not change clocks", () => {
    // Algeria stays on UTC+1 all year; a July date must also read +1.
    const moment = formatInterviewMoment(new Date("2027-07-05T09:00:00.000Z"));
    expect(moment.time).toBe("10:00");
  });

  /* The round trip that matters, end to end: a recruiter in Algiers types
   * 10:30, the browser sends the instant, the column holds 09:30Z, and the
   * sentence in the candidate's e-mail has to say 10:30 again. */
  it("gives back the hour the recruiter typed", () => {
    const stored = new Date("2026-12-23T09:30:00.000Z");
    const moment = formatInterviewMoment(stored);

    expect(moment.time).toBe("10:30");
    expect(moment.date).toBe("mercredi 23 décembre 2026");
    expect(
      `Acme vous convie à un entretien le ${moment.date} à ${moment.time}.`
    ).toBe("Acme vous convie à un entretien le mercredi 23 décembre 2026 à 10:30.");
  });
});
