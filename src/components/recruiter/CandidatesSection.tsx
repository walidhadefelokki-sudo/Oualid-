import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Briefcase, Clock, CheckCircle2, ChevronRight, ChevronLeft,
  Camera, X, Search, ArrowUpDown, Mail, CalendarClock, Star, XCircle, ChevronDown, ClipboardList,
  MapPin, Languages as LanguagesIcon, GraduationCap, Wallet, Sparkles,
  TrendingUp, TrendingDown, ShieldCheck, Activity, Lock,
} from 'lucide-react';

const NAVY = '#173E7D';
const ORANGE = '#F68D58';

type Candidate = {
  id?: string | number;
  candidateId?: string;
  name: string;
  // Supplied by the dashboard’s mapping but never declared here, so any use
  // of them failed to typecheck.
  email?: string;
  phone?: string;
  role?: string;
  avatar?: string;
  status?: string;
  /** Undefined or null when the AI has not scored this application. */
  match?: number | null;
  exp?: string;
  location?: string;
  quizScore?: number;
  hasPresentation?: boolean;
  skills?: string[];
  aiSummary?: string;
  availability?: string;
  salaryExpectation?: string;
  languages?: string[];
  education?: string;
  lastActivity?: string;
  strengths?: string[];
  weaknesses?: string[];
  recommendation?: string;
  confidence?: number;
};

type JobGroup = {
  jobTitle: string;
  publishedAt?: string;
  candidates: Candidate[];
};

interface CandidatesSectionProps {
  candidatesByJob: JobGroup[];
  isRTL?: boolean;
  t: (key: string) => string;
  setSelectedCandidateCV: (c: Candidate) => void;
  selectedPresentationCandidate: Candidate | null;
  setSelectedPresentationCandidate: (c: Candidate | null) => void;
  OralPresentationViewer: React.ComponentType<{ candidateId: any }>;
  /**
   * Retain the candidate: sets ACCEPTED and sends the acceptance e-mail.
   *
   * This replaced "Embaucher". The two were never the same decision — the
   * mail promises to carry on with somebody, not to employ them — and a row
   * offering Présélectionner, Embaucher and Accepter would have been three
   * buttons for one thought. HIRED is still set, from the preselection
   * screens, where the end of the process belongs.
   */
  handleAccept?: (c: Candidate) => void;
  handleReject?: (c: Candidate) => void;
  handleEmail?: (c: Candidate) => void;
  handleShortlist?: (c: Candidate) => void;
  handleViewQuiz?: (c: Candidate) => void;
  canViewOralPresentation: boolean;
  canViewPreselection: boolean;
  onRequestUpgrade: () => void;
}

const STATUS_STYLES: Record<string, string> = {
  Nouveau: 'bg-emerald-50 text-emerald-600 border-emerald-100',
  'En cours': 'bg-blue-50 text-blue-600 border-blue-100',
  // Accepté reads green like Nouveau would, so it carries the navy of a
  // decision taken rather than of an application that just arrived.
  'Accepté': 'bg-[#173E7D] text-white border-[#173E7D]',
  Présélectionné: 'bg-amber-50 text-amber-600 border-amber-100',
  Refusé: 'bg-red-50 text-red-600 border-red-100',
};
const statusStyle = (s?: string) => STATUS_STYLES[s ?? ''] ?? 'bg-gray-50 text-gray-600 border-gray-100';

function InfoChip({ icon, label, value }: { icon: React.ReactNode; label: string; value?: string }) {
  return (
    <div className="bg-gray-50/80 p-3 rounded-2xl border border-gray-100 flex items-start gap-2 min-w-0">
      <div className="text-gray-400 mt-0.5 shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest">{label}</p>
        <p className="text-xs font-bold truncate" style={{ color: NAVY }}>{value || 'Non précisé'}</p>
      </div>
    </div>
  );
}

