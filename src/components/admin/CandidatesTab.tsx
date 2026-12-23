import React, { useEffect, useState } from "react";
import {
  Briefcase,
  Building2,
  CalendarDays,
  ChevronDown,
  FileCheck2,
  FileText,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";
import adminService, {
  AdminCandidate,
  AdminCandidateApplication,
  AdminCandidateDetail,
} from "../../services/admin.service";

/**
 * Candidates, for the platform's own administrators.
 *
 * The Comptes screen answers "who has an account". This one answers what
 * support is actually asked: who is this person, how much have they applied
 * for, and where did it go. The last part had no screen at all — the count
 * existed on the account panel, but not one offer name behind it.
 *
 * Read-only. Suspending or editing an account stays on Comptes, which audits
 * it; a second door onto the same change is how two screens start disagreeing.
 */

const STATUS: Record<AdminCandidateApplication["status"], { label: string; style: string }> = {
  PENDING: { label: "En attente", style: "bg-gray-100 text-gray-500" },
  REVIEWING: { label: "En revue", style: "bg-blue-50 text-blue-600" },
  SHORTLISTED: { label: "Présélectionné", style: "bg-emerald-50 text-emerald-600" },
  INTERVIEW: { label: "Entretien", style: "bg-violet-50 text-violet-600" },
  ACCEPTED: { label: "Retenu", style: "bg-emerald-50 text-emerald-700" },
  HIRED: { label: "Recruté", style: "bg-emerald-100 text-emerald-700" },
  REJECTED: { label: "Refusé", style: "bg-red-50 text-red-500" },
};

/* Worded as the Comptes screen words them. An administrator reading
   "ACTIVE" here and "Actif" there has to work out they are the same thing. */
const ACCOUNT_STATUS: Record<string, string> = {
  PENDING: "Non confirmé",
  ACTIVE: "Actif",
  SUSPENDED: "Suspendu",
  DELETED: "Supprimé",
};

/** A status the server knows and this screen has not been taught yet. */
const statusOf = (key: AdminCandidateApplication["status"]) =>
  STATUS[key] ?? { label: key, style: "bg-gray-100 text-gray-500" };

const date = (iso?: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" })
    : "—";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", {
    timeZone: "Africa/Algiers",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** The name on the account, or the address when there is no name on it. */
const nameOf = (c: AdminCandidate) =>
  [c.user.firstName, c.user.lastName].filter(Boolean).join(" ") || c.user.email;

const CandidatesTab: React.FC = () => {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{
    candidates: AdminCandidate[];
    total: number;
    totalPages: number;
  } | null>(null);
  const [wilayas, setWilayas] = useState<Array<{ wilaya: string; count: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** What is typed, and what has been asked for. Searching on every keystroke
      would send a request per letter against a table that only grows. */
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [wilaya, setWilaya] = useState("");
  const [applied, setApplied] = useState<"" | "yes" | "no">("");

  const [openId, setOpenId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    adminService
      .getCandidates({
        ...(query ? { q: query } : {}),
        ...(wilaya ? { wilaya } : {}),
        ...(applied ? { applied } : {}),
        page,
      })
      .then(setResult)
      .catch((e) => setError(e?.response?.data?.message || "Échec du chargement des candidats"))
      .finally(() => setLoading(false));
  };

  useEffect(load, [query, wilaya, applied, page]);

  useEffect(() => {
    adminService
      .getCandidateWilayas()
      .then(setWilayas)
      .catch(() => setWilayas([]));
  }, []);

  /* Any change of filter starts again at the first page. Staying on page 4
     of a result that now has two is an empty screen that reads as a bug. */
  const refine = (apply: () => void) => {
    setPage(1);
    apply();
  };

  const candidates = result?.candidates ?? [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl font-display text-primary">Candidats</h1>
          <p className="text-sm text-primary/50">
            {result
              ? `${result.total} candidat${result.total > 1 ? "s" : ""}`
              : "Chargement…"}
          </p>
        </div>
      </div>

      {/* ------------------------------- filters ------------------------- */}
      <div className="flex flex-wrap gap-3 mb-5">
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            refine(() => setQuery(draft.trim()));
          }}
          className="relative flex-1 min-w-[16rem]"
        >
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-primary/30" />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Nom, e-mail, métier, ville…"
            aria-label="Rechercher un candidat"
            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-primary/20 text-sm outline-none focus:border-primary"
          />
        </form>

        <select
          value={wilaya}
          onChange={(e) => refine(() => setWilaya(e.target.value))}
          aria-label="Filtrer par wilaya"
          className="px-3 py-2.5 rounded-lg border border-primary/20 text-sm text-primary"
        >
          <option value="">Toutes les wilayas</option>
          {wilayas.map((w) => (
            <option key={w.wilaya} value={w.wilaya}>
              {w.wilaya} ({w.count})
            </option>
          ))}
        </select>

        <select
          value={applied}
          onChange={(e) => refine(() => setApplied(e.target.value as "" | "yes" | "no"))}
          aria-label="Filtrer sur les candidatures"
          className="px-3 py-2.5 rounded-lg border border-primary/20 text-sm text-primary"
        >
          <option value="">Avec ou sans candidature</option>
          <option value="yes">A postulé au moins une fois</option>
          <option value="no">N'a jamais postulé</option>
        </select>

        <button
          onClick={load}
          disabled={loading}
          className="p-2.5 rounded-lg border border-primary/20 text-primary/60 hover:text-primary disabled:opacity-50"
          aria-label="Actualiser"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      {error && (
        <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm p-3">
          {error}
        </div>
      )}

      {/* -------------------------------- table -------------------------- */}
      {loading ? (
        <div className="bg-white rounded-xl p-8 text-center text-primary/50">Chargement…</div>
      ) : candidates.length === 0 ? (
        <div className="bg-white rounded-xl p-8 text-center text-primary/50">
          Aucun candidat ne correspond.
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm table-scroll">
          <table className="w-full text-sm min-w-[1000px]">
            <thead className="bg-primary/5 text-left text-primary/60 uppercase text-xs">
              <tr>
                <th className="px-4 py-3">Candidat</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Métier</th>
                <th className="px-4 py-3">Lieu</th>
                <th className="px-4 py-3">CV</th>
                <th className="px-4 py-3">Candidatures</th>
                <th className="px-4 py-3">Où</th>
                <th className="px-4 py-3">Inscrit le</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => {
                const open = openId === c.id;
                return (
                  <React.Fragment key={c.id}>
                    <tr
                      className={`border-t border-primary/10 ${
                        c.user.status === "DELETED" ? "opacity-40" : ""
                      }`}
                    >
                      <td className="px-4 py-3 max-w-[14rem]">
                        <button
                          onClick={() => setOpenId(open ? null : c.id)}
                          aria-expanded={open}
                          className="text-left font-medium text-primary hover:underline hover:text-[#F68D58] break-words"
                        >
                          {nameOf(c)}
                        </button>
                        {c.headline && (
                          <p className="text-[11px] text-primary/40 break-words">{c.headline}</p>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-[13rem]">
                        <p className="truncate" title={c.user.email}>
                          {c.user.email}
                        </p>
                        <p className="text-[11px] text-primary/50">
                          {c.user.phone || c.phone || "—"}
                        </p>
                      </td>

                      <td className="px-4 py-3 max-w-[12rem] break-words">
                        {c.currentJobTitle || <span className="text-primary/40">—</span>}
                        {c.yearsExperience != null && (
                          <span className="block text-[11px] text-primary/40">
                            {c.yearsExperience} an(s) d'expérience
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {c.wilaya || c.city || <span className="text-primary/40">—</span>}
                      </td>

                      <td className="px-4 py-3">
                        <span className="flex items-center gap-2">
                          {c.hasUploadedCv ? (
                            <a
                              href={c.resumeUrl ?? undefined}
                              target="_blank"
                              rel="noreferrer"
                              title="Ouvrir le CV téléversé"
                              className="text-emerald-600 hover:text-emerald-700"
                            >
                              <FileCheck2 size={16} />
                            </a>
                          ) : (
                            <FileCheck2 size={16} className="text-primary/15" />
                          )}
                          <FileText
                            size={16}
                            className={c.hasBuiltCv ? "text-primary" : "text-primary/15"}
                            aria-label={c.hasBuiltCv ? "CV Maker rempli" : "Pas de CV Maker"}
                          />
                        </span>
                      </td>

                      <td className="px-4 py-3">
                        {c.applicationCount > 0 ? (
                          <button
                            onClick={() => setOpenId(open ? null : c.id)}
                            aria-expanded={open}
                            className="flex items-center gap-1 font-bold text-primary hover:underline"
                          >
                            {c.applicationCount}
                            <ChevronDown
                              size={14}
                              className={`transition-transform ${open ? "rotate-180" : ""}`}
                            />
                          </button>
                        ) : (
                          <span className="text-primary/40">0</span>
                        )}
                      </td>

                      {/* The short answer to "where". The full one is a click
                          away; this is what makes the list scannable. */}
                      <td className="px-4 py-3 max-w-[16rem]">
                        {c.companies.length === 0 ? (
                          <span className="text-primary/40">—</span>
                        ) : (
                          <span className="flex flex-wrap gap-1">
                            {c.companies.map((co) => (
                              <span
                                key={co.id}
                                className="inline-flex rounded-full bg-primary/5 px-2 py-0.5 text-[11px] font-semibold text-primary/70"
                              >
                                {co.name}
                              </span>
                            ))}
                            {c.companyCount > c.companies.length && (
                              <span className="inline-flex rounded-full bg-[#F68D58]/15 px-2 py-0.5 text-[11px] font-bold text-[#B4511F]">
                                +{c.companyCount - c.companies.length}
                              </span>
                            )}
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-primary/60">
                        {date(c.createdAt)}
                      </td>
                    </tr>

                    {open && (
                      <tr className="bg-primary/[0.03]">
                        <td colSpan={8} className="px-6 py-4">
                          <CandidateDetail id={c.id} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ------------------------------- paging -------------------------- */}
      {result && result.totalPages > 1 && (
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
            className="px-3 py-2 rounded-lg border border-primary/20 text-primary disabled:opacity-30"
          >
            ‹
          </button>
          <span className="text-sm font-bold text-primary/60">
            {page} / {result.totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(result.totalPages, p + 1))}
            disabled={page >= result.totalPages || loading}
            className="px-3 py-2 rounded-lg border border-primary/20 text-primary disabled:opacity-30"
          >
            ›
          </button>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               one candidate                                */
/* -------------------------------------------------------------------------- */

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0">
    <p className="text-[10px] font-black uppercase tracking-widest text-primary/40">{label}</p>
    <p className="text-sm text-primary/80 break-words">{children}</p>
  </div>
);

/**
 * The profile in full, then every application and where it went.
 *
 * Fetched when the row opens rather than carried in the list: the
 * applications are the bulk of it and most rows are never opened.
 */
const CandidateDetail: React.FC<{ id: string }> = ({ id }) => {
  const [candidate, setCandidate] = useState<AdminCandidateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCandidate(null);
    setError(null);
    adminService
      .getCandidate(id)
      .then((c) => !cancelled && setCandidate(c))
      .catch((e) => !cancelled && setError(e?.response?.data?.message || "Échec du chargement"));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (error) {
    return (
      <p className="rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm p-3">{error}</p>
    );
  }

  if (!candidate) {
    return (
      <p className="flex items-center gap-2 text-sm text-primary/50 py-4">
        <Loader2 size={16} className="animate-spin" /> Chargement…
      </p>
    );
  }

  const links = [
    { label: "LinkedIn", url: candidate.linkedinUrl },
    { label: "GitHub", url: candidate.githubUrl },
    { label: "Portfolio", url: candidate.portfolioUrl },
  ].filter((l) => l.url);

  return (
    <div className="space-y-5">
      {/* ------------------------------- profile ------------------------- */}
      <section className="rounded-xl bg-white border border-primary/10 p-4">
        <h3 className="text-sm font-display text-primary mb-3">Profil</h3>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="E-mail">{candidate.user.email}</Field>
          <Field label="Téléphone">{candidate.user.phone || candidate.phone || "—"}</Field>
          <Field label="Wilaya">{candidate.wilaya || "—"}</Field>
          <Field label="Ville">{candidate.city || "—"}</Field>
          <Field label="Métier">{candidate.currentJobTitle || "—"}</Field>
          <Field label="Titre">{candidate.headline || "—"}</Field>
          <Field label="Expérience">
            {candidate.yearsExperience != null ? `${candidate.yearsExperience} an(s)` : "—"}
          </Field>
          <Field label="Prétention">
            {candidate.desiredSalary != null
              ? `${candidate.desiredSalary.toLocaleString("fr-FR")} DZD`
              : "—"}
          </Field>
          <Field label="Disponible">
            {candidate.availableImmediately ? "Immédiatement" : "Non précisé"}
          </Field>
          <Field label="Compte">
            {ACCOUNT_STATUS[candidate.user.status] ?? candidate.user.status}
            {!candidate.user.emailVerified && (
              <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-amber-600">
                non confirmé
              </span>
            )}
          </Field>
          <Field label="Inscrit le">{date(candidate.user.createdAt)}</Field>
          <Field label="CV">
            {candidate.hasUploadedCv && candidate.resumeUrl ? (
              <a
                href={candidate.resumeUrl}
                target="_blank"
                rel="noreferrer"
                className="text-primary underline"
              >
                {candidate.resumeName || "ouvrir le CV"}
              </a>
            ) : candidate.hasBuiltCv ? (
              "CV Maker"
            ) : (
              "—"
            )}
          </Field>
        </div>

        {candidate.skills.length > 0 && (
          <div className="mt-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-primary/40 mb-1.5">
              Compétences
            </p>
            <div className="flex flex-wrap gap-1.5">
              {candidate.skills.map((s) => (
                <span
                  key={s}
                  className="inline-flex rounded-full bg-primary/5 px-2.5 py-1 text-[11px] font-semibold text-primary/70"
                >
                  {s}
                </span>
              ))}
            </div>
          </div>
        )}

        {links.length > 0 && (
          <p className="mt-4 flex flex-wrap gap-4">
            {links.map((l) => (
              <a
                key={l.label}
                href={l.url as string}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-primary underline break-all"
              >
                {l.label}
              </a>
            ))}
          </p>
        )}

        {candidate.bio && (
          <p className="mt-4 text-sm leading-relaxed text-primary/70 whitespace-pre-line">
            {candidate.bio}
          </p>
        )}
      </section>

      {/* ----------------------------- where ----------------------------- */}
      <section className="rounded-xl bg-white border border-primary/10 p-4">
        <h3 className="text-sm font-display text-primary mb-3">
          Candidatures ({candidate.applicationCount})
        </h3>

        {candidate.applications.length === 0 ? (
          <p className="text-sm text-primary/50">Ce candidat n'a encore postulé nulle part.</p>
        ) : (
          <ul className="space-y-2">
            {candidate.applications.map((a) => {
              const tone = statusOf(a.status);
              return (
                <li
                  key={a.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-primary/10 px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-semibold text-primary break-words">
                      <Briefcase size={14} className="shrink-0 text-primary/40" />
                      {a.job?.title ?? "Offre supprimée"}
                    </p>

                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-primary/55">
                      <span className="inline-flex items-center gap-1">
                        <Building2 size={12} />
                        {a.job?.company?.name ?? "Entreprise inconnue"}
                      </span>
                      {(a.job?.wilaya || a.job?.location) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin size={12} />
                          {a.job.wilaya || a.job.location}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays size={12} />
                        {date(a.appliedAt)}
                      </span>
                      {a.job && a.job.status !== "PUBLISHED" && (
                        <span className="text-primary/40">offre {a.job.status.toLowerCase()}</span>
                      )}
                    </p>

                    {a.interviews.length > 0 && (
                      <p className="mt-1 text-[12px] font-semibold text-violet-700">
                        Entretien le {dateTime(a.interviews[0].scheduledAt)}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {a.aiScore != null && (
                      <span
                        className="text-[11px] font-bold text-primary/50"
                        title="Score d'analyse IA"
                      >
                        IA {Math.round(a.aiScore)}%
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${tone.style}`}
                    >
                      {tone.label}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};

export default CandidatesTab;
