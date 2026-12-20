import React, { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import {
  Search,
  Filter,
  Users,
  Star,
  Trophy,
  FileText,
  RefreshCw,
  ChevronDown,
  Sparkles,
} from "lucide-react";

import CorporateCandidateList from "../CorporateCandidateList";
import GoldenBadge from "../../GoldenBadge";

/* -------------------------------------------------------------------------- */
/*                                    TYPES                                   */
/* -------------------------------------------------------------------------- */

export interface CandidateCV {
  id: string;
  fullName: string;
  email: string;
  phone: string;

  position: string;
  experience: number;
  location: string;

  aiScore: number;
  quizScore?: number;
  oralPresentationScore?: number;

  isPreselected: boolean;

  /**
   * The offers this candidate applied to, and their sectors.
   *
   * Plural because one person can apply to several of the recruiter's offers:
   * the directory shows them once, but filtering on any of their offers has
   * to find them. Optional so a caller that has not been updated still works.
   */
  jobIds?: string[];
  jobTitles?: string[];
  sectors?: string[];

  cvUrl?: string;
  createdAt: string;
}

interface CVDirectoryProps {
  candidates: CandidateCV[];

  loading?: boolean;

  recruiterPlan: "free" | "paid" | "corporate";

  /**
   * The search term, held by the parent because the server does the matching.
   *
   * It used to be local state filtered with `String.includes`, which could
   * not see accents — "belkacem" never found "Belkacém" — and never looked at
   * a candidate's skills. Lifting it means the term reaches Postgres, where it
   * is matched against the name, headline, job title, city, wilaya, skills and
   * the offers the person answered.
   *
   * Omit both and the box falls back to local state, so the component still
   * works on its own.
   */
  searchValue?: string;
  onSearchChange?: (value: string) => void;

  /**
   * Every applicant the recruiter has, whatever the search says.
   *
   * The headline figures are about their pipeline, so counting the filtered
   * set there would make "candidats" drop every time somebody typed.
   */
  totalAll?: number;

  onOpenCV?: (candidate: CandidateCV) => void;

  onRefresh?: () => void;
}

/* -------------------------------------------------------------------------- */
/*                               FILTER OPTIONS                               */
/* -------------------------------------------------------------------------- */

const EXPERIENCE_FILTERS = [
  "Tous",
  "0-2",
  "3-5",
  "5-10",
  "10+",
];

const SORT_OPTIONS = [
  {
    id: "ai",
    label: "Score IA",
  },
  {
    id: "experience",
    label: "Expérience",
  },
  {
    id: "recent",
    label: "Plus récent",
  },
];

/* -------------------------------------------------------------------------- */
/*                              MAIN COMPONENT                                */
/* -------------------------------------------------------------------------- */

const CVDirectory: React.FC<CVDirectoryProps> = ({
  candidates,
  recruiterPlan,
  loading = false,
  searchValue,
  onSearchChange,
  totalAll,
  onOpenCV,
  onRefresh,
}) => {
  /* ---------------------------------------------------------------------- */
  /*                                 STATE                                  */
  /* ---------------------------------------------------------------------- */

  const [localSearch, setLocalSearch] = useState("");

  /* Controlled by the parent when it supplies a handler, local otherwise. The
     server-side search needs the term outside this component, and a
     standalone render should still have a working box. */
  const serverDriven = onSearchChange !== undefined;
  const search = serverDriven ? searchValue ?? "" : localSearch;
  const setSearch = serverDriven ? onSearchChange : setLocalSearch;

  const [locationFilter, setLocationFilter] =
    useState("Tous");

  const [experienceFilter, setExperienceFilter] =
    useState("Tous");

  const [jobFilter, setJobFilter] =
    useState("Tous");

  const [sectorFilter, setSectorFilter] =
    useState("Tous");

  const [sortBy, setSortBy] =
    useState("ai");

  const [currentPage, setCurrentPage] =
    useState(1);

  const PAGE_SIZE = 10;

  /* ---------------------------------------------------------------------- */
  /*                              FILTER DATA                               */
  /* ---------------------------------------------------------------------- */

  const availableLocations = useMemo(() => {
    const values = Array.from(
      new Set(candidates.map((c) => c.location))
    );

    return ["Tous", ...values];
  }, [candidates]);

  /* Built from the candidates on screen rather than from the recruiter's whole
   * offer list: an offer nobody applied to would only ever filter to an empty
   * table. Sorted, because these arrive in application order. */
  const availableJobs = useMemo(() => {
    const values = new Set<string>();
    for (const c of candidates) for (const t of c.jobTitles ?? []) values.add(t);
    return ["Tous", ...[...values].sort((a, b) => a.localeCompare(b, "fr"))];
  }, [candidates]);

  const availableSectors = useMemo(() => {
    const values = new Set<string>();
    for (const c of candidates) for (const s of c.sectors ?? []) values.add(s);
    return ["Tous", ...[...values].sort((a, b) => a.localeCompare(b, "fr"))];
  }, [candidates]);

  /* ---------------------------------------------------------------------- */
  /*                             FILTER LOGIC                               */
  /* ---------------------------------------------------------------------- */

  const filteredCandidates = useMemo(() => {
    let data = [...candidates];

    /* Search
     *
     * Only when nothing upstream is doing it. With the server driving, these
     * rows have already been matched on name, headline, job title, city,
     * wilaya, skills and the offers answered — reapplying the old substring
     * rule here would drop everything found by a skill or an offer title. */
    if (!serverDriven && search.trim()) {
      const value = search.toLowerCase();

      data = data.filter(
        (candidate) =>
          candidate.fullName.toLowerCase().includes(value) ||
          candidate.position.toLowerCase().includes(value) ||
          candidate.location.toLowerCase().includes(value)
      );
    }

    /* Location */

    if (locationFilter !== "Tous") {
      data = data.filter(
        (candidate) =>
          candidate.location === locationFilter
      );
    }

    /* Job offer */

    if (jobFilter !== "Tous") {
      data = data.filter((candidate) =>
        (candidate.jobTitles ?? []).includes(jobFilter)
      );
    }

    /* Sector */

    if (sectorFilter !== "Tous") {
      data = data.filter((candidate) =>
        (candidate.sectors ?? []).includes(sectorFilter)
      );
    }

    /* Experience */

    if (experienceFilter !== "Tous") {
      data = data.filter((candidate) => {
        const exp = candidate.experience;

        switch (experienceFilter) {
          case "0-2":
            return exp <= 2;

          case "3-5":
            return exp >= 3 && exp <= 5;

          case "5-10":
            return exp > 5 && exp <= 10;

          case "10+":
            return exp > 10;

          default:
            return true;
        }
      });
    }

    /* Sort */

    switch (sortBy) {
      case "experience":
        data.sort(
          (a, b) =>
            b.experience - a.experience
        );
        break;

      case "recent":
        data.sort(
          (a, b) =>
            new Date(b.createdAt).getTime() -
            new Date(a.createdAt).getTime()
        );
        break;

      default:
        data.sort((a, b) => {
          if (
            a.isPreselected &&
            !b.isPreselected
          )
            return -1;

          if (
            !a.isPreselected &&
            b.isPreselected
          )
            return 1;

          return b.aiScore - a.aiScore;
        });
    }

    return data;
  }, [
    candidates,
    search,
    locationFilter,
    experienceFilter,
    jobFilter,
    sectorFilter,
    sortBy,
  ]);

  /* ---------------------------------------------------------------------- */
  /*                              PAGINATION                                */
  /* ---------------------------------------------------------------------- */

  const totalPages = Math.ceil(
    filteredCandidates.length / PAGE_SIZE
  );

  /* Narrowing the filters while deep in the list used to leave the reader on
   * a page that no longer exists, showing an empty table over a count that
   * said there were results. The page is clamped rather than reset so paging
   * through an unchanged list still works. */
  useEffect(() => {
    const lastPage = Math.max(1, Math.ceil(filteredCandidates.length / PAGE_SIZE));
    if (currentPage > lastPage) setCurrentPage(lastPage);
  }, [filteredCandidates.length, currentPage]);

  const paginatedCandidates =
    filteredCandidates.slice(
      (currentPage - 1) * PAGE_SIZE,
      currentPage * PAGE_SIZE
    );

  /* ---------------------------------------------------------------------- */
  /*                              STATISTICS                                */
  /* ---------------------------------------------------------------------- */

  const stats = useMemo(() => {
    return {
      // The pipeline, not the current query — see totalAll.
      total: totalAll ?? candidates.length,

      preselected:
        candidates.filter(
          (c) => c.isPreselected
        ).length,

      averageAI:
        candidates.length === 0
          ? 0
          : Math.round(
              candidates.reduce(
                (sum, c) =>
                  sum + c.aiScore,
                0
              ) / candidates.length
            ),

      excellent:
        candidates.filter(
          (c) => c.aiScore >= 90
        ).length,
    };
  }, [candidates]);

  /* ---------------------------------------------------------------------- */
  /*                                 UI                                     */
  /* ---------------------------------------------------------------------- */

  return (
    <div className="space-y-8">

      {/* --------------------------------------------------------------- */}
      {/* HEADER                                                          */}
      {/* --------------------------------------------------------------- */}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">

        <div>

          <div className="flex items-center gap-3">

            <Sparkles className="text-amber-500" />

            <h1 className="text-3xl font-black text-slate-900">

              Répertoire de CV

            </h1>

            {recruiterPlan === "corporate" && (
              <GoldenBadge visible />
            )}

          </div>

          <p className="text-slate-500 mt-2">

Parcourez, filtrez et classez chaque CV reçu.

          </p>

        </div>

        <button
          onClick={onRefresh}
          className="flex items-center gap-2 rounded-xl border px-5 py-3 hover:bg-slate-50 transition"
        >
          <RefreshCw size={18} />

          Actualiser
        </button>

      </div>

      {/* --------------------------------------------------------------- */}
      {/* STATS                                                           */}
      {/* --------------------------------------------------------------- */}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">

        <StatCard
          title="Candidats"
          value={stats.total}
          icon={<Users size={20} />}
        />

        <StatCard
          title="Présélectionnés"
          value={stats.preselected}
          icon={<Star size={20} />}
        />

        <StatCard
          title="Moyenne IA"
          value={`${stats.averageAI}%`}
          icon={<Sparkles size={20} />}
        />

        <StatCard
          title="Excellents"
          value={stats.excellent}
          icon={<Trophy size={20} />}
        />

      </div>

      {/* --------------------------------------------------------------- */}
      {/* SEARCH + FILTERS                                                */}
      {/* --------------------------------------------------------------- */}

      <div className="rounded-3xl bg-white border p-6">

        {/* Six controls, so three to a row rather than the four that left the
            last two stranded on a row of their own. */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">

          {/* Search */}

          <div className="relative">

            <Search
              size={18}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={search}
              onChange={(e) =>
                setSearch(e.target.value)
              }
              placeholder="Rechercher un candidat..."
              className="w-full rounded-xl border pl-11 pr-4 py-3 outline-none focus:ring-2 focus:ring-blue-500"
            />

          </div>

          {/* Location */}

          <select
            value={locationFilter}
            onChange={(e) =>
              setLocationFilter(e.target.value)
            }
            className="rounded-xl border px-4 py-3"
          >
            {availableLocations.map((location) => (
              <option
                key={location}
                value={location}
              >
                {location}
              </option>
            ))}
          </select>

          {/* Experience */}

          <select
            value={experienceFilter}
            onChange={(e) =>
              setExperienceFilter(
                e.target.value
              )
            }
            className="rounded-xl border px-4 py-3"
          >
            {EXPERIENCE_FILTERS.map((exp) => (
              <option
                key={exp}
                value={exp}
              >
                {exp}
              </option>
            ))}
          </select>

          {/* Job offer — the default option names the filter, because these
              dropdowns carry no labels and three bare "Tous" would not say
              which is which. */}

          <select
            value={jobFilter}
            onChange={(e) => setJobFilter(e.target.value)}
            className="rounded-xl border px-4 py-3"
          >
            {availableJobs.map((job) => (
              <option key={job} value={job}>
                {job === "Tous" ? "Toutes les offres" : job}
              </option>
            ))}
          </select>

          {/* Sector */}

          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="rounded-xl border px-4 py-3"
          >
            {availableSectors.map((sector) => (
              <option key={sector} value={sector}>
                {sector === "Tous" ? "Tous les secteurs" : sector}
              </option>
            ))}
          </select>

          {/* Sort */}

          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value)
            }
            className="rounded-xl border px-4 py-3"
          >
            {SORT_OPTIONS.map((option) => (
              <option
                key={option.id}
                value={option.id}
              >
                {option.label}
              </option>
            ))}
          </select>

        </div>
      </div>

            {/* --------------------------------------------------------------- */}
      {/* LOADING                                                         */}
      {/* --------------------------------------------------------------- */}

      {loading ? (
        <div className="rounded-3xl bg-white border p-20 flex items-center justify-center">
          <div className="flex flex-col items-center gap-5">

            <RefreshCw
              size={42}
              className="animate-spin text-blue-600"
            />

            <p className="text-slate-500 font-semibold">
              Chargement des candidats...
            </p>

          </div>
        </div>
      ) : filteredCandidates.length === 0 ? (

        /* ------------------------------------------------------------- */
        /* EMPTY STATE                                                   */
        /* ------------------------------------------------------------- */

        <div className="rounded-3xl bg-white border p-20 text-center">

          <FileText
            size={60}
            className="mx-auto text-slate-300"
          />

          <h2 className="text-2xl font-black mt-6">

            Aucun candidat trouvé

          </h2>

          <p className="text-slate-500 mt-2">

Essayez de modifier vos filtres de recherche.

          </p>

        </div>

      ) : (

        <>
          {/* ----------------------------------------------------------- */}
          {/* DESKTOP TABLE                                              */}
          {/* ----------------------------------------------------------- */}

          {/* overflow-x-auto, not overflow-hidden. The table is `w-full` but its
              columns have a natural minimum width that long names and long
              e-mail addresses push past the container, and the rounded corners
              were clipping the right-hand columns — Statut and Actions — with
              no way to scroll to them. See QuizResults for the same fix. */}

          <div className="hidden xl:block overflow-x-auto rounded-3xl border bg-white">

            <table className="w-full">

              <thead className="bg-slate-50">

                <tr className="text-left">

                  <th className="px-4 py-5 text-xs font-black uppercase tracking-widest">
                    Candidat
                  </th>

                  <th className="px-4 py-5 text-xs font-black uppercase tracking-widest">
                    Poste
                  </th>

                  <th className="px-4 py-5 text-xs font-black uppercase tracking-widest">
                    Expérience
                  </th>

                  <th className="px-4 py-5 text-xs font-black uppercase tracking-widest">
                    Localisation
                  </th>

                  <th className="px-4 py-5 text-xs font-black uppercase tracking-widest">
                    IA
                  </th>

                  <th className="px-4 py-5 text-xs font-black uppercase tracking-widest">
                    Statut
                  </th>

                  <th className="px-4 py-5 text-xs font-black uppercase tracking-widest text-right">
                    Actions
                  </th>

                </tr>

              </thead>

              <tbody>

                {paginatedCandidates.map((candidate) => (

                  <motion.tr

                    key={candidate.id}

                    initial={{
                      opacity: 0,
                      y: 20,
                    }}

                    animate={{
                      opacity: 1,
                      y: 0,
                    }}

                    className="border-t hover:bg-slate-50 transition"

                  >

                    {/* Candidate */}

                    <td className="px-4 py-5">

                      <div className="flex items-center gap-4">

                        <div className="h-12 w-12 rounded-full bg-blue-100 flex items-center justify-center font-black text-blue-700">

                          {candidate.fullName
                            .split(" ")
                            .map((n) => n[0])
                            .join("")
                            .slice(0, 2)}

                        </div>

                        <div>

                          <p className="font-bold text-slate-900">

                            {candidate.fullName}

                          </p>

                          {/* An address like nadinekindacool669@gmail.com has no
                              spaces to wrap at, so one of them sets the width
                              of the whole column and squeezes the rest of the
                              table. Truncated here, in full in the tooltip. */}
                          <p
                            className="max-w-[12rem] truncate text-sm text-slate-500"
                            title={candidate.email}
                          >

                            {candidate.email}

                          </p>

                        </div>

                      </div>

                    </td>

                    {/* Position */}

                    <td className="px-4 py-5">

                      <span className="font-semibold">

                        {candidate.position}

                      </span>

                    </td>

                    {/* Experience */}

                    <td className="px-4 py-5">

                      {candidate.experience} ans

                    </td>

                    {/* Location */}

                    <td className="px-4 py-5">

                      {candidate.location}

                    </td>

                    {/* AI */}

                    <td className="px-4 py-5">

                      <div className="flex items-center gap-3">

                        <div className="w-24 h-2 rounded-full bg-slate-200 overflow-hidden">

                          <div
                            className="h-full rounded-full bg-blue-600"
                            style={{
                              width: `${candidate.aiScore}%`,
                            }}
                          />

                        </div>

                        <span className="font-bold">

                          {candidate.aiScore}%

                        </span>

                      </div>

                    </td>

                    {/* Status */}

                    <td className="px-4 py-5">

                      {candidate.isPreselected ? (

                        <span className="inline-flex items-center gap-2 rounded-full bg-green-100 px-4 py-2 text-xs font-black text-green-700">

                          <Star size={12} />

                          Présélectionné

                        </span>

                      ) : (

                        <span className="inline-flex items-center rounded-full bg-slate-100 px-4 py-2 text-xs font-black text-slate-600">

                          En attente

                        </span>

                      )}

                    </td>

                    {/* Actions */}

                    <td className="px-4 py-5">

                      <div className="flex justify-end">

                        <button
                          onClick={() =>
                            onOpenCV?.(candidate)
                          }
                          className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700 transition"
                        >
                          Voir le CV
                        </button>

                      </div>

                    </td>

                  </motion.tr>

                ))}

              </tbody>

            </table>

          </div>

          {/* ----------------------------------------------------------- */}
          {/* MOBILE CARDS                                               */}
          {/* ----------------------------------------------------------- */}

          <div className="grid gap-5 xl:hidden">

            {paginatedCandidates.map((candidate) => (

              <motion.div

                key={candidate.id}

                initial={{
                  opacity: 0,
                  y: 20,
                }}

                animate={{
                  opacity: 1,
                  y: 0,
                }}

                className="rounded-3xl border bg-white p-6"

              >

                <div className="flex justify-between items-start">

                  <div>

                    <h3 className="text-lg font-black">

                      {candidate.fullName}

                    </h3>

                    <p className="text-slate-500">

                      {candidate.position}

                    </p>

                  </div>

                  {candidate.isPreselected && (
                    <GoldenBadge visible />
                  )}

                </div>

                <div className="grid grid-cols-2 gap-5 mt-6">

                  <InfoItem
                    label="Expérience"
                    value={`${candidate.experience} ans`}
                  />

                  <InfoItem
                    label="Localisation"
                    value={candidate.location}
                  />

                  <InfoItem
                    label="Score IA"
                    value={`${candidate.aiScore}%`}
                  />

                  <InfoItem
                    label="Email"
                    value={candidate.email}
                  />

                </div>

                <button
                  onClick={() =>
                    onOpenCV?.(candidate)
                  }
                  className="mt-6 w-full rounded-xl bg-slate-900 py-3 font-bold text-white hover:bg-blue-700 transition"
                >
                  Voir le CV
                </button>

              </motion.div>

            ))}

          </div>

          {/* ----------------------------------------------------------- */}
          {/* CORPORATE CANDIDATE LIST                                   */}
          {/* ----------------------------------------------------------- */}

          {recruiterPlan === "corporate" && (
            <CorporateCandidateList
              candidates={paginatedCandidates}
            />
          )}

          {/* ----------------------------------------------------------- */}
          {/* PAGINATION                                                  */}
          {/* ----------------------------------------------------------- */}

          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-2xl border bg-white p-5">

              <p className="text-sm text-slate-500">
                Affichage{" "}
                <span className="font-bold">
                  {(currentPage - 1) * PAGE_SIZE + 1}
                </span>
                {" - "}
                <span className="font-bold">
                  {Math.min(
                    currentPage * PAGE_SIZE,
                    filteredCandidates.length
                  )}
                </span>
                {" sur "}
                <span className="font-bold">
                  {filteredCandidates.length}
                </span>
                {" candidats"}
              </p>

              <div className="flex items-center gap-2">

                <button
                  disabled={currentPage === 1}
                  onClick={() =>
                    setCurrentPage((page) =>
                      Math.max(page - 1, 1)
                    )
                  }
                  className={`rounded-xl px-4 py-2 font-semibold transition ${
                    currentPage === 1
                      ? "cursor-not-allowed bg-slate-100 text-slate-400"
                      : "bg-slate-900 text-white hover:bg-blue-700"
                  }`}
                >
                  Précédent
                </button>

                {Array.from(
                  { length: totalPages },
                  (_, index) => index + 1
                ).map((page) => (
                  <button
                    key={page}
                    onClick={() =>
                      setCurrentPage(page)
                    }
                    className={`h-10 w-10 rounded-xl font-bold transition ${
                      currentPage === page
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 hover:bg-slate-200"
                    }`}
                  >
                    {page}
                  </button>
                ))}

                <button
                  disabled={
                    currentPage === totalPages
                  }
                  onClick={() =>
                    setCurrentPage((page) =>
                      Math.min(
                        page + 1,
                        totalPages
                      )
                    )
                  }
                  className={`rounded-xl px-4 py-2 font-semibold transition ${
                    currentPage === totalPages
                      ? "cursor-not-allowed bg-slate-100 text-slate-400"
                      : "bg-slate-900 text-white hover:bg-blue-700"
                  }`}
                >
                  Suivant
                </button>

              </div>

            </div>
          )}

        </>
      )}

    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                             HELPER COMPONENTS                              */
/* -------------------------------------------------------------------------- */

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
}

const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  icon,
}) => (
  <motion.div
    whileHover={{
      y: -5,
      scale: 1.02,
    }}
    className="rounded-3xl border bg-white p-6 shadow-sm"
  >
    <div className="flex items-center justify-between">

      <div>

        <p className="text-sm font-semibold text-slate-500">
          {title}
        </p>

        <h2 className="mt-2 text-3xl font-black text-slate-900">
          {value}
        </h2>

      </div>

      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-700">
        {icon}
      </div>

    </div>
  </motion.div>
);

interface InfoItemProps {
  label: string;
  value: React.ReactNode;
}

const InfoItem: React.FC<InfoItemProps> = ({
  label,
  value,
}) => (
  <div>
    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
      {label}
    </p>

    <p className="mt-1 font-semibold text-slate-900 break-words">
      {value}
    </p>
  </div>
);

export default CVDirectory;