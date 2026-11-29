import { describe, expect, it } from "vitest";
import { parseAnalysis } from "./analysis.parser";

/**
 * Reading the model's answer.
 *
 * This is where "every candidate is a 0% match" came from, twice over: once
 * when the parser read only `overallScore` from a prompt that asked for
 * `score`, and again when a missing sub-score was written to the database as
 * a confident 0. Both are cheap to test and neither is visible until a
 * recruiter is staring at a wall of zeros, so they are pinned here.
 */

const full = JSON.stringify({
  overallScore: 82,
  skillsScore: 90,
  experienceScore: 75,
  educationScore: 60,
  languageScore: 70,
  extractedSkills: ["React", "Node"],
  extractedLanguages: ["Français"],
  strengths: ["Solide en front-end"],
  weaknesses: ["Peu de DevOps"],
  recommendations: ["Entretien technique"],
});

describe("parseAnalysis", () => {
  it("reads a well-formed answer", () => {
    const result = parseAnalysis(full);

    expect(result.overallScore).toBe(82);
    expect(result.skillsScore).toBe(90);
    expect(result.extractedSkills).toEqual(["React", "Node"]);
    expect(result.strengths).toEqual(["Solide en front-end"]);
  });

  it("reads an answer wrapped in a code fence", () => {
    const fenced = "```json\n" + full + "\n```";
    expect(parseAnalysis(fenced).overallScore).toBe(82);
  });

  it("reads an answer with chatter around it", () => {
    const chatty = `Here is my assessment:\n${full}\nHope that helps.`;
    expect(parseAnalysis(chatty).overallScore).toBe(82);
  });

  /* The original bug. The prompt asked for `score`, the parser read
   * `overallScore`, and every candidate came back at 0%. */
  it("accepts the other names a model uses for the overall score", () => {
    for (const key of ["score", "match", "matchScore"]) {
      const body = JSON.stringify({ [key]: 64, skillsScore: 70 });
      expect(parseAnalysis(body).overallScore, key).toBe(64);
    }
  });

  it("accepts a percentage written as a string", () => {
    expect(parseAnalysis(JSON.stringify({ overallScore: "73%" })).overallScore).toBe(73);
  });

  it("clamps a score to 0-100", () => {
    expect(parseAnalysis(JSON.stringify({ overallScore: 180 })).overallScore).toBe(100);
    expect(parseAnalysis(JSON.stringify({ overallScore: -20 })).overallScore).toBe(0);
  });

  it("works out the overall from the parts when the model omits it", () => {
    // 90*.4 + 80*.3 + 60*.15 + 40*.15 = 36 + 24 + 9 + 6 = 75
    const body = JSON.stringify({
      skillsScore: 90,
      experienceScore: 80,
      educationScore: 60,
      languageScore: 40,
    });
    expect(parseAnalysis(body).overallScore).toBe(75);
  });

  it("weights only the parts it was given", () => {
    // Skills alone: the single present axis carries the whole weight.
    expect(parseAnalysis(JSON.stringify({ skillsScore: 64 })).overallScore).toBe(64);
  });

  /* The second bug. A sub-score the model did not give used to fall back to
   * the overall score, so the recruiter read a skills match the model never
   * claimed to have measured — and the service then saved it as a 0, which
   * says the candidate has none of the required skills. Null is neither. */
  it("keeps an absent sub-score absent rather than inventing one", () => {
    const body = JSON.stringify({ overallScore: 70 });
    const result = parseAnalysis(body);

    expect(result.overallScore).toBe(70);
    expect(result.skillsScore).toBeNull();
    expect(result.experienceScore).toBeNull();
    expect(result.educationScore).toBeNull();
    expect(result.languageScore).toBeNull();
  });

  it("keeps an explicit null sub-score null, and an explicit 0 a zero", () => {
    const body = JSON.stringify({
      overallScore: 50,
      skillsScore: null,
      experienceScore: 0,
    });
    const result = parseAnalysis(body);

    // Different answers: "no basis to judge" against "judged, nothing matched".
    expect(result.skillsScore).toBeNull();
    expect(result.experienceScore).toBe(0);
  });

  /* Refusing is the point: the caller marks the analysis FAILED and retries
   * it, where saving a 0 would have looked like a finished judgement. */
  it("refuses an answer with no usable score at all", () => {
    const body = JSON.stringify({ strengths: ["Bon profil"] });
    expect(() => parseAnalysis(body)).toThrow(/did not contain a score/i);
  });

  it("refuses an empty response", () => {
    expect(() => parseAnalysis("")).toThrow(/Empty AI response/i);
  });

  it("refuses text that holds no JSON", () => {
    expect(() => parseAnalysis("I cannot read this CV.")).toThrow(
      /Invalid AI response format/i
    );
  });

  it("treats a non-array list as an empty list rather than throwing", () => {
    const body = JSON.stringify({ overallScore: 50, strengths: "Bon profil" });
    expect(parseAnalysis(body).strengths).toEqual([]);
  });
});