function JobCard({ group, onOpen, index }: { group: JobGroup; onOpen: () => void; index: number }) {
  const total = group.candidates.length;
  const newCount = group.candidates.filter((c) => c.status === 'Nouveau').length;
  /* Averaged over the scored candidates only. Counting an unscored one as 0
     dragged the group average towards zero and made the analysis look
     broken. */
  const scored = group.candidates.filter((c) => c.match !== null && c.match !== undefined);
  const avgMatch = scored.length
    ? Math.round(scored.reduce((s, c) => s + (c.match as number), 0) / scored.length)
    : null;
  const advanced = group.candidates.filter((c) => c.status && c.status !== 'Nouveau' && c.status !== 'Refusé').length;
  const progress = total ? Math.round((advanced / total) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.6, ease: 'easeOut' }}
      whileHover={{ y: -8 }}
      className="bg-white rounded-[2.5rem] border border-gray-100 shadow-sm hover:shadow-[0_24px_60px_rgba(23,62,125,0.1)] transition-shadow duration-500 p-8 flex flex-col gap-6"
    >
      <div className="flex items-center justify-between">
        <div className="w-12 h-12 rounded-2xl flex items-center justify-center shadow-inner" style={{ background: '#FFF1E9', color: ORANGE }}>
          <Briefcase size={22} />
        </div>
        {newCount > 0 && (
          <span className="flex items-center gap-1.5 bg-emerald-50 text-emerald-600 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border border-emerald-100">
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" /> {newCount} nouveaux
          </span>
        )}
      </div>

      <div>
        <h3 className="text-xl font-black tracking-tight leading-tight" style={{ color: NAVY }}>{group.jobTitle}</h3>
        <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-2 flex items-center gap-1.5">
          <Clock size={12} style={{ color: ORANGE }} /> Publiée le {group.publishedAt || '—'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="bg-gray-50/80 rounded-2xl p-4 border border-gray-100">
          <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest">Candidats</p>
          <p className="text-2xl font-black" style={{ color: NAVY }}>{total}</p>
        </div>
        <div className="bg-gray-50/80 rounded-2xl p-4 border border-gray-100">
          <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest">Match moyen IA</p>
          <p className="text-2xl font-black" style={{ color: NAVY }}>{avgMatch === null ? "—" : `${avgMatch}%`}</p>
        </div>
      </div>

      <div>
        <div className="flex justify-between text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1.5">
          <span>Pipeline</span><span>{progress}%</span>
        </div>
        <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
          <motion.div
            className="h-full rounded-full"
            style={{ background: `linear-gradient(90deg, ${NAVY}, ${ORANGE})` }}
            initial={{ width: 0 }}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 1, ease: 'easeOut' }}
          />
        </div>
      </div>

      <button
        onClick={onOpen}
        className="mt-2 w-full text-white py-4 rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] hover:scale-[1.02] active:scale-95 transition-all duration-500 shadow-xl shadow-blue-900/10 flex items-center justify-center gap-2"
        style={{ background: NAVY }}
      >
        Voir les candidats <ChevronRight size={14} />
      </button>
    </motion.div>
  );
}

function Avatar({ src, name }: { src?: string; name: string }) {
  // Many applicants have no photo, and a broken <img> shows its alt text
  // squeezed into the box. Initials instead, for both cases.
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';

  return (
    <div className="w-12 h-12 rounded-2xl overflow-hidden border-2 border-gray-50 shadow-sm shrink-0 flex items-center justify-center font-black text-sm text-white" style={{ background: NAVY }}>
      {src && !failed ? (
        <img src={src} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        initials
      )}
    </div>
  );
}

const iconBtn = 'w-9 h-9 rounded-xl flex items-center justify-center transition-all hover:scale-[1.05] active:scale-95 shrink-0';

