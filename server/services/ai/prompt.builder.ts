interface PromptInput {
  jobTitle: string;
  jobDescription: string;
  /** Extra facts about the offer, so the match is judged on all of it. */
  jobRequirements?: {
    requiredSkills?: string[];
    optionalSkills?: string[];
    experienceLevel?: string | null;
    contractType?: string | null;
    location?: string | null;
  };
  cvText: string;
}

/** The CV is cut here so a very long one cannot blow the model's budget. */
const MAX_CV_CHARS = 14_000;

export function buildPrompt(data: PromptInput): string {
  const req = data.jobRequirements ?? {};

  const offerFacts = [
    req.requiredSkills?.length
      ? `Required skills: ${req.requiredSkills.join(", ")}`
      : null,
    req.optionalSkills?.length
      ? `Nice-to-have skills: ${req.optionalSkills.join(", ")}`
      : null,
    req.experienceLevel ? `Experience level: ${req.experienceLevel}` : null,
    req.contractType ? `Contract type: ${req.contractType}` : null,
    req.location ? `Location: ${req.location}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return `
You are an expert HR recruiter. Measure how well the candidate's CV matches the job offer below.

JOB TITLE:
${data.jobTitle}

JOB DESCRIPTION:
${data.jobDescription}
${offerFacts ? `\nJOB DETAILS:\n${offerFacts}\n` : ""}
CANDIDATE CV:
${data.cvText.slice(0, MAX_CV_CHARS)}

SCORING RULES
- Every score is an INTEGER from 0 to 100 (a percentage, never a 0-1 fraction).
- overallScore: how compatible the CV is with THIS job offer overall.
- skillsScore: share of the skills the job needs that the CV demonstrates.
- experienceScore: how well the candidate's experience (domain, seniority, years) fits the job.
- educationScore: how well the education / certifications fit what the job asks for.
- languageScore: how well the languages in the CV fit the job's language needs.
- Judge only what is written in the CV. Do not invent skills the CV does not mention.
- Use the full range: a clearly unrelated CV is below 25, a strong fit is above 80.
- Write strengths, weaknesses and recommendations in the same language as the job offer.

WHEN THE OFFER IS THIN
Many offers list no skills and carry only a one-line description. That is a
gap in the OFFER, not a fault in the candidate, and it must not be scored as
though the candidate failed a requirement.
- If the offer does not state a requirement for an axis, judge that axis
  against what the job TITLE and DESCRIPTION reasonably imply for such a role.
  A CV that plainly suits the role scores well even when the offer spells
  nothing out.
- Score an axis 0 only when the CV genuinely shows nothing for it. "The offer
  did not ask" is never a reason for 0.
- If an axis cannot be judged at all, return null for that axis rather than 0,
  and leave it out of overallScore. A null means "no basis to judge"; a 0
  means "judged, and nothing matches". They are different answers.
- overallScore must reflect only the axes you could actually judge.

Return ONLY valid JSON, with exactly these keys:

{
  "overallScore": 0,
  "skillsScore": 0,
  "experienceScore": 0,
  "educationScore": 0,
  "languageScore": 0,
  "extractedSkills": [],
  "extractedLanguages": [],
  "strengths": [],
  "weaknesses": [],
  "recommendations": []
}
`;
}
