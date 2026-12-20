/**
 * The interview a recruiter books when they accept a candidate.
 *
 * Everything here arrives from a form and ends up in two places that punish
 * sloppiness: a database column and an e-mail the candidate cannot un-read.
 * A time that is wrong sends someone across Algiers on the wrong morning, so
 * the parsing is strict and says plainly what it refused.
 */

/** A link the candidate will be invited to click. Nothing else is a link. */
const SAFE_MEETING_URL = /^https?:\/\/[^\s<>"']+$/i;

const MIN_DURATION = 5;
const MAX_DURATION = 480;
const MAX_NOTES = 1_000;

/** Two years. Past this it is a typo in the year, not a plan. */
const MAX_AHEAD_MS = 1000 * 60 * 60 * 24 * 365 * 2;

/**
 * A minute of slack, not zero.
 *
 * The recruiter picked this time a few seconds ago in their own browser, and
 * a clock that disagrees with the server's by thirty seconds should not
 * refuse a booking that is plainly in the future.
 */
const PAST_GRACE_MS = 1000 * 60;

export interface InterviewSlot {
  scheduledAt: Date;
  durationMinutes: number | null;
  meetingUrl: string | null;
  notes: string | null;
}

export class InterviewSlotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InterviewSlotError";
  }
}

/**
 * Validate the interview sent with an acceptance.
 *
 * Throws InterviewSlotError, which the controller turns into a 400. The
 * messages are French because they are shown to the recruiter as they are.
 */
export const parseInterviewSlot = (value: unknown): InterviewSlot => {
  if (!value || typeof value !== "object") {
    throw new InterviewSlotError(
      "Veuillez choisir la date et l'heure de l'entretien."
    );
  }

  const input = value as Record<string, unknown>;

  if (typeof input.scheduledAt !== "string" || !input.scheduledAt.trim()) {
    throw new InterviewSlotError(
      "Veuillez choisir la date et l'heure de l'entretien."
    );
  }

  const scheduledAt = new Date(input.scheduledAt);

  // An unparseable date gives Invalid Date, whose getTime() is NaN. Checked
  // rather than trusted: `new Date("demain")` does not throw.
  if (Number.isNaN(scheduledAt.getTime())) {
    throw new InterviewSlotError("La date de l'entretien est invalide.");
  }

  const now = Date.now();

  if (scheduledAt.getTime() < now - PAST_GRACE_MS) {
    throw new InterviewSlotError(
      "La date de l'entretien doit être dans le futur."
    );
  }

  if (scheduledAt.getTime() > now + MAX_AHEAD_MS) {
    throw new InterviewSlotError(
      "La date de l'entretien est trop éloignée (deux ans au maximum)."
    );
  }

  let durationMinutes: number | null = null;

  if (input.durationMinutes !== undefined && input.durationMinutes !== null && input.durationMinutes !== "") {
    const raw = Number(input.durationMinutes);

    if (!Number.isFinite(raw) || !Number.isInteger(raw)) {
      throw new InterviewSlotError("La durée doit être un nombre de minutes.");
    }

    if (raw < MIN_DURATION || raw > MAX_DURATION) {
      throw new InterviewSlotError(
        `La durée doit être comprise entre ${MIN_DURATION} et ${MAX_DURATION} minutes.`
      );
    }

    durationMinutes = raw;
  }

  let meetingUrl: string | null = null;

  if (typeof input.meetingUrl === "string" && input.meetingUrl.trim()) {
    const trimmed = input.meetingUrl.trim();

    /* The candidate is invited to click this, so only http(s) gets through.
     * A javascript: or data: link in an e-mail is inert in most clients and
     * a live hazard in some, and neither is a meeting. */
    if (!SAFE_MEETING_URL.test(trimmed) || trimmed.length > 2_000) {
      throw new InterviewSlotError(
        "Le lien de l'entretien doit commencer par http:// ou https://."
      );
    }

    meetingUrl = trimmed;
  }

  let notes: string | null = null;

  if (typeof input.notes === "string" && input.notes.trim()) {
    notes = input.notes.trim().slice(0, MAX_NOTES);
  }

  return { scheduledAt, durationMinutes, meetingUrl, notes };
};

/**
 * The interview time, written the way a candidate in Algeria reads it.
 *
 * The timezone is named rather than inherited. This runs on Vercel, where the
 * process clock is UTC, so a 10:00 interview in Algiers would otherwise be
 * announced as 09:00 — an hour early, in writing, to someone who will plan
 * their morning around it.
 */
export const formatInterviewMoment = (date: Date): { date: string; time: string } => ({
  date: new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Algiers",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date),
  time: new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Algiers",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date),
});