function CandidateRow({
  candidate, isRTL, setSelectedCandidateCV, setSelectedPresentationCandidate,
  handleAccept, handleReject, handleEmail,
  handleShortlist, handleViewQuiz, index,
  canViewOralPresentation, canViewPreselection, onRequestUpgrade,
}: {
  candidate: Candidate; isRTL?: boolean; index: number;
  setSelectedCandidateCV: (c: Candidate) => void;
  setSelectedPresentationCandidate: (c: Candidate | null) => void;
  handleAccept?: (c: Candidate) => void;
  handleReject?: (c: Candidate) => void;
  handleEmail?: (c: Candidate) => void;
  handleShortlist?: (c: Candidate) => void;
  handleViewQuiz?: (c: Candidate) => void;
  canViewOralPresentation: boolean;
  canViewPreselection: boolean;
  onRequestUpgrade: () => void;
}) {
  const [open, setOpen] = useState(false);
  const skills = candidate.skills ?? [];
  const languages = candidate.languages ?? [];
  const strengths = candidate.strengths ?? [];
  const weaknesses = candidate.weaknesses ?? [];
  /* Undefined means the AI has not scored this application. It is not a 0%
     match, and showing one told the recruiter the candidate had been judged
     and found to fit nothing. */
  const match = candidate.match ?? null;
  const matchColor =
    match === null ? '#9CA3AF' : match >= 80 ? '#10B981' : match >= 55 ? ORANGE : '#EF4444';

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 10) * 0.03, duration: 0.3 }}
      className={`border-b border-gray-100 last:border-b-0 ${isRTL ? 'text-right' : ''}`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_5rem_auto] gap-3 lg:gap-4 items-center px-4 sm:px-6 py-4 hover:bg-gray-50/60 transition-colors">
        {/* Candidate */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={open ? 'Masquer les détails' : 'Afficher les détails'}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-gray-400 hover:bg-gray-100 shrink-0"
          >
            <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
          <Avatar src={candidate.avatar} name={candidate.name} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-black truncate" style={{ color: NAVY }}>{candidate.name}</span>
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest border ${statusStyle(candidate.status)}`}>
                {candidate.status || 'Statut inconnu'}
              </span>
            </div>
            {candidate.role && (
              <p className="text-gray-400 font-bold uppercase tracking-[0.12em] text-[10px] mt-0.5 truncate">{candidate.role}</p>
            )}
          </div>
        </div>

        {/* Location / experience: labelled inline on mobile, columns on desktop */}
        <div className="flex items-center gap-1.5 text-xs font-bold min-w-0" style={{ color: NAVY }}>
          <MapPin size={13} className="text-gray-400 shrink-0" />
          <span className="truncate">{candidate.location || 'Non précisé'}</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-bold min-w-0" style={{ color: NAVY }}>
          <Activity size={13} className="text-gray-400 shrink-0" />
          <span className="truncate">{candidate.exp || 'Non précisé'}</span>
        </div>

        {/* Match */}
        <div className="flex items-center gap-2">
          <span className="text-sm font-black" style={{ color: matchColor }}>
            {match === null ? 'Non analysé' : `${match}%`}
          </span>
          <span className="lg:hidden text-[10px] font-black uppercase tracking-widest text-gray-400">Match IA</span>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-1.5 lg:justify-end">
          <button
            onClick={() => setSelectedCandidateCV(candidate)}
            className="h-9 px-3 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:scale-[1.02] active:scale-95 transition-all shrink-0"
            style={{ background: NAVY }}
          >
            CV
          </button>

          {canViewOralPresentation ? (
            <button
              onClick={() => setSelectedPresentationCandidate(candidate)}
              title="Présentation orale"
              className={`${iconBtn} bg-gradient-to-br from-purple-500 to-pink-500 text-white`}
            >
              <Camera size={16} />
            </button>
          ) : (
            <button onClick={onRequestUpgrade} title="Présentation orale — Corporate requis" className={`${iconBtn} bg-gray-100 text-gray-400 relative`}>
              <Camera size={16} />
              <Lock size={10} className="absolute -top-1 -right-1 bg-white rounded-full p-0.5 text-gray-400 shadow-sm" />
            </button>
          )}

          {canViewPreselection ? (
            <button onClick={() => handleViewQuiz?.(candidate)} title="Résultats quiz" className={`${iconBtn} border`} style={{ color: NAVY, borderColor: '#E2E8F0' }}>
              <ClipboardList size={16} />
            </button>
          ) : (
            <button onClick={onRequestUpgrade} title="Résultats quiz — Corporate requis" className={`${iconBtn} bg-gray-100 text-gray-400 relative`}>
              <ClipboardList size={16} />
              <Lock size={10} className="absolute -top-1 -right-1 bg-white rounded-full p-0.5 text-gray-400 shadow-sm" />
            </button>
          )}

          {/* Direct messaging and interview scheduling were both removed from
              this screen. The WhatsApp button opened a chat outside the
              platform, leaving no record on the application of what was
              agreed; the calendar button only set the status to INTERVIEW,
              which is a stage in the pipeline and not a meeting anybody was
              invited to. The pipeline still moves through Présélectionner,
              Accepter and Refuser, and e-mail — which does leave a trail —
              stays. */}
          <button onClick={() => handleEmail?.(candidate)} title="Email" className={`${iconBtn} border`} style={{ color: NAVY, borderColor: '#E2E8F0' }}>
            <Mail size={16} />
          </button>
          <button onClick={() => handleShortlist?.(candidate)} title="Présélectionner" className={`${iconBtn} border border-amber-100 text-amber-500`}>
            <Star size={16} />
          </button>
          <button onClick={() => handleAccept?.(candidate)} title="Accepter la candidature" className={`${iconBtn} bg-emerald-500 text-white`}>
            <CheckCircle2 size={16} />
          </button>
          <button onClick={() => handleReject?.(candidate)} title="Refuser la candidature" className={`${iconBtn} bg-red-50 text-red-500 border border-red-100`}>
            <XCircle size={16} />
          </button>
        </div>
      </div>

      {open && (
        <div className="px-4 sm:px-6 pb-6 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <InfoChip icon={<CalendarClock size={13} />} label="Disponibilité" value={candidate.availability} />
            <InfoChip icon={<Wallet size={13} />} label="Prétention salariale" value={candidate.salaryExpectation} />
            <InfoChip icon={<GraduationCap size={13} />} label="Formation" value={candidate.education} />
            <InfoChip icon={<LanguagesIcon size={13} />} label="Langues" value={languages.length ? languages.join(', ') : undefined} />
          </div>

          {skills.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {skills.map((s, i) => (
                <span key={i} className="px-3 py-1.5 rounded-full text-[10px] font-bold border" style={{ color: NAVY, borderColor: '#E2E8F0', background: '#F8FAFC' }}>
                  {s}
                </span>
              ))}
            </div>
          )}

          <div className="rounded-2xl p-5 border" style={{ background: 'linear-gradient(135deg, #F5F8FF 0%, #FFF7F2 100%)', borderColor: '#EEF2FF' }}>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Sparkles size={16} style={{ color: ORANGE }} />
                <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: NAVY }}>Analyse IA</span>
              </div>
              {typeof candidate.confidence === 'number' && (
                <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-gray-400">
                  <ShieldCheck size={12} /> Confiance {candidate.confidence}%
                </span>
              )}
            </div>

            {candidate.aiSummary && <p className="text-xs text-gray-600 leading-relaxed mb-3">{candidate.aiSummary}</p>}

            {(strengths.length > 0 || weaknesses.length > 0) && (
              <div className="grid sm:grid-cols-2 gap-4 mb-3">
                {strengths.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-emerald-600 mb-2">
                      <TrendingUp size={12} /> Points forts
                    </p>
                    <ul className="space-y-1">
                      {strengths.map((s, i) => <li key={i} className="text-[11px] text-gray-600">• {s}</li>)}
                    </ul>
                  </div>
                )}
                {weaknesses.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-[9px] font-black uppercase tracking-widest text-red-500 mb-2">
                      <TrendingDown size={12} /> Points de vigilance
                    </p>
                    <ul className="space-y-1">
                      {weaknesses.map((s, i) => <li key={i} className="text-[11px] text-gray-600">• {s}</li>)}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {candidate.recommendation && (
              <p className="text-[11px] font-bold rounded-xl px-4 py-3 bg-white/70 mb-3" style={{ color: NAVY }}>
                Recommandation IA : {candidate.recommendation}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-6">
              {typeof candidate.quizScore === 'number' && (
                <div className="flex-1 min-w-[10rem]">
                  <div className="flex justify-between text-[9px] font-black uppercase tracking-widest text-gray-400 mb-1">
                    <span>Score Quiz</span><span>{candidate.quizScore}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${candidate.quizScore}%`, background: NAVY }} />
                  </div>
                </div>
              )}
              <div className="flex items-center gap-1.5 text-[10px] font-bold" style={{ color: candidate.hasPresentation ? NAVY : '#94A3B8' }}>
                <Camera size={14} /> {candidate.hasPresentation ? 'Présentation orale disponible' : 'Pas de présentation'}
              </div>
              {candidate.lastActivity && (
                <span className="text-[9px] text-gray-400 font-bold uppercase tracking-widest">
                  Dernière activité : {candidate.lastActivity}
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </motion.li>
  );
}

