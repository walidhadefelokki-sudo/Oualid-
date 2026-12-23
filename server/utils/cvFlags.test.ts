import { describe, expect, it } from "vitest";
import { hasBuiltCv } from "./cvFlags";

/**
 * The rule three admin screens read to decide whether somebody has a CV.
 *
 * The interesting cases are all the shapes of "nothing": the builder writes
 * an object whether or not anything was typed into it, so "there is a
 * document" and "there is a CV" are different questions.
 */

describe("hasBuiltCv", () => {
  it("says no when there is no document at all", () => {
    expect(hasBuiltCv(null)).toBe(false);
    expect(hasBuiltCv(undefined)).toBe(false);
  });

  it("says no to a document the candidate opened and never filled", () => {
    expect(hasBuiltCv({})).toBe(false);
    expect(hasBuiltCv({ fullName: "", summary: null, experiences: [] })).toBe(false);
    expect(hasBuiltCv({ summary: undefined })).toBe(false);
  });

  it("says yes as soon as one field carries something", () => {
    expect(hasBuiltCv({ fullName: "Amel Bouzid" })).toBe(true);
    expect(hasBuiltCv({ fullName: "", experiences: [{ title: "Dev" }] })).toBe(true);
    expect(hasBuiltCv({ fullName: "", skills: ["React"] })).toBe(true);
  });

  it("counts a zero and a false as something typed", () => {
    // Neither is empty. A CV saying "0 years" is a CV.
    expect(hasBuiltCv({ yearsExperience: 0 })).toBe(true);
    expect(hasBuiltCv({ available: false })).toBe(true);
  });

  it("refuses anything that is not a document", () => {
    expect(hasBuiltCv("un CV")).toBe(false);
    expect(hasBuiltCv(42)).toBe(false);
    expect(hasBuiltCv(true)).toBe(false);
    // An array is an object to typeof, and was accepted before this guard.
    expect(hasBuiltCv([])).toBe(false);
    expect(hasBuiltCv(["React"])).toBe(false);
  });
});
