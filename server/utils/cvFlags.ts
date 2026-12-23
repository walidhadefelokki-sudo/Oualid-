/**
 * Whether a candidate's in-app CV holds anything.
 *
 * `CandidateProfile.cvBuilderData` is the whole CV Maker document, and no
 * admin screen ships it — each one reduces it to "has a CV, or does not".
 * That reduction is not obvious: opening the builder and saving without
 * typing leaves `{}` behind, and an empty object must not read as a CV.
 *
 * It lived in three places — the accounts list, the account panel and the
 * candidates list — written out by hand each time. Three copies of a rule
 * is three chances for two screens to disagree about whether somebody has
 * a CV, which is exactly the kind of difference nobody reports and nobody
 * can explain afterwards.
 */
export const hasBuiltCv = (cvBuilderData: unknown): boolean =>
  !!cvBuilderData &&
  typeof cvBuilderData === "object" &&
  !Array.isArray(cvBuilderData) &&
  Object.values(cvBuilderData as Record<string, unknown>).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== null && value !== undefined && value !== ""
  );