export default function CandidatesSection({
  candidatesByJob, isRTL, t, setSelectedCandidateCV, selectedPresentationCandidate,
  setSelectedPresentationCandidate, OralPresentationViewer,
  handleAccept, handleReject, handleEmail, handleShortlist, handleViewQuiz,
  canViewOralPresentation, canViewPreselection, onRequestUpgrade,
}: CandidatesSectionProps) {
  const [selectedJob, setSelectedJob] = useState<JobGroup | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'match' | 'name' | 'exp'>('match');

  const totalNewToday = useMemo(
    () => candidatesByJob.reduce((sum, g) => sum + g.candidates.filter((c) => c.status === 'Nouveau').length, 0),
    [candidatesByJob]
  );

  const filteredCandidates = useMemo(() => {
    if (!selectedJob) return [];
    let list = [...selectedJob.candidates];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((c) => c.name.toLowerCase().includes(q) || (c.role ?? '').toLowerCase().includes(q));
    }
    if (statusFilter !== 'all') list = list.filter((c) => c.status === statusFilter);
    list.sort((a, b) => {
      // Unscored last, rather than tied with the worst fits.
      if (sortBy === 'match') {
        const am = a.match ?? -1;
        const bm = b.match ?? -1;
        return bm - am;
      }
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      return (b.exp ?? '').localeCompare(a.exp ?? '');
    });
    return list;
  }, [selectedJob, search, statusFilter, sortBy]);

  return (
    <>
      <div className="space-y-10">
        <AnimatePresence mode="wait">
          {!selectedJob ? (
            <motion.div key="jobs" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-10">
              <div className={`flex flex-col md:flex-row md:items-end justify-between gap-6 ${isRTL ? 'text-right' : ''}`}>
                <div>
                  <h2 className="text-3xl sm:text-4xl lg:text-5xl font-display font-black tracking-tighter" style={{ color: NAVY }}>{t('candidates')}</h2>
                  <p className="text-gray-500 mt-2 text-lg font-medium">Gérez vos talents par offre d'emploi avec une analyse prédictive par IA.</p>
                </div>
                <div className="bg-white px-6 py-3 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-3">
                  <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                  <span className="text-xs font-black uppercase tracking-widest" style={{ color: NAVY }}>{totalNewToday} nouveaux aujourd'hui</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                {candidatesByJob.map((group, i) => (
                  <JobCard key={group.jobTitle + i} group={group} index={i} onOpen={() => setSelectedJob(group)} />
                ))}
              </div>
            </motion.div>
          ) : (
            <motion.div key="candidates" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-8">
              <div className="bg-white rounded-[2.5rem] border border-gray-100 shadow-sm p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-center gap-4 justify-between">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => setSelectedJob(null)}
                      className="w-11 h-11 rounded-2xl border border-gray-100 flex items-center justify-center hover:bg-gray-50 transition-colors"
                    >
                      <ChevronLeft size={18} className={isRTL ? 'rotate-180' : ''} style={{ color: NAVY }} />
                    </button>
                    <div>
                      <h3 className="text-2xl font-black tracking-tight" style={{ color: NAVY }}>{selectedJob.jobTitle}</h3>
                      <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-1">
                        {selectedJob.candidates.length} candidat{selectedJob.candidates.length > 1 ? 's' : ''}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 relative">
                    <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-300" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Rechercher un candidat..."
                      className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-100 bg-gray-50/60 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="px-4 py-3 rounded-2xl border border-gray-100 bg-gray-50/60 text-xs font-bold uppercase tracking-wide focus:outline-none"
                    style={{ color: NAVY }}
                  >
                    <option value="all">Tous les statuts</option>
                    <option value="Nouveau">Nouveau</option>
                    <option value="En cours">En cours</option>
                    <option value="Présélectionné">Présélectionné</option>
                    <option value="Accepté">Accepté</option>
                    <option value="Refusé">Refusé</option>
                  </select>
                  <button
                    onClick={() => setSortBy(sortBy === 'match' ? 'name' : sortBy === 'name' ? 'exp' : 'match')}
                    className="flex items-center gap-2 px-4 py-3 rounded-2xl border border-gray-100 bg-gray-50/60 text-xs font-bold uppercase tracking-wide whitespace-nowrap"
                    style={{ color: NAVY }}
                  >
                    <ArrowUpDown size={14} />
                    {sortBy === 'match' ? 'Match IA' : sortBy === 'name' ? 'Nom' : 'Expérience'}
                  </button>
                </div>
              </div>

              <div className="bg-white rounded-[2rem] border border-gray-100 shadow-sm overflow-hidden">
                <div className="hidden lg:grid grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_minmax(0,1fr)_5rem_auto] gap-4 px-6 py-3 bg-gray-50/80 border-b border-gray-100 text-[9px] font-black uppercase tracking-widest text-gray-400">
                  <span className={isRTL ? 'pr-10' : 'pl-10'}>Candidat</span>
                  <span>Localisation</span>
                  <span>Expérience</span>
                  <span>Match IA</span>
                  <span className="text-end">Actions</span>
                </div>
                <ul>
                  {filteredCandidates.map((candidate, i) => (
                    <CandidateRow
                      key={candidate.id ?? candidate.name + i}
                      candidate={candidate}
                      index={i}
                      isRTL={isRTL}
                      setSelectedCandidateCV={setSelectedCandidateCV}
                      setSelectedPresentationCandidate={setSelectedPresentationCandidate}
                      handleAccept={handleAccept}
                      handleReject={handleReject}
                      handleEmail={handleEmail}
                      handleShortlist={handleShortlist}
                      handleViewQuiz={handleViewQuiz}
                      canViewOralPresentation={canViewOralPresentation}
                      canViewPreselection={canViewPreselection}
                      onRequestUpgrade={onRequestUpgrade}
                    />
                  ))}
                </ul>
                {filteredCandidates.length === 0 && (
                  <div className="text-center py-16 text-gray-400 font-medium">
                    Aucun candidat ne correspond à ces critères.
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {selectedPresentationCandidate && (
          <motion.div
            className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-8"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-[2rem] w-full max-w-4xl p-8 relative"
            >
              <button onClick={() => setSelectedPresentationCandidate(null)} className="absolute right-6 top-6">
                <X size={24} />
              </button>
              <h2 className="text-3xl font-black mb-8" style={{ color: NAVY }}>Oral Presentation</h2>
              <OralPresentationViewer candidateId={selectedPresentationCandidate.candidateId ?? selectedPresentationCandidate.id} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
