import React, { useState, useEffect, useMemo } from 'react';
import CVBuilder from "./cv/CVBuilder";
import CVDocument, { CVDocumentData } from "./cv/CVDocument";
import CVDirectory from "./recruiter/CVDirectory";
import cvDirectoryService from "../services/cvDirectory.service";
import SubscriptionBanner from "./recruiter/SubscriptionBanner";
import SubscriptionStatus from "./recruiter/SubscriptionStatus";
import InvoiceList from "./recruiter/InvoiceList";
import paymentService from "../services/payment.service";
import CandidateDirectory from "./recruiter/CandidateDirectory";
import RecruiterPlanCard, {
  RECRUITER_PLANS,
  HOME_PLAN_PRICING,
} from "../constants/recruiterPlans";
import QuizResults from "./recruiter/QuizResults";
import QuizAnswersModal from "./recruiter/QuizAnswersModal";
import InterviewsCalendar from "./recruiter/InterviewsCalendar";
import type { QuizCandidate } from "./recruiter/QuizResults/QuizResults";
import quizService from "../services/quiz.service";
import OralPresentationResults from "./recruiter/OralPresentationResults";
import PreselectedCandidates from "./recruiter/PreselectedCandidates";
import PreselectionByOffer from "./recruiter/PreselectionByOffer";
import preselectionByOfferService from "../services/preselectionByOffer.service";
import type {
  PreselectionByOfferResult,
  PreselectionCandidateRow,
} from "../services/preselectionByOffer.service";
import AIFilterResults, { AICandidate } from "./recruiter/AIFilterResults";
import aiAnalysisService from "../services/aiAnalysis.service";
import jobService from "../services/job.service";
import applicationService, { ApplicationStatus } from "../services/application.service";
import OralPresentationCard from "./candidate/OralPresentationCard";
import OralPresentationViewer from "./recruiter/OralPresentationViewer";
import AIQuiz from "./candidate/AIQuiz";
import CandidatesSection from './recruiter/CandidatesSection.tsx';
import RichTextEditor from './recruiter/RichTextEditor';
import RichTextView from './RichTextView';
import {
  emptyRichDoc,
  isRichDoc,
  plainTextToRichDoc,
  richDocToPlainText,
} from '../types/richText';
import { AlertCircle, 
  BarChart3, 
  Briefcase, 
  ClipboardList, 
  Bookmark, 
  FileText, 
  User, 
  Bell, 
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  MapPin,
  TrendingUp,
  ChevronRight,
  ChevronLeft,
  Filter,
  PlusCircle,
  Users as UsersIcon,
  Building2,
  LayoutDashboard,
  Cpu,
  Gem,
  CheckCircle2,
  XCircle,
  Check,
  Clock,
  Camera,
  ChevronDown,
  ChevronUp,
  Zap,
  AlertTriangle,
  Mail,
  Phone,
  MessageCircle,
  MessageSquare,
  CheckSquare,
  Ban,
  MoreHorizontal,
  Save,
  Download,
  Lock,
  Shield,
  Smartphone,
  Globe,
  Trash2,
  Eye,
  Key,
  CreditCard,
  History,
  HelpCircle,
  Plus,
  Info,
  Copy,
  BookOpen,
  Code2,
  Activity,
  Sparkles,
  Send,
  UserPlus,
  Play,
  Pause,
  Award,
  Star,
  Volume2,
  Brain,
  Crown,
  Pencil,
  Upload,
  CalendarDays,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Logo from './Logo';
import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";
import { useRef } from "react";
import { getNotifications, markNotificationRead, markAllNotificationsRead } from '../services/notifications';
import candidateProfileService from '../services/candidateProfile.service';
import CompleteProfilePrompt, { type ProfileGapFields } from './CompleteProfilePrompt';
import {
  WILAYAS, COMPANY_SECTORS, COMPANY_SIZES,
  ANNONCE_PACKS, packUnitPrice, packSavingPercent, type AnnoncePack,
} from '../constants';
import companyService, {
  Company,
  PostingQuota,
  sendCorporateEnquiry,
  sendSupportRequest,
} from '../services/company.service';
import { translations, Language } from '../translations';
import { db, auth, handleFirestoreError, OperationType } from '../firebase';
import { 
  collection, 
  addDoc, 
  updateDoc, 
  doc, 
  query, 
  where, 
  onSnapshot, 
  serverTimestamp,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc
} from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import JobOfferCard from "./JobOfferCard";
import { shareJobLink } from "../utils/shareJob";
import categoryService, { JobCategory } from "../services/category.service";

// Language proficiency, shared by the CV preview and the PDF export so the
// bar in the on-screen CV and the bar in the downloaded file always agree.
// Keyed by both the French and Arabic labels offered in the CV editor's
// level dropdown.
const LANGUAGE_LEVELS: { labels: string[]; percent: number }[] = [
  { labels: ['Natif', 'أصلي'], percent: 100 },
  { labels: ['Courant', 'بطلاقة'], percent: 85 },
  { labels: ['Intermédiaire', 'متوسط'], percent: 60 },
  { labels: ['Débutant', 'مبتدئ'], percent: 30 },
];

// Falls back to the Intermédiaire weighting for anything unrecognised (the
// language name is free text, but the level always comes from the dropdown).
export const languageLevelPercent = (level: string): number =>
  LANGUAGE_LEVELS.find((l) => l.labels.includes(level))?.percent ?? 60;

interface SidebarItemProps {
  icon: React.ElementType;
  label: string;
  active?: boolean;
  onClick: () => void;
  /**
   * Shown, but out of reach — a Corporate page on an account without the
   * plan. Visible on purpose: the entry says what the plan would add, which
   * hiding it cannot.
   */
  locked?: boolean;
  /** Tooltip on a locked entry, explaining why it cannot be opened. */
  lockedHint?: string;
}

type RecruiterTier =
  | 'free'
  | 'paid'
  | 'corporate';

// TODO: verify this matches the real shape used elsewhere in the app.
// Not present in the original snippet provided — added as a placeholder
/**
 * What each recruiter tier may open.
 *
 * This was a placeholder — `{ free: {}, paid: {}, corporate: {} }` — so every
 * lookup returned undefined and the oral presentation, quiz results and AI
 * sourcing were locked for everyone, Corporate accounts included. Upgrading a
 * company changed nothing on screen, because there was nothing to change.
 *
 * The three flags mirror the server, which is the real authority:
 * oralPresentation and preselection are gated by requireRecruiterTier
 * ("CORPORATE") in oralPresentation.routes.ts, so a Premium account unlocking
 * them here would only reach a 403. Keeping the two in step is what makes the
 * padlock honest rather than decorative.
 */
interface TierAccess {
  /** Screen applicants with AI. Premium and above. */
  aiFilter: boolean;
  /** The CV directory of people who applied. Corporate only. */
  repertoireCv: boolean;
  /** Watch a candidate's recorded presentation. Corporate only. */
  oralPresentation: boolean;
  /** Quiz results and shortlisting tools. Corporate only. */
  preselection: boolean;
  /** Search candidates who have not applied. Corporate only. */
  sourcingIA: boolean;
}

const TIER_ACCESS: Record<RecruiterTier, TierAccess> = {
  free: {
    aiFilter: false, repertoireCv: false,
    oralPresentation: false, preselection: false, sourcingIA: false,
  },
  paid: {
    // Premium buys AI screening and nothing else beyond posting.
    aiFilter: true, repertoireCv: false,
    oralPresentation: false, preselection: false, sourcingIA: false,
  },
  corporate: {
    aiFilter: true, repertoireCv: true,
    oralPresentation: true, preselection: true, sourcingIA: true,
  },
};

/**
 * "N إعلان" in correct Arabic.
 *
 * Arabic counts in five bands, not two, so a single noun form is wrong almost
 * everywhere: the pack cards read "10 إعلان" and "5 إعلان" where the plural
 * إعلانات is required, and "2 إعلان" where Arabic uses a dual — إعلانين, which
 * carries the two itself, so the numeral is dropped.
 *
 *    0        لا إعلانات
 *    1        إعلان واحد        (the numeral is in the word)
 *    2        إعلانين           (dual, likewise)
 *    3-10     N إعلانات         (plural)
 *    11-99    N إعلاناً          (singular accusative — tamyīz)
 *    100, 1000 and multiples    N إعلان   (singular genitive)
 *
 * The bands past ten matter here because paid postings are granted in any
 * amount up to 1000, not only in the four pack sizes.
 */
const arabicAnnonces = (count: number): string => {
  if (count === 0) return 'لا إعلانات';
  if (count === 1) return 'إعلان واحد';
  if (count === 2) return 'إعلانين';

  const lastTwo = count % 100;
  if (lastTwo === 0) return `${count} إعلان`;
  if (lastTwo >= 3 && lastTwo <= 10) return `${count} إعلانات`;
  return `${count} إعلاناً`;
};

const SidebarItem = ({
  icon: Icon,
  label,
  active,
  onClick,
  locked,
  lockedHint,
}: SidebarItemProps) => (
  <button
    onClick={locked ? undefined : onClick}
    /* `disabled`, not just faded: a greyed entry that still responds to a
       click is a worse answer than one that does not move. The title says
       why, since the look alone only says "unavailable". */
    disabled={locked}
    title={locked ? lockedHint : undefined}
    aria-disabled={locked || undefined}
    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-300 group ${
      locked
        ? 'text-gray-400 opacity-50 cursor-not-allowed'
        : active
          ? 'bg-[#173E7D] text-white shadow-lg shadow-blue-900/20'
          : 'text-gray-500 hover:bg-white hover:text-[#173E7D] hover:shadow-md'
    }`}
  >
    <Icon
      size={20}
      className={locked ? 'text-gray-300' : active ? 'text-white' : 'text-gray-400 group-hover:text-[#173E7D]'}
    />
    <span className="font-bold text-sm tracking-tight whitespace-nowrap overflow-hidden text-ellipsis">{label}</span>
    {locked && <Lock size={13} className="ms-auto shrink-0 text-gray-300" aria-hidden="true" />}
  </button>
);

const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  <div className="px-6 mt-8 mb-4">
    <span className="text-[11px] font-black text-gray-400 uppercase tracking-[0.2em]">{children}</span>
  </div>
);

interface Job {
  id: string;
  title: string;
  company: string;
  location: string;
  type: string;
  remote: string;
  salary: string;
  salaryMin: number;
  /** The plain-text rendition. Always present. */
  description: string;
  /** The formatted one, when the offer has it. Json, so: anything. */
  descriptionRich?: unknown;
  requirements: string[];
  benefits: string[];
  logo: string;
  sector: string;
  /** Backend enum (JUNIOR, MID, …), decoded for display by EXPERIENCE_LABEL. */
  experienceLevel?: string | null;
  /** From the backend. Absent on a draft that was never published. */
  publishedAt?: string | null;
}

/**
 * One labelled fact in the job dialog's side panel.
 *
 * Renders nothing when the offer does not state the fact. A column of "Non
 * précisé" rows tells the reader only that the form was left blank, and
 * pushes the facts that do exist off the first screen.
 */
const JobFact: React.FC<{ label: string; value?: string | null }> = ({
  label,
  value,
}) =>
  value ? (
    <div className="space-y-1">
      <p className="text-[10px] font-black text-blue-400 uppercase tracking-widest">
        {label}
      </p>
      <p className="text-sm font-bold text-[#173E7D] break-words">{value}</p>
    </div>
  ) : null;

interface JobCardProps {
  job: Job;
  isSaved: boolean;
  onToggleSave: (id: string) => void;
}

/** CompanyMemberRole, in French. */
const COMPANY_ROLE_LABEL: Record<string, string> = {
  OWNER: 'Propriétaire',
  ADMIN: 'Admin',
  HR_MANAGER: 'Responsable RH',
  RECRUITER: 'Recruteur',
};

interface Notification {
  id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  created_at: string;
}
function TierLockedScreen({
  title,
  description,
  requiredTier,
  icon: Icon,
  onUpgrade,
}: {
  title: string;
  description: string;
  requiredTier: 'Premium' | 'Corporate';
  icon: React.ComponentType<{ size?: number }>;
  onUpgrade: () => void;
}) {
  const isCorporate = requiredTier === 'Corporate';
  return (
    <div className="flex flex-col items-center justify-center text-center py-24 px-8 bg-white rounded-[3rem] border border-gray-100 shadow-sm">
      <div
        className={`w-20 h-20 rounded-3xl flex items-center justify-center mb-8 ${
          isCorporate
            ? 'bg-gradient-to-br from-[#D4AF37]/10 to-[#173E7D]/10 text-[#D4AF37]'
            : 'bg-blue-50 text-[#173E7D]'
        }`}
      >
        <Icon size={32} />
      </div>
      <span
        className={`mb-4 inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${
          isCorporate
            ? 'bg-gradient-to-r from-[#D4AF37] to-[#F0D989] text-[#0B1E3D]'
            : 'bg-[#173E7D] text-white'
        }`}
      >
        {isCorporate ? <Crown size={12} /> : <Sparkles size={12} />}
        Plan {requiredTier} requis
      </span>
      <h3 className="text-2xl font-black text-[#173E7D] tracking-tight mb-3">{title}</h3>
      <p className="text-gray-400 font-medium max-w-md mb-8">{description}</p>
      <button
        onClick={onUpgrade}
        className={`px-10 py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition-all ${
          isCorporate
            ? 'bg-gradient-to-r from-[#D4AF37] to-[#F0D989] text-[#0B1E3D] hover:brightness-105 shadow-lg shadow-black/10'
            : 'bg-[#173E7D] text-white hover:bg-[#F68D58] shadow-lg shadow-blue-900/20'
        }`}
      >
        Passer à {requiredTier}
      </button>
    </div>
  );
}
export default function Dashboard({ 
  user: initialUser, 
  // Add isDemo to props
  language, 
  setLanguage,
  onGoHome,
  onLogout,
  isDemo = false
}: { 
  user: any; 
  language: Language; 
  setLanguage: (lang: Language) => void; 
  onGoHome: () => void;
  onLogout?: () => void;
  isDemo?: boolean;
}) {
  // Use a default user if none provided (especially for demo mode/crash prevention)
  const user = initialUser || {
    uid: 'anonymous',
    displayName: 'Utilisateur',
    email: '',
    role: 'candidate',
    photoURL: ''
  };

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isUploading, setIsUploading] = useState(false);

  // The single source of truth for whether this candidate has a CV, and what
  // it is. Not a URL: the CV lives in a private bucket, so links are signed and
  // expire — a missing link means it went stale, not that the CV is gone.
  const [cvAsset, setCvAsset] = useState<import('../services/candidateProfile.service').CVFileAsset | null>(null);
  const [selectedPresentationCandidate, setSelectedPresentationCandidate] =
    useState<any>(null);
  const t = (key: string, variables?: Record<string, any>) => {
    const keys = key.split('.');
    let result: any = translations[language] || translations['fr'] || translations['en'];
    for (const k of keys) {
      if (result && result[k]) result = result[k];
      else return key;
    }
    if (variables && typeof result === 'string') {
      Object.entries(variables).forEach(([k, v]) => {
        result = result.replace(`{${k}}`, v);
      });
    }
    return result;
  };

  const lt = (en: string, fr: string, ar: string) => {
    if (language === 'ar') return ar;
    if (language === 'fr') return fr;
    return en;
  };

  const isRTL = language === 'ar';

  // ---------------------------------------------------------------------
  // FIX: previously declared twice (once via useState defaulting to
  // 'corporate', once derived from user?.recruiterTier). Merged into a
  // single useState initialized from the user's actual tier, with a
  // useEffect to keep it in sync if `user` loads/updates asynchronously.
  // ---------------------------------------------------------------------
  const [recruiterTier, setRecruiterTier] = useState<RecruiterTier>(
    (user?.recruiterTier as RecruiterTier) || 'free'
  );

  /**
   * Company.plan is the server's own word for what this account may do — the
   * same column postingQuota and requireRecruiterTier read. Mapping it here
   * means one upgrade path: whatever changes the plan (a pack purchase, the
   * super admin's plans table) reaches the menus and the gates the next time
   * the company loads, rather than waiting for a fresh sign-in.
   */
  const PLAN_TO_TIER: Record<string, RecruiterTier> = {
    FREE: 'free',
    PREMIUM: 'paid',
    CORPORATE: 'corporate',
  };

  useEffect(() => {
    if (user?.recruiterTier) {
      setRecruiterTier(user.recruiterTier as RecruiterTier);
    }
  }, [user?.recruiterTier]);

  // Falls back to the most restrictive tier rather than crashing if an
  // unrecognised value ever arrives from the API.
  const access = TIER_ACCESS[recruiterTier] ?? TIER_ACCESS.free;

  /* Corporate pages stay in the menu for every plan, greyed and unclickable
     without it, so an account can see what the plan would add. The gates
     behind them are unchanged: the server still refuses these routes. */
  const isCorporate = recruiterTier === 'corporate';
  const corporateLockHint = lt(
    'Included with the Corporate plan',
    "Inclus dans l'offre Corporate",
    'متاح مع عرض Corporate'
  );
  const premiumLockHint = lt(
    'Included from the Annonces plan up',
    "Inclus à partir de l'offre Annonces",
    'متاح ابتداءً من عرض الإعلانات'
  );

  /* handleWhatsAppContact was removed with the Message button it served.
     It was this screen's only caller, and the conversation it opened
     happened outside the platform — nothing the recruiter agreed there ever
     reached the application. The in-app messaging system is untouched. */
const [candidateQuizAnswers, setCandidateQuizAnswers] =
  useState<Record<string, number[]>>({});

  const [candidateQuizFinished, setCandidateQuizFinished] =
    useState<Record<string, boolean>>({});

  const [candidateQuizScores, setCandidateQuizScores] =
    useState<Record<string, number>>({});
    const [activeOralRecording, setActiveOralRecording] =
  useState<boolean>(false);

  const [quizResults, setQuizResults] = useState<QuizCandidate[]>([]);
  const [oralPresentationResults, setOralPresentationResults] = useState([]);
  const [preselectedCandidates, setPreselectedCandidates] = useState([]);
  const [aiCandidates, setAiCandidates] = useState([]);

  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [loadingQuiz, setLoadingQuiz] = useState(false);
  const [loadingPresentations, setLoadingPresentations] = useState(false);
  const [loadingPreselected, setLoadingPreselected] = useState(false);
  const [loadingAI, setLoadingAI] = useState(false);
  const [aiPendingCount, setAiPendingCount] = useState(0);
  /** Offers the AI has too little to judge against; shown as a notice. */
  const [thinOffers, setThinOffers] = useState<
    import('../services/aiAnalysis.service').ThinOffer[]
  >([]);

  const mapApplicationStatus = (status: ApplicationStatus): string => {
    switch (status) {
      case "PENDING":
        return "Nouveau";
      case "REJECTED":
        return "Refusé";
      case "SHORTLISTED":
        return "Présélectionné";
      // Named rather than folded into "En cours": the recruiter has made a
      // decision and the candidate has been written to about it, which is
      // not the same as an application still being looked at.
      case "ACCEPTED":
        return "Accepté";
      case "HIRED":
        return "Recruté";
      default:
        return "En cours";
    }
  };

  const loadCandidates = async () => {
    try {
      setLoadingCandidates(true);

      const jobs = await jobService.getRecruiterJobs();

      const groups = await Promise.all(
        jobs.map(async (job) => {
          let applications: Awaited<
            ReturnType<typeof applicationService.getJobApplications>
          > = [];

          try {
            applications = await applicationService.getJobApplications(
              job.id
            );
          } catch (error) {
            console.error(
              `Failed to load applications for job ${job.id}:`,
              error
            );
          }

          return {
            jobId: job.id,
            jobTitle: job.title,
            jobSector: job.sector ?? null,
            publishedAt: job.publishedAt
              ? new Date(job.publishedAt).toLocaleDateString("fr-FR")
              : undefined,
            candidates: applications.map((application) => {
              const user = application.candidate.user;

              return {
                id: application.id,
                candidateId: application.candidate.id,
                name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim(),
                role: application.candidate.currentJobTitle ?? "",
                avatar: user.avatarUrl ?? undefined,
                status: mapApplicationStatus(application.status),
                // Null, not 0: an application the AI has not scored is not a
                // 0% match. CandidatesSection renders null as "Non analysé".
                match:
                  application.aiScore === null ||
                  application.aiScore === undefined
                    ? null
                    : Math.round(application.aiScore),
                exp: application.candidate.yearsExperience
                  ? `${application.candidate.yearsExperience} ans`
                  : undefined,
                location:
                  application.candidate.city ??
                  application.candidate.wilaya ??
                  undefined,
                email: user.email,
                phone: user.phone ?? undefined,
                quizScore: application.quiz?.attempt?.aiScore
                  ? Math.round(application.quiz.attempt.aiScore)
                  : undefined,
                hasPresentation: !!application.oralPresentation?.video,
                oralPresentationScore: application.oralPresentationScore ?? undefined,
                yearsExperience: application.candidate.yearsExperience ?? 0,
                isPreselected: application.isPreselected ?? false,
                appliedAt: application.appliedAt,
                skills: application.candidate.skills ?? [],
                aiSummary: application.aianalysis?.strengths?.[0],
                strengths: application.aianalysis?.strengths ?? [],
                weaknesses: application.aianalysis?.weaknesses ?? [],
              };
            }),
          };
        })
      );

      setCandidatesByJob(groups);
    } catch (error) {
      console.error("Failed to load candidates:", error);
      setCandidatesByJob([]);
    } finally {
      setLoadingCandidates(false);
    }
  };
  /**
   * The quiz results for this company's applicants.
   *
   * This was `() => {}` — an empty stub — so the Résultats Quiz screen
   * showed nothing to anybody, Corporate accounts included, however many
   * candidates had sat the quiz. The endpoint, the permissions and the
   * screen all existed; nothing ever fetched.
   *
   * Only asked for with the plan that may have it: /quiz/recruiter answers
   * 403 below Corporate, and firing it anyway would log a failed request on
   * every dashboard load for every other account.
   */
  const loadQuizResults = React.useCallback(async () => {
    if (!access.preselection || isDemo) return;

    try {
      setLoadingQuiz(true);
      const { items } = await quizService.getRecruiterAttempts();

      setQuizResults(
        items.map((attempt) => {
          const profile = attempt.candidate.candidateProfile;
          const total = attempt.quiz?._count?.questions ?? attempt.answers.length;

          return {
            id: attempt.id,
            fullName:
              `${attempt.candidate.firstName ?? ''} ${attempt.candidate.lastName ?? ''}`.trim() ||
              attempt.candidate.email,
            email: attempt.candidate.email,
            position: profile?.currentJobTitle || 'Non précisé',
            location: profile?.wilaya || profile?.city || 'Non précisé',
            // The AI's mark out of 100. A recruiter's own override wins when
            // one has been recorded, which is the point of having it.
            quizScore: Math.round(attempt.recruiterScore ?? attempt.aiScore ?? 0),
            aiScore:
              attempt.aiScore == null ? undefined : Math.round(attempt.aiScore),
            // Answered rather than asked: a submission is validated as
            // complete, but an attempt from before that rule could hold
            // fewer, and claiming 5/5 for it would be a lie.
            questionsAnswered: attempt.answers.filter((a) => a.answer?.trim()).length,
            totalQuestions: total,
            // Not recorded; see the note on QuizCandidate.duration.
            duration: null,
            // When they completed it. The attempt's own submittedAt, falling
            // back to when the row was written, which submitQuiz sets in the
            // same transaction.
            createdAt: attempt.submittedAt ?? attempt.createdAt,
          };
        })
      );
    } catch (err: any) {
      console.error('Failed to load quiz results:', err);
      setQuizResults([]);
    } finally {
      setLoadingQuiz(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.preselection, isDemo]);
  const loadPresentations = () => {};
  /* Preselection, grouped by offer.
   *
   * This was `() => {}` — an empty stub — so the screen it feeds showed
   * nothing to anybody, whatever the recruiter had received. One request now,
   * grouped server-side, because comparing two candidates only means
   * something inside a single offer. */
  const [preselectionData, setPreselectionData] =
    useState<PreselectionByOfferResult | null>(null);
  const [preselectionError, setPreselectionError] = useState<string | null>(null);
  const [preselectionSearch, setPreselectionSearch] = useState('');
  const [preselectionStatus, setPreselectionStatus] = useState('');
  const [preselectedOnly, setPreselectedOnly] = useState(false);
  const [preselectionBusyId, setPreselectionBusyId] = useState<string | null>(null);

  const loadPreselectedCandidates = React.useCallback(async () => {
    try {
      setLoadingPreselected(true);
      setPreselectionError(null);
      setPreselectionData(
        await preselectionByOfferService.list({
          q: preselectionSearch.trim() || undefined,
          status: preselectionStatus || undefined,
          preselectedOnly: preselectedOnly || undefined,
        })
      );
    } catch (err: any) {
      console.error('Failed to load preselection:', err);
      setPreselectionError(
        err?.response?.data?.message || 'Le chargement de la présélection a échoué.'
      );
      setPreselectionData(null);
    } finally {
      setLoadingPreselected(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectionSearch, preselectionStatus, preselectedOnly]);

  /* Debounced, because the term now reaches the server as it is typed. */
  useEffect(() => {
    if (user?.role !== 'employer' || !access.preselection) return;

    const timer = setTimeout(
      () => loadPreselectedCandidates(),
      preselectionSearch.trim() ? 350 : 0
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectionSearch, preselectionStatus, preselectedOnly, user?.role, access.preselection]);

  /**
   * Marks or refuses a candidate for one offer.
   *
   * The whole screen is reloaded afterwards rather than the row patched in
   * place: the counts on the offer header and the totals at the top are all
   * derived from the same decision, and recomputing them here would be a
   * second implementation of what the server already does.
   */
  const decidePreselection = async (
    candidate: PreselectionCandidateRow,
    decision: 'shortlist' | 'reject'
  ) => {
    setPreselectionBusyId(candidate.applicationId);
    setPreselectionError(null);
    try {
      if (decision === 'shortlist') {
        await preselectionByOfferService.shortlist(candidate.applicationId);
      } else {
        await preselectionByOfferService.reject(candidate.applicationId);
      }
      await loadPreselectedCandidates();
    } catch (err: any) {
      setPreselectionError(
        err?.response?.data?.message || "L'action n'a pas pu être enregistrée."
      );
    } finally {
      setPreselectionBusyId(null);
    }
  };

  const categorizeMatch = (score: number | null) => {
    if (score === null) return "Non analysé";
    if (score >= 80) return "Excellent match";
    if (score >= 60) return "Bon match";
    return "Match partiel";
  };

  /** Rounds a score, keeping "not measured" distinct from "measured zero". */
  const round = (value: number | null | undefined) =>
    value === null || value === undefined ? null : Math.round(value);

  const mapAnalysesToCandidates = (
    items: Awaited<ReturnType<typeof aiAnalysisService.getRecruiterAnalyses>>["items"]
  ): AICandidate[] =>
    items.map((analysis) => {
      const { application } = analysis;
      const { candidate } = application;
      const user = candidate.user;
      /* Null stays null. Rounding `?? 0` reported every unscored or failed
         analysis as a 0% match — a confident wrong answer about a real
         person, and what "the percentages are stuck at 0" actually was. */
      const match =
        analysis.overallScore === null || analysis.overallScore === undefined
          ? null
          : Math.round(analysis.overallScore);

      return {
        id: application.id,
        name: `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email,
        role: application.job?.title ?? candidate.currentJobTitle ?? "",
        exp: candidate.yearsExperience
          ? `${candidate.yearsExperience} years`
          : "",
        location: candidate.city ?? candidate.wilaya ?? "",
        match,
        category: categorizeMatch(match),
        summary: analysis.strengths?.[0] ?? "",
        email: user.email,
        phone: user.phone ?? "",
        scores: {
          exp: round(analysis.experienceScore),
          skills: round(analysis.skillsScore),
          edu: round(analysis.educationScore),
        },
        strengths: analysis.strengths ?? [],
        weaknesses: analysis.weaknesses ?? [],
      };
    });

  /**
   * Loads the scored candidates, then scores any application that has no
   * percentage yet (new applications, or ones saved at 0% by the old
   * analysis) and refreshes the list as results come in.
   *
   * `retryFailed` is set by the Refresh button so a failed analysis can be
   * tried again on request without being retried forever automatically.
   */
  const loadAICandidates = async (retryFailed = false) => {
    try {
      setLoadingAI(true);

      const first = await aiAnalysisService.getRecruiterAnalyses();
      setAiCandidates(mapAnalysesToCandidates(first.items));
      setThinOffers(first.thinOffers ?? []);
      setLoadingAI(false);

      let remaining = first.pendingCount ?? 0;
      if (remaining <= 0 && !retryFailed) return;

      setAiPendingCount(remaining);

      // Each call scores a small batch inside the server's time limit. Stop
      // when nothing is left, or when a whole batch made no progress (so a CV
      // that cannot be read does not loop for ever).
      let stalls = 0;
      for (let round = 0; round < 40; round++) {
        const result = await aiAnalysisService.analyzePending(retryFailed);

        if (result.processed === 0) break;

        stalls = result.succeeded === 0 ? stalls + 1 : 0;
        remaining = result.remaining;
        setAiPendingCount(remaining);

        const refreshed = await aiAnalysisService.getRecruiterAnalyses();
        setAiCandidates(mapAnalysesToCandidates(refreshed.items));
        setThinOffers(refreshed.thinOffers ?? []);

        if (remaining <= 0 || stalls >= 2) break;
      }
    } catch (error) {
      console.error("Failed to load AI candidates:", error);
    } finally {
      setLoadingAI(false);
      setAiPendingCount(0);
    }
  };

  const updateCandidateStatus = async (
    candidate: any,
    status: ApplicationStatus,
    successMessage: string
  ) => {
    if (!candidate?.id) return;

    try {
      await applicationService.updateStatus(candidate.id, status);
      await loadCandidates();
      alert(successMessage);
    } catch (error: any) {
      console.error(`Failed to update status to ${status}:`, error);
      const message = error?.response?.data?.message || error.message;
      alert(lt(`Error: ${message}`, `Erreur: ${message}`, `خطأ: ${message}`));
    }
  };

  /**
   * Opens a CV in a new tab.
   *
   * The window is opened synchronously, before awaiting, because browsers
   * block a window.open() that happens after a promise resolves — it no longer
   * counts as a response to the click. The tab is filled in once the signed
   * link arrives.
   */
  const openSignedCv = async (fetchCv: () => Promise<{ url: string } | null>) => {
    const win = window.open('', '_blank');
    try {
      const resume = await fetchCv();
      if (!resume?.url) {
        win?.close();
        showToast(lt('No CV available.', 'Aucun CV disponible.', 'لا توجد سيرة ذاتية.'), 'error');
        return;
      }
      if (win) win.location.href = resume.url;
      else window.location.href = resume.url;
    } catch (error: any) {
      win?.close();
      const message = error?.response?.data?.message || error.message;
      showToast(lt(`Error: ${message}`, `Erreur : ${message}`, `خطأ: ${message}`), 'error');
    }
  };

  /**
   * Downloads any candidate's CV by id, for the Corporate directory.
   *
   * Same blob approach as the CV modal: the file lives on Supabase, and the
   * download attribute is ignored cross-origin, so an anchor would open the
   * PDF in a tab instead of saving it.
   */
  const downloadCvById = async (candidateId: string, displayName: string) => {
    try {
      const resume = await candidateProfileService.getCandidateCvFile(candidateId);
      const response = await fetch(resume.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download =
        resume.fileName ||
        `CV_${displayName.replace(/\s+/g, '_')}.${resume.extension || 'pdf'}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error: any) {
      showToast(
        error?.response?.data?.message ||
          lt('Could not download the CV.', 'Impossible de télécharger le CV.', 'تعذر تنزيل السيرة الذاتية.'),
        'error'
      );
    }
  };

  /** Candidate: open own CV. Refetched so the signed link is current. */
  const handleOpenMyCV = () => openSignedCv(() => candidateProfileService.getMyCV());

  /** Recruiter: open one candidate's uploaded CV. The server checks access. */
  const handleOpenCV = (candidate: { id: string }) =>
    openSignedCv(() => candidateProfileService.getCandidateCvFile(candidate.id));
  /* Accepting and refusing both write to the candidate, so neither happens
     on a single click. The dialog below confirms it, takes an optional
     internal reason for a refusal, and shows what the server said about the
     e-mail — which is the part a recruiter has to know, because they are the
     only one who can follow up when the message did not leave. */
  const handleAccept = (candidate: any) => openDecision(candidate, 'ACCEPTED');
  const handleReject = (candidate: any) => openDecision(candidate, 'REJECTED');
  /* Which attempt's answers are open, if any.
   *
   * "Voir les détails" and "Voir le candidat" on the Résultats Quiz screen
   * were wired to an empty function, so a recruiter could see a score and a
   * rank and never the answers behind them. The row's id is the QuizAttempt
   * id, which is what the detail endpoint takes.
   *
   * The name is kept beside the id so the panel has a header to show while
   * the attempt is still loading. */
  const [openQuizAttempt, setOpenQuizAttempt] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const handleOpenQuizCandidate = (candidate: QuizCandidate) =>
    setOpenQuizAttempt({ id: candidate.id, name: candidate.fullName });

  /* Still a stub, and still a dead button on the Filtre IA screen.
   *
   * It takes an AICandidate, which is a candidate the filter ranked — there
   * is no quiz attempt behind it to open, so it cannot share the handler
   * above. Wiring it belongs with that screen, not with this change. */
  const handleOpenCandidate = () => {};
  const handleViewPresentation = () => {};
  const handleEmail = (candidate: any) => {
    if (!candidate?.email) return;
    window.open(`mailto:${candidate.email}`, "_blank");
  };
  const handleShortlist = (candidate: any) =>
    updateCandidateStatus(
      candidate,
      "SHORTLISTED",
      lt(
        "Candidate shortlisted.",
        "Candidat présélectionné.",
        "تمت إضافة المرشح إلى القائمة المختصرة."
      )
    );

  /**
   * Accept or refuse one candidate, with a confirmation step.
   *
   * Held in one piece of state rather than two booleans: the dialog is the
   * same dialog either way, and which decision it is confirming is the only
   * thing that differs.
   */
  const [decision, setDecision] = useState<{
    candidate: any;
    kind: 'ACCEPTED' | 'REJECTED';
  } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [decisionSaving, setDecisionSaving] = useState(false);

  /* The interview booked with an acceptance.
   *
   * Held as the two halves the inputs produce — a <input type="date"> and a
   * <input type="time"> — and only joined into an instant when the form is
   * sent. One datetime-local input would be fewer fields and a worse one:
   * its rendering and its keyboard vary wildly between browsers, and this is
   * a date somebody has to get right.
   */
  const [interviewDate, setInterviewDate] = useState('');
  const [interviewTime, setInterviewTime] = useState('');
  const [interviewDuration, setInterviewDuration] = useState('60');
  const [interviewLink, setInterviewLink] = useState('');
  const [interviewNotes, setInterviewNotes] = useState('');
  const [interviewError, setInterviewError] = useState<string | null>(null);

  const openDecision = (candidate: any, kind: 'ACCEPTED' | 'REJECTED') => {
    if (!candidate?.id) return;
    setDecisionReason('');
    setInterviewDate('');
    setInterviewTime('');
    setInterviewDuration('60');
    setInterviewLink('');
    setInterviewNotes('');
    setInterviewError(null);
    setDecision({ candidate, kind });
  };

  const confirmDecision = async () => {
    if (!decision || decisionSaving) return;

    /* The interview is required to accept, and the check is here as well as
     * on the server so the recruiter is told before a request is made.
     *
     * new Date(`${date}T${time}`) is read in the browser's own timezone,
     * which is the one the recruiter typed the time in, and toISOString then
     * turns it into the instant the server stores. A recruiter in Algiers
     * typing 10:00 sends 09:00Z, and the candidate is told 10:00. */
    let booking: { scheduledAt: string; durationMinutes: number | null; meetingUrl: string | null; notes: string | null } | undefined;

    if (decision.kind === 'ACCEPTED') {
      if (!interviewDate || !interviewTime) {
        setInterviewError(
          lt(
            'Choose the interview date and time.',
            "Choisissez la date et l'heure de l'entretien.",
            'اختر تاريخ ووقت المقابلة.'
          )
        );
        return;
      }

      const at = new Date(`${interviewDate}T${interviewTime}`);

      if (Number.isNaN(at.getTime())) {
        setInterviewError(
          lt('That date is not valid.', "Cette date n'est pas valide.", 'هذا التاريخ غير صالح.')
        );
        return;
      }

      if (at.getTime() < Date.now()) {
        setInterviewError(
          lt(
            'The interview must be in the future.',
            "L'entretien doit être dans le futur.",
            'يجب أن تكون المقابلة في المستقبل.'
          )
        );
        return;
      }

      const minutes = Number(interviewDuration);

      booking = {
        scheduledAt: at.toISOString(),
        durationMinutes: Number.isFinite(minutes) && minutes > 0 ? minutes : null,
        meetingUrl: interviewLink.trim() || null,
        notes: interviewNotes.trim() || null,
      };
    }

    setInterviewError(null);
    setDecisionSaving(true);
    try {
      const result = await applicationService.updateStatus(
        decision.candidate.id,
        decision.kind,
        // Only ever with a refusal. The field is internal either way, but
        // sending it alongside an acceptance would store a "reason" for a
        // decision that has none.
        decision.kind === 'REJECTED' ? decisionReason : undefined,
        booking
      );

      await loadCandidates();
      setDecision(null);
      setDecisionReason('');

      /* Three outcomes, not two. "Saved and the candidate was told" and
         "saved but the e-mail failed" are both successes for the decision
         and completely different for the recruiter, and reporting the
         second as a plain success is how somebody ends up believing a
         candidate was notified when they were not. */
      if (result.emailDelivered === false) {
        showToast(
          result.message ||
            lt(
              'Decision saved, but the candidate could not be e-mailed.',
              "Décision enregistrée, mais l'e-mail au candidat n'a pas pu être envoyé.",
              'تم حفظ القرار، لكن تعذر إرسال البريد إلى المرشح.'
            ),
          'error'
        );
      } else if (decision.kind === 'ACCEPTED') {
        showToast(
          lt(
            'Candidate accepted. The interview was sent by e-mail.',
            "Candidature retenue. L'entretien a été transmis par e-mail.",
            'تم قبول الترشح وإرسال موعد المقابلة بالبريد الإلكتروني.'
          )
        );
      } else {
        showToast(
          lt(
            'Candidate rejected and notified by e-mail.',
            'Candidature refusée. Le candidat a été informé par e-mail.',
            'تم رفض الترشح وإبلاغ المرشح بالبريد الإلكتروني.'
          )
        );
      }
    } catch (error: any) {
      const message = error?.response?.data?.message || error.message;
      showToast(lt(`Error: ${message}`, `Erreur : ${message}`, `خطأ: ${message}`), 'error');
    } finally {
      setDecisionSaving(false);
    }
  };

  const [oralRecordingUrl, setOralRecordingUrl] =
    useState<string | null>(null);
  const [cvSearchQuery, setCvSearchQuery] = useState('');
  const [cvExperienceFilter, setCvExperienceFilter] = useState('All');  
  const PremiumBadge = () => (
    <div className="flex items-center gap-1.5 px-2 py-0.5 bg-gradient-to-r from-amber-400 to-orange-500 text-white rounded-md text-[8px] font-black uppercase tracking-wider shadow-sm">
      <Gem size={10} />
      <span>Premium 2026</span>
    </div>
  );

  useEffect(() => {
    if (!isDemo && user?.role === 'employer') {
      loadCandidates();
      loadAICandidates();
      loadCompany();
    }
    /* The three Corporate screens, fetched only by an account that has
       them. All three endpoints answer 403 below Corporate, and these ran
       on every dashboard load for every plan — so a Free or Annonces
       recruiter opened their dashboard and fired three forbidden requests,
       visible in the console every time. Caught by watching a Premium
       fixture load the page.

       loadQuizResults carries the same check internally, because it is also
       the refresh button on the screen itself. */
    if (access.preselection) {
      loadQuizResults();
      loadPreselectedCandidates();
    }
    if (access.oralPresentation) {
      loadPresentations();
    }

    if (user?.role !== 'employer') {
      loadMyApplications();
    }

    if (user && !isDemo) {
      candidateProfileService
        .getMyCV()
        .then((resume) => {
          setCvAsset(resume);
        })
        .catch(() => null);

      // Load the candidate's real saved profile so the Profile page
      // shows actual data instead of placeholders, and so Save
      // Changes doesn't overwrite fields the user never touched.
      candidateProfileService
        .getMyProfile()
        .then((fullUser) => {
          const cp = fullUser?.candidateProfile;
          setProfileData(prev => ({
            ...prev,
            name: [fullUser?.firstName, fullUser?.lastName].filter(Boolean).join(' ') || prev.name,
            email: fullUser?.email || prev.email,
            phone: cp?.phone ?? prev.phone,
            wilaya: normaliseWilaya(cp?.wilaya) || prev.wilaya,
            bio: cp?.bio ?? prev.bio,
            jobTitle: cp?.currentJobTitle ?? prev.jobTitle,
            location: cp?.city || cp?.wilaya || prev.location,
          }));
          if (fullUser?.avatar?.url) {
            setAvatarUrl(fullUser.avatar.url);
          }
        })
        .catch(() => null);
    }

    if (!user || isDemo) return;

    // Fetch notifications from our own API, then poll periodically to
    // pick up new ones (replaces the old Supabase realtime subscription).
    let cancelled = false;
    const fetchNotifications = async () => {
      try {
        const data = await getNotifications();
        if (!cancelled) setNotifications(data);
      } catch (err) {
        console.error("Error fetching notifications:", err);
      }
    };

    fetchNotifications();
    const intervalId = setInterval(fetchNotifications, 30000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [user, isDemo]);

  /**
   * Matches a stored wilaya to the exact option string the select uses.
   *
   * The options are numbered ("16 - Alger") but records hold bare names
   * ("Alger"), and a <select> whose value matches no option silently shows the
   * first one — so a candidate in Alger was shown "01 - Adrar", and saving
   * without touching the field would have written Adrar over their real
   * wilaya. Accents and case are ignored because the two sources disagree on
   * both ("Bejaia" against "06 - Béjaïa").
   */
  const normaliseWilaya = (stored?: string | null): string => {
    if (!stored?.trim()) return '';

    const simplify = (v: string) =>
      v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

    const target = simplify(stored);
    const match = WILAYAS.find(
      (w) => simplify(w) === target || simplify(w.split(' - ')[1] ?? '') === target
    );

    return match ?? '';
  };

  /** Accepted CV formats — must match the Cloudinary folder's allowed_formats. */
  const CV_EXTENSIONS = ['pdf', 'doc', 'docx'];
  const CV_MAX_BYTES = 10 * 1024 * 1024;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset the input immediately so re-picking the same file still fires
    // onChange — otherwise a failed upload cannot be retried with that file.
    e.target.value = '';
    if (!file || !user) return;

    if (isDemo) {
      showToast(
        lt(
          'Sign in to upload your CV.',
          'Connectez-vous pour téléverser votre CV.',
          'سجّل الدخول لرفع سيرتك الذاتية.'
        ),
        'error'
      );
      return;
    }

    // Validate before uploading: the server rejects these too, but a local
    // check gives an instant, specific reason instead of a failed round trip.
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!CV_EXTENSIONS.includes(extension)) {
      showToast(
        lt(
          `Unsupported format (.${extension}). Use PDF, DOC or DOCX.`,
          `Format non pris en charge (.${extension}). Utilisez PDF, DOC ou DOCX.`,
          `صيغة غير مدعومة (.${extension}). استخدم PDF أو DOC أو DOCX.`
        ),
        'error'
      );
      return;
    }
    if (file.size > CV_MAX_BYTES) {
      showToast(
        lt('Your CV must be under 10 MB.', 'Votre CV doit faire moins de 10 Mo.', 'يجب أن يقل حجم سيرتك عن 10 ميغابايت.'),
        'error'
      );
      return;
    }

    setIsUploading(true);
    try {
      const resume = await candidateProfileService.uploadCV(file);

      // The filename now comes back from the server, which stores it — no
      // need to graft the local File's name on and lose it at the next reload.
      setCvAsset(resume);
      showToast(lt('CV uploaded successfully!', 'CV téléversé avec succès !', 'تم رفع السيرة الذاتية بنجاح!'));
    } catch (error: any) {
      console.error('Error uploading file:', error);
      const message = error?.response?.data?.message || error.message;
      showToast(lt(`Error: ${message}`, `Erreur : ${message}`, `خطأ: ${message}`), 'error');
    } finally {
      setIsUploading(false);
    }
  };

  /**
   * Opens the tab named in ?tab=, so a link can point at one.
   *
   * The welcome emails send people to a specific thing — complete your
   * profile, build a CV, publish your first offer — and without this every one
   * of those buttons landed on the default page and left the reader to find it.
   *
   * Only these names are honoured, and only for the role that has them: the
   * value comes off a URL, and setting activeTab to anything unrecognised
   * renders a blank panel.
   */
  const tabFromUrl = (() => {
    if (typeof window === 'undefined') return null;
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (!wanted) return null;

    const allowed =
      user?.role === 'employer'
        ? ['employer-dashboard', 'post-job', 'manage-jobs', 'candidates', 'interviews', 'subscription', 'profile']
        /* ai-quiz is here so a candidate turned away from an offer for not
           having sat the quiz can be sent straight to it. The landing page
           has no quiz of its own, so without this the refusal was an
           instruction with nowhere to go. */
        : ['jobs', 'applications', 'saved', 'cv-maker', 'profile', 'notifications', 'ai-quiz'];

    return allowed.includes(wanted) ? wanted : null;
  })();

  const [activeTab, setActiveTab] = useState(
    tabFromUrl ?? (user?.role === 'employer' ? 'employer-dashboard' : 'jobs')
  );

  // Drop ?tab= once it has been acted on, so a refresh does not spring back to
  // it after the reader has navigated somewhere else.
  useEffect(() => {
    if (!tabFromUrl) return;
    const url = new URL(window.location.href);
    url.searchParams.delete('tab');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lightweight in-app toast, used instead of window.alert() for outcomes the
  // user should see without a blocking popup (e.g. publishing a job offer).
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  /**
   * Sends a support request to support@darlemploi.dz.
   *
   * Reports what actually happened. Both support forms used to claim success
   * unconditionally — the recruiter one had no handler at all on its button,
   * and the candidate one popped "Votre message a été envoyé !" and cleared
   * the fields without anything leaving the browser.
   */
  const handleSupportSubmit = async () => {
    const email = contactEmail.trim();
    const subject = contactSubject.trim();
    const message = contactMessage.trim();

    if (!email || !subject || !message) {
      showToast(
        lt(
          'Fill in your email, a subject and your message.',
          'Renseignez votre email, un sujet et votre message.',
          'أدخل بريدك الإلكتروني والموضوع ورسالتك.'
        ),
        'error'
      );
      return;
    }

    setSendingSupport(true);
    try {
      await sendSupportRequest({ email, subject, message });
      showToast(
        lt(
          'Your request has been sent. We will reply by email.',
          'Votre demande a été envoyée. Nous vous répondrons par email.',
          'تم إرسال طلبك. سنرد عليك عبر البريد الإلكتروني.'
        )
      );
      setContactEmail('');
      setContactSubject('');
      setContactMessage('');
      setHelpAction(null);
    } catch (err) {
      const detail = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      showToast(
        detail ||
          lt(
            'Your request could not be sent. Please try again.',
            "Votre demande n'a pas pu être envoyée. Réessayez.",
            'تعذر إرسال طلبك. حاول مرة أخرى.'
          ),
        'error'
      );
    } finally {
      setSendingSupport(false);
    }
  };

  /**
   * Sends the buyer to Chargily for the selected pack.
   *
   * Only the pack id crosses the wire. The server prices it from its own
   * catalogue, records the order at that price and gives back a hosted
   * checkout URL — so the amount charged is never something the browser chose.
   */
  const handleBuyPack = async () => {
    if (startingCheckout) return;

    setStartingCheckout(true);
    try {
      const { checkoutUrl } = await paymentService.startCheckout(selectedPack.id);
      // A full navigation, not a popup: Chargily's page is where the card
      // details are entered and it must own the address bar for that.
      window.location.href = checkoutUrl;
    } catch (err) {
      const detail = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      showToast(
        detail ||
          lt(
            'Could not start the payment. Please try again.',
            "Impossible de démarrer le paiement. Réessayez.",
            'تعذر بدء الدفع. حاول مرة أخرى.'
          ),
        'error'
      );
      setStartingCheckout(false);
    }
  };

  /**
   * Reports what happened after Chargily sends the customer back.
   *
   * The redirect is not proof of payment — it only means the browser came
   * home. Confirmation arrives separately, on the webhook, and may land
   * shortly after. So this polls the order's real state for a few seconds
   * rather than announcing success because the URL said so, and says plainly
   * when it is still waiting.
   */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get('payment');
    const orderId = params.get('order');
    if (!outcome) return;

    // Clear the parameters immediately so a refresh does not replay this.
    const clean = window.location.pathname + window.location.hash;
    window.history.replaceState({}, '', clean);

    if (outcome !== 'success' || !orderId) {
      showToast(
        lt(
          'Payment was not completed.',
          "Le paiement n'a pas abouti.",
          'لم تكتمل عملية الدفع.'
        ),
        'error'
      );
      return;
    }

    let cancelled = false;

    const settle = async () => {
      // ~15s: long enough for the webhook in practice, short enough that the
      // customer is not left staring at a spinner if something is wrong.
      for (let attempt = 0; attempt < 10 && !cancelled; attempt++) {
        try {
          const order = await paymentService.getOrder(orderId);

          if (order.status === 'PAID') {
            if (cancelled) return;
            showToast(
              lt(
                `Payment confirmed — ${order.jobs} posting(s) added.`,
                `Paiement confirmé — ${order.jobs} annonce(s) ajoutée(s).`,
                `تم تأكيد الدفع — أضيفت ${order.jobs} إعلانات.`
              )
            );
            setInvoicesVersion((v) => v + 1);
            loadCompany();          // picks up the new plan and credit balance
            setActiveTab('subscription');
            return;
          }

          if (order.status === 'FAILED' || order.status === 'CANCELED') {
            if (cancelled) return;
            showToast(
              lt('Payment failed.', 'Le paiement a échoué.', 'فشل الدفع.'),
              'error'
            );
            return;
          }
        } catch {
          // Keep polling; a single failed read is not an answer.
        }

        await new Promise((r) => setTimeout(r, 1500));
      }

      if (cancelled) return;
      showToast(
        lt(
          'Payment received, still being confirmed. Your postings will appear shortly.',
          'Paiement reçu, confirmation en cours. Vos annonces apparaîtront sous peu.',
          'تم استلام الدفع، التأكيد جارٍ. ستظهر إعلاناتك قريباً.'
        )
      );
      setActiveTab('subscription');
    };

    settle();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showToast = (message: string, type: 'success' | 'error' = 'success') =>
    setToast({ message, type });

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const [sourcingJobFilter, setSourcingJobFilter] = useState('Tous les postes');
  const [settingsTab, setSettingsTab] = useState('general');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [helpAction, setHelpAction] = useState<string | null>(null);
  const [contactEmail, setContactEmail] = useState('');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [sendingSupport, setSendingSupport] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [profileVisible, setProfileVisible] = useState(true);
  const [hideCurrentEmployer, setHideCurrentEmployer] = useState(false);
  const [notificationChannels, setNotificationChannels] = useState({
    email: true,
    push: true,
    sms: false
  });
  const [notificationTypes, setNotificationTypes] = useState({
    jobAlerts: true,
    applications: true,
    newsletter: false
  });
  const [preferredRoles, setPreferredRoles] = useState(['UX Designer', 'Product Manager', 'Frontend Developer']);
  const [preferredLocations, setPreferredLocations] = useState(['Alger', 'Oran', 'Télétravail']);
  const [salaryRange, setSalaryRange] = useState(120000);
  // One flag drives two different things: the desktop sidebar's width, and the
  // mobile drawer. Defaulting to `true` therefore opened the drawer over the
  // page the moment a phone reached the dashboard. Start open only at the `lg`
  // breakpoint, where "open" means the expanded desktop rail rather than an
  // overlay.
  const [isSidebarOpen, setIsSidebarOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1024
  );
  const [isInvitingMember, setIsInvitingMember] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [isSendingInvite, setIsSendingInvite] = useState(false);
  /* The company's real members, loaded from the server.
   *
   * This used to be three invented colleagues with @company.dz addresses,
   * hardcoded and shown identically to every account on the platform. */
  const [teamMembers, setTeamMembers] = useState<
    import('../services/company.service').CompanyTeamMember[]
  >([]);
  /* Colleagues who have been invited and have not joined yet.
   *
   * Shown alongside the members so an owner who has just sent an invitation
   * can see it waiting, rather than wonder whether the click did anything. */
  const [teamInvitations, setTeamInvitations] = useState<
    import('../services/company.service').CompanyInvitation[]
  >([]);
  /** Whether this account may invite or remove. The server decides either way. */
  const [canManageTeam, setCanManageTeam] = useState(false);
  const [loadingTeam, setLoadingTeam] = useState(false);
  /* Full access by default. Inviting a colleague onto a company account means
   * they work on it as an equal; the narrower roles are a deliberate choice,
   * not the default anybody falls into. */
  const [inviteRole, setInviteRole] =
    useState<import('../services/company.service').InvitableRole>('ADMIN');
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSent, setInviteSent] = useState<string | null>(null);
  /** The invitation or member a destructive click is waiting on. */
  const [teamBusyId, setTeamBusyId] = useState<string | null>(null);
  const [aiFilterStep, setAiFilterStep] = useState<'select' | 'results'>('select');
  const [selectedJobForAI, setSelectedJobForAI] = useState('Développeur Full Stack — 23 candidatures');
  const [showApplyConfirmation, setShowApplyConfirmation] = useState(false);
  const [aiPriorities, setAiPriorities] = useState<string[]>(['Expérience', 'Compétences techniques']);
  const availablePriorities = [
    'Expérience',
    'Compétences techniques',
    'Formation',
    'Soft Skills',
    'Localisation',
    'Disponibilité',
    'Langues'
  ];
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [expandedCandidateId, setExpandedCandidateId] = useState<number | null>(null);
  const [showContactOptions, setShowContactOptions] = useState(false);
  const [billingView, setBillingView] = useState<'current' | 'plans' | 'payment'>('current');
  const [selectedPlan, setSelectedPlan] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState<'CCP' | 'Baridimob' | 'EDAHABIA' | null>(null);
  const [cardInfo, setCardInfo] = useState({
    number: '',
    expiry: '',
    cvc: '',
    name: ''
  });
  const [showBillingSuccess, setShowBillingSuccess] = useState(false);
  const [billingSuccessMessage, setBillingSuccessMessage] = useState('');

  // Firebase Invitation & Notification Logic
  useEffect(() => {
    if (!user || isDemo) return;

    // Skip real Firestore logic if user is not authenticated in Firebase
    if (!auth.currentUser) return;

    // Listen for notifications (especially for invitation acceptance)
    const q = query(
      collection(db, 'notifications'), 
      where('userId', '==', user.uid),
      where('read', '==', false)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const notification = change.doc.data();
          // If it's an invitation acceptance, we can handle it
          if (notification.type === 'invitation_accepted') {
            // Optional: Show a specific UI alert
          }
        }
      });
    }, (error) => {
      // Gracefully handle permission errors
      if (error.code === 'permission-denied') {
        console.warn("Firestore permissions denied - expected in demo mode without auth");
      } else {
        handleFirestoreError(error, OperationType.LIST, 'notifications');
      }
    });

    return () => unsubscribe();
  }, [user, isDemo]);

  // Saved jobs are currently client-side only (see toggleSaveJob) since
  // there is no backend endpoint for them yet.

  /* Gestion d'équipe, for real.
   *
   * This used to write a row into Firestore, show the owner a mock-up of the
   * email that would have been sent, and offer a "Donner accès" button that
   * recorded nothing. Nobody ever got access, and the only sign of that was
   * the member list staying at one person.
   *
   * Now the server writes an invitation, mails a single-use link, and the
   * colleague who opens it sets a password and becomes a member of the
   * company — with the same offers, candidatures and tools as everybody else
   * on the account. */
  const handleSendInvite = async () => {
    const email = inviteEmail.trim();
    if (!email || isSendingInvite) return;

    setIsSendingInvite(true);
    setInviteError(null);
    setInviteSent(null);

    try {
      await companyService.inviteMember(email, inviteRole);
      setInviteSent(email);
      setInviteEmail('');
      setIsInvitingMember(false);
      // Re-read rather than push a local row: the panel should show what was
      // actually recorded, which is the whole point of the change.
      await loadTeamMembers();
    } catch (error: any) {
      setInviteError(
        error?.response?.data?.message ??
          lt(
            'The invitation could not be sent. Try again in a moment.',
            "L'invitation n'a pas pu être envoyée. Réessayez dans un instant.",
            'تعذّر إرسال الدعوة. حاول مرة أخرى بعد قليل.'
          )
      );
    } finally {
      setIsSendingInvite(false);
    }
  };

  /** Cancels an invitation nobody has accepted yet. */
  const handleRevokeInvitation = async (invitationId: string) => {
    setTeamBusyId(invitationId);
    setInviteError(null);
    try {
      await companyService.revokeInvitation(invitationId);
      await loadTeamMembers();
    } catch (error: any) {
      setInviteError(error?.response?.data?.message ?? lt('Failed.', 'Échec.', 'فشل.'));
    } finally {
      setTeamBusyId(null);
    }
  };

  /**
   * Takes a colleague off the account.
   *
   * Confirmed first: it is immediate, and the person loses the offers and
   * candidatures they were working on. Their login and everything they did
   * both stay — only the membership goes.
   */
  const handleRemoveMember = async (memberId: string, name: string) => {
    const ok = window.confirm(
      lt(
        `Remove ${name} from this company account? They keep their login, but lose access to your offers and candidates.`,
        `Retirer ${name} du compte entreprise ? La personne garde son identifiant, mais perd l'accès à vos offres et candidats.`,
        `هل تريد إزالة ${name} من حساب الشركة؟ سيحتفظ بحسابه لكنه سيفقد الوصول إلى عروضك ومرشحيك.`
      )
    );
    if (!ok) return;

    setTeamBusyId(memberId);
    setInviteError(null);
    try {
      await companyService.removeMember(memberId);
      await loadTeamMembers();
    } catch (error: any) {
      setInviteError(error?.response?.data?.message ?? lt('Failed.', 'Échec.', 'فشل.'));
    } finally {
      setTeamBusyId(null);
    }
  };


  // -----------------------------------------------------------------------
  // ⚠️ FILE TRUNCATED HERE IN YOUR ORIGINAL PASTE
  // Everything below this point (the `return (...)` JSX, remaining handlers
  // like setSavedJobs/setProfileData state, and the closing `}` of the
  // component) was not included in what you gave me. Paste the rest of
  // your actual file below this comment before using this as a full file.
  // -----------------------------------------------------------------------


  const renderSidebar = () => {
    if (user?.role === 'employer') {
    return (
      <div className="flex flex-col h-full">
        <div className="p-8">
          <Logo size="md" onClick={onGoHome} />
          <div className="inline-flex items-center px-3 py-1 bg-blue-50 text-[#173E7D] rounded-lg text-[10px] font-black tracking-wider uppercase mt-2">
            Recruteur
          </div>
        </div>

        <div className="flex-1 px-4 space-y-2 overflow-y-auto no-scrollbar">

          {/* ====================== */}
          {/* PRINCIPAL */}
          {/* ====================== */}

          <SectionLabel>{lt("Main", "Principal", "الرئيسية")}</SectionLabel>

          <SidebarItem
            icon={LayoutDashboard}
            label="Tableau de bord"
            active={activeTab === 'employer-dashboard'}
            onClick={() => setActiveTab('employer-dashboard')}
          />

          <SidebarItem
            icon={PlusCircle}
            label="Publier une offre"
            active={activeTab === 'post-job'}
            onClick={() => setActiveTab('post-job')}
          />

          <SidebarItem
            icon={Briefcase}
            label="Mes offres"
            active={activeTab === 'manage-jobs'}
            onClick={() => setActiveTab('manage-jobs')}
          />

          <SidebarItem
            icon={UsersIcon}
            label="Candidatures"
            active={activeTab === 'candidates'}
            onClick={() => setActiveTab('candidates')}
          />

          {/* Every plan. An interview is booked by accepting a candidate,
              which is part of managing applications and is free. */}
          <SidebarItem
            icon={CalendarDays}
            label="Entretiens"
            active={activeTab === 'interviews'}
            onClick={() => setActiveTab('interviews')}
          />

          {/* ====================== */}
          {/* PREMIUM + CORPORATE */}
          {/* ====================== */}

          {/* Shown to every plan, reachable from Annonces up — the same
              treatment the Corporate block below already had. A free account
              could not see that AI screening existed, which is a strange way
              to sell it. */}
          <>
            <SectionLabel>IA & Innovation</SectionLabel>

            <SidebarItem
              icon={Zap}
              label="Filtrage IA"
              active={activeTab === 'ai-filter'}
              onClick={() => setActiveTab('ai-filter')}
              locked={!access.aiFilter}
              lockedHint={premiumLockHint}
            />
          </>

          {/* ====================== */}
          {/* CORPORATE ONLY */}
          {/* ====================== */}

          {/* Shown to every plan, reachable only with Corporate. */}
          <>
              <SectionLabel>Corporate</SectionLabel>

              {/* Répertoire CV is a Corporate feature. It sat in the Premium
                  block above, so Premium accounts saw a tab their plan does
                  not include. */}
              <SidebarItem
                icon={BookOpen}
                label="Répertoire CV"
                active={activeTab === 'repertoire-cv'}
                onClick={() => setActiveTab('repertoire-cv')}
                locked={!isCorporate}
                lockedHint={corporateLockHint}
              />

              <SidebarItem
                icon={Volume2}
                label="Présentations orales"
                active={activeTab === 'oral-results'}
                onClick={() => setActiveTab('oral-results')}
                locked={!isCorporate}
                lockedHint={corporateLockHint}
              />

              <SidebarItem
                icon={Award}
                label="Résultats Quiz"
                active={activeTab === 'quiz-results'}
                onClick={() => setActiveTab('quiz-results')}
                locked={!isCorporate}
                lockedHint={corporateLockHint}
              />

              <SidebarItem
                icon={Star}
                label="Préselection"
                active={activeTab === 'preselected'}
                onClick={() => setActiveTab('preselected')}
                locked={!isCorporate}
                lockedHint={corporateLockHint}
              />

              {/* The full CV directory. Distinct from "Répertoire CV" above,
                  which only lists people who applied to this recruiter's own
                  offers — this one covers the whole platform. The page existed
                  but had no way in. */}
              <SidebarItem
                icon={BookOpen}
                label="Base de CV"
                active={activeTab === 'sourcing-ia'}
                onClick={() => setActiveTab('sourcing-ia')}
                locked={!isCorporate}
                lockedHint={corporateLockHint}
              />

              <SidebarItem
                icon={Building2}
                label="Mon entreprise"
                active={activeTab === 'profile'}
                onClick={() => setActiveTab('profile')}
              />
            </>

          {/* ====================== */}
          {/* COMPTE */}
          {/* ====================== */}

          <SectionLabel>{lt("Account", "Compte", "الحساب")}</SectionLabel>

          <SidebarItem
            icon={Gem}
            label={t('subscription')}
            active={activeTab === 'subscription'}
            onClick={() => setActiveTab('subscription')}
          />

          <div className="relative">
            <SidebarItem
              icon={Bell}
              label="Notifications"
              active={activeTab === 'notifications'}
              onClick={() => setActiveTab('notifications')}
            />

            {notifications.filter(n => !n.is_read).length > 0 && (
              <span className="absolute top-3 right-4 w-2 h-2 bg-red-500 rounded-full border-2 border-white"></span>
            )}
          </div>

          <SidebarItem
            icon={Settings}
            label="Paramètres"
            active={activeTab === 'settings'}
            onClick={() => setActiveTab('settings')}
          />
        </div>

        <div className="p-6 border-t border-gray-100">
          <div className="flex items-center gap-4 p-4 bg-gray-50 rounded-2xl">
            {/* Initials when there is no photo, rather than a stock portrait
                of a stranger — and no <img src=""> either, which makes the
                browser refetch the whole page. */}
            {displayIdentityPhoto ? (
              <img
                src={displayIdentityPhoto}
                alt=""
                className="w-10 h-10 rounded-xl object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#173E7D] text-white flex items-center justify-center font-black text-sm shrink-0">
                {(displayIdentityName || '?').trim().charAt(0).toUpperCase()}
              </div>
            )}

            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-[#173E7D] truncate">
                {displayIdentityName}
              </p>

              <p className="text-[10px] text-gray-400 truncate">
                {user.email}
              </p>
            </div>

            <button
              onClick={handleLogout}
              className="text-gray-400 hover:text-red-500 transition-colors"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </div>
    );
  }

    return (
      <div className="flex flex-col h-full">
        <div className="p-8">
          <Logo size="md" onClick={onGoHome} />
        </div>

        <div className="flex-1 px-4 space-y-2 overflow-y-auto no-scrollbar">
          <SectionLabel>{t('main') || 'Principal'}</SectionLabel>
          <SidebarItem icon={LayoutDashboard} label={t('dashboard')} active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} />
          <SidebarItem icon={Briefcase} label={t('jobs')} active={activeTab === 'jobs'} onClick={() => setActiveTab('jobs')} />
          <SidebarItem icon={ClipboardList} label={t('myApplications')} active={activeTab === 'applications'} onClick={() => setActiveTab('applications')} />
          <SidebarItem icon={Bookmark} label={t('saved')} active={activeTab === 'saved'} onClick={() => setActiveTab('saved')} />
          
          <SectionLabel>{t('tools')}</SectionLabel>
          <SidebarItem icon={FileText} label={t('cvMaker')} active={activeTab === 'cv-maker'} onClick={() => setActiveTab('cv-maker')} />
          <SidebarItem icon={User} label={t('myProfile')} active={activeTab === 'profile'} onClick={() => setActiveTab('profile')} />
          
          <SectionLabel>{t('account')}</SectionLabel>
          <div className="relative">
            <SidebarItem icon={Bell} label={t('notifications')} active={activeTab === 'notifications'} onClick={() => setActiveTab('notifications')} />
            {notifications.filter(n => !n.is_read).length > 0 && (
              <span className="absolute top-3 right-4 w-2 h-2 bg-red-500 rounded-full border-2 border-white"></span>
            )}
          </div>
          <SidebarItem icon={Settings} label={t('settings')} active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} />
        </div>

        <div className="p-8 border-t border-gray-100">
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-red-500 hover:bg-red-50 transition-all font-bold text-sm"
          >
            <LogOut size={20} />
            {t('logout')}
          </button>
        </div>
      </div>
    );
  };

  /* The card itself now lives in components/JobOfferCard, shared with the
     home page — the two had drifted into near-copies of the same design. */
  const JobCard: React.FC<JobCardProps> = ({ job, isSaved, onToggleSave }) => (
    <JobOfferCard
      job={job as any}
      language={language === 'ar' ? 'ar' : 'fr'}
      onOpen={(j) => setSelectedJob(j as any)}
      onShare={(j) => shareJob(j as any)}
      isSaved={isSaved}
      onToggleSave={onToggleSave}
    />
  );

  // Profile State
  // Empty, not sample data. These defaults used to describe a fictional
  // "Ahmed Benali, Développeur Full Stack, Alger, +213 555 123 456", which
  // every real candidate saw on their own profile — and which the Save button
  // would have written to their record had they not noticed and corrected it.
  const [profileData, setProfileData] = useState({
    name: user?.displayName || '',
    email: user?.email || '',
    phone: '',
    wilaya: '',
    bio: '',
    jobTitle: '',
    location: '',
    resumeUrl: user?.resumeUrl || user?.resume_url || ''
  });

  // Locally overrides user.photoURL everywhere it's rendered once the
  // candidate uploads a new profile picture, without needing App.tsx to
  // expose a setUser callback down to this component.
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const displayPhotoURL = avatarUrl || user?.photoURL;

  const handleChangePhotoClick = () => {
    if (isDemo) {
      alert(lt(
        'Create an account to change your profile picture.',
        'Créez un compte pour changer votre photo de profil.',
        'أنشئ حسابًا لتغيير صورة ملفك الشخصي.'
      ));
      return;
    }
    avatarInputRef.current?.click();
  };

  /** Formats the avatar endpoint accepts, mirroring Cloudinary's allowed_formats. */
  const AVATAR_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
  // Matches the server's multer limit, which is itself set below the ~4.5MB
  // ceiling a Vercel function puts on a request body.
  const AVATAR_MAX_BYTES = 4 * 1024 * 1024;

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Cleared straight away so re-picking the same file still fires onChange —
    // otherwise a failed upload cannot be retried with that file.
    if (avatarInputRef.current) avatarInputRef.current.value = '';
    if (!file) return;

    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!file.type.startsWith('image/') || !AVATAR_EXTENSIONS.includes(extension)) {
      showToast(
        lt(
          'Choose a JPG, PNG, WEBP or GIF image.',
          'Choisissez une image JPG, PNG, WEBP ou GIF.',
          'اختر صورة بصيغة JPG أو PNG أو WEBP أو GIF.'
        ),
        'error'
      );
      return;
    }

    // Checked here as well as on the server: without it an oversized photo
    // came back as an opaque platform error with no usable message.
    if (file.size > AVATAR_MAX_BYTES) {
      showToast(
        lt(
          'Your photo must be under 4 MB.',
          'Votre photo doit faire moins de 4 Mo.',
          'يجب أن يقل حجم صورتك عن 4 ميغابايت.'
        ),
        'error'
      );
      return;
    }

    try {
      setUploadingAvatar(true);
      const url = await candidateProfileService.updateAvatar(file);
      if (url) setAvatarUrl(url);
      showToast(lt('Profile picture updated.', 'Photo de profil mise à jour.', 'تم تحديث صورة الملف الشخصي.'));
    } catch (error: any) {
      console.error('Error uploading avatar:', error);
      const message = error?.response?.data?.message || error?.message;
      showToast(
        lt(
          `Unable to update your profile picture.${message ? ` (${message})` : ''}`,
          `Impossible de mettre à jour la photo de profil.${message ? ` (${message})` : ''}`,
          `تعذر تحديث صورة الملف الشخصي.${message ? ` (${message})` : ''}`
        ),
        'error'
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  // CV Maker State
  const [cvModel, setCvModel] = useState('moderne');
  const [cvSection, setCvSection] = useState('info');
  /** The tab strip, so the active step can be scrolled into view on a phone. */
  const cvTabsRef = useRef<HTMLDivElement | null>(null);
  const [isSavingCV, setIsSavingCV] = useState(false);
  const [isLoadingCV, setIsLoadingCV] = useState(false);
  const [cvLastSavedAt, setCvLastSavedAt] = useState<string | null>(null);
  const [cvData, setCvData] = useState({
    name: user?.displayName || 'Votre nom',
    // Shown under the name in the generated CV. Falls back to the most recent
    // job title when left empty.
    title: '',
    email: user?.email || '',
    phone: '',
    address: '',
    linkedin: '',
    portfolio: '',
    summary: '',
    experiences: [
      { 
        company: lt('Example Tech', 'Exemple Tech', 'شركة مثال تيك'), 
        role: lt('Developer', 'Développeur', 'مطور'), 
        period: lt('2022 - Present', '2022 - Présent', '2022 - الحالي'), 
        desc: lt('Developing innovative web solutions.', 'Développement de solutions web innovantes.', 'تطوير حلول ويب مبتكرة.'),
        missions: ''
      }
    ],
    education: [
      { 
        school: lt('University of Algiers', 'Université d\'Alger', 'جامعة الجزائر'), 
        degree: lt('Master in Computer Science', 'Master en Informatique', 'ماستر في المعلوماتية'), 
        year: '2021' 
      }
    ],
    skills: ['React', 'TypeScript', 'Tailwind CSS', 'Node.js'],
    languages: [
      { name: language === 'ar' ? 'العربية' : 'Arabe', level: language === 'ar' ? 'أصلي' : 'Natif' },
      { name: 'Français', level: language === 'ar' ? 'بطلاقة' : 'Courant' },
      { name: 'Anglais', level: language === 'ar' ? 'متوسط' : 'Intermédiaire' }
    ]
  });

  /* The CV Maker's four steps, declared once.
   *
   * The tab strip, the step counter and the Précédent/Suivant buttons all
   * read this, so the order cannot drift between them.
   *
   * Skills and languages share a step: the languages editor renders inside
   * the skills section, so a separate tab would be a second door onto the
   * same fields. */
  const CV_STEPS = [
    { id: 'info', label: t('cv.personalInfo'), icon: User },
    { id: 'exp', label: t('cv.experience'), icon: Briefcase },
    { id: 'edu', label: t('cv.education'), icon: FileText },
    { id: 'skills', label: `${t('cv.skills')} & ${t('languages')}`, icon: BarChart3 },
  ];

  const cvStepIndex = Math.max(
    0,
    CV_STEPS.findIndex((s) => s.id === cvSection)
  );

  /** Whether a step has anything in it, for the tick on its tab. */
  const cvStepFilled = (id: string) => {
    if (id === 'info') return !!(cvData.name?.trim() && cvData.email?.trim());
    if (id === 'exp') return cvData.experiences.some((e: any) => e.company?.trim() || e.role?.trim());
    if (id === 'edu') return cvData.education.some((e: any) => e.school?.trim() || e.degree?.trim());
    if (id === 'skills') return cvData.skills.length > 0 || cvData.languages.length > 0;
    return false;
  };

  /**
   * Moves a step and brings the new tab into view.
   *
   * Without the scroll the tab strip can stay showing step 1 while step 3's
   * fields are on screen, which is exactly the confusion this is meant to
   * remove. Smooth unless the reader asked for less motion.
   */
  const goToCvStep = (index: number) => {
    const step = CV_STEPS[index];
    if (!step) return;
    setCvSection(step.id);

    requestAnimationFrame(() => {
      const tab = cvTabsRef.current?.querySelector<HTMLElement>(
        `[data-cv-step="${step.id}"]`
      );
      tab?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    });
  };

  // Reopen the CV Maker with whatever the candidate saved last time. Runs once
  // per signed-in candidate; demo accounts keep the sample CV. Fields absent
  // from an older save fall back to the current defaults, so adding a field to
  // the CV Maker later cannot break existing saves.
  useEffect(() => {
    if (!user || isDemo || user.role === 'employer') return;

    let cancelled = false;
    setIsLoadingCV(true);

    candidateProfileService
      .getCvBuilder()
      .then((saved) => {
        if (cancelled || !saved) return;
        setCvData((prev) => ({ ...prev, ...saved }));
        setCvLastSavedAt(null);
      })
      .catch((error) => {
        // Never block the CV Maker on a failed load — the candidate can still
        // build a CV from scratch and save it.
        console.error('Could not load saved CV:', error);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCV(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, isDemo]);

  const [candidatesByJob, setCandidatesByJob] = useState<any[]>([]);

  /* ------------------------------ annonce packs --------------------------- */

  // Defaults to the single posting, which is the plan the cards advertise.
  const [selectedPack, setSelectedPack] = useState<AnnoncePack>(ANNONCE_PACKS[0]);

  const [startingCheckout, setStartingCheckout] = useState(false);
  /** Bumped when a payment lands, so the invoice list refetches. */
  const [invoicesVersion, setInvoicesVersion] = useState(0);

  // "Commencer" on the Premium card scrolls here rather than opening checkout:
  // Premium is priced per pack, so sending someone straight to a card form
  // charged them for whatever pack happened to be selected — silently the
  // 1-annonce default — before they had chosen one.
  const buyPostingsRef = useRef<HTMLDivElement>(null);

  /* --------------------------- corporate enquiry -------------------------- */

  const [corporateOpen, setCorporateOpen] = useState(false);
  const [corporateSending, setCorporateSending] = useState(false);
  const [corporateSent, setCorporateSent] = useState(false);
  const [corporateForm, setCorporateForm] = useState({
    companyName: '', contactName: '', email: '', phone: '', teamSize: '', message: '',
  });

  const submitCorporateEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!corporateForm.companyName.trim() || !corporateForm.contactName.trim() || !corporateForm.email.trim()) {
      showToast(
        lt('Company, contact and email are required.', "L'entreprise, le contact et l'email sont requis.", 'الشركة وجهة الاتصال والبريد مطلوبة.'),
        'error'
      );
      return;
    }

    try {
      setCorporateSending(true);
      await sendCorporateEnquiry(corporateForm);
      setCorporateSent(true);
    } catch (error: any) {
      showToast(
        error?.response?.data?.message ||
          lt('Could not send your request.', "Impossible d'envoyer votre demande.", 'تعذر إرسال طلبك.'),
        'error'
      );
    } finally {
      setCorporateSending(false);
    }
  };

  /** Opens the enquiry form, pre-filled from the account where possible. */
  const openCorporateEnquiry = () => {
    setCorporateSent(false);
    setCorporateForm((prev) => ({
      ...prev,
      companyName: prev.companyName || companyForm.name || '',
      contactName: prev.contactName || user?.displayName || '',
      email: prev.email || user?.email || '',
      teamSize: prev.teamSize || companyForm.size || '',
    }));
    setCorporateOpen(true);
  };

  /* ---------------------------- company profile --------------------------- */

  const [company, setCompany] = useState<Company | null>(null);
  const [companyForm, setCompanyForm] = useState({
    name: '', industry: '', website: '', size: '', city: '', phone: '', description: '',
  });
  const [companyRole, setCompanyRole] = useState<string>('');
  const [postingQuota, setPostingQuota] = useState<PostingQuota | null>(null);

  /**
   * How a recruiter is shown across the dashboard.
   *
   * A recruiter is their company, not their login. The header, the welcome
   * line and the sidebar all read user.displayName and user.photoURL, which
   * for a recruiter is the signup email and a personal avatar — so a company
   * could set its name and upload its logo, have both saved correctly, and
   * still see "makerslabel01@gmail.com" everywhere. Falls back to the account
   * only while the company has not loaded or has no name yet.
   */
  const isRecruiterAccount = user?.role === 'employer';

  const displayIdentityName = isRecruiterAccount
    ? company?.name || companyForm.name || user?.displayName || user?.email || ''
    : user?.displayName || user?.email || '';

  const displayIdentityPhoto = isRecruiterAccount
    ? company?.logo?.url || displayPhotoURL || null
    : displayPhotoURL || null;
  /** Loads the company's real members and pending invitations. */
  const loadTeamMembers = async () => {
    setLoadingTeam(true);
    try {
      const team = await companyService.getMyTeam();
      setTeamMembers(team.members);
      setTeamInvitations(team.invitations);
      setCanManageTeam(team.canManageTeam);
    } catch (error) {
      // A company that cannot be resolved has no team to show. Left empty
      // rather than falling back to invented rows.
      console.error('Failed to load company members:', error);
      setTeamMembers([]);
      setTeamInvitations([]);
      setCanManageTeam(false);
    } finally {
      setLoadingTeam(false);
    }
  };

  useEffect(() => {
    if (!isDemo && user?.role === 'employer') loadTeamMembers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemo, user?.role]);

  const [loadingCompany, setLoadingCompany] = useState(false);
  const [savingCompany, setSavingCompany] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const applyCompany = (c: Company) => {
    setCompany(c);

    // The live plan wins over whatever the session was issued with.
    if (c?.plan && PLAN_TO_TIER[c.plan]) {
      setRecruiterTier(PLAN_TO_TIER[c.plan]);
    }
    setCompanyForm({
      name: c.name ?? '',
      industry: c.industry ?? '',
      website: c.website ?? '',
      size: c.size ?? '',
      city: c.city ?? '',
      phone: c.phone ?? '',
      description: c.description ?? '',
    });
  };

  const loadCompany = async () => {
    if (isDemo) return;
    try {
      setLoadingCompany(true);
      const { company: c, memberRole, quota } = await companyService.getMyCompany();
      setCompanyRole(memberRole);
      setPostingQuota(quota);
      applyCompany(c);
    } catch (error: any) {
      // A recruiter with no company yet is not an error worth shouting about.
      if (error?.response?.status !== 404) {
        console.error('Failed to load company:', error);
      }
    } finally {
      setLoadingCompany(false);
    }
  };

  const handleSaveCompany = async () => {
    if (isDemo) {
      showToast(lt('Saved (demo).', 'Enregistré (démo).', 'تم الحفظ (تجربة).'));
      return;
    }
    /* Every field, not just the name.
     *
     * A company profile is what a candidate reads before applying, and a
     * half-filled one — no sector, no size, no description — is what makes
     * an offer look abandoned. Listed by label so the message names what is
     * actually missing rather than saying "complete your profile". */
    const missingCompany = (
      [
        [lt('name', 'le nom', 'الاسم'), companyForm.name],
        [lt('industry', "le secteur", 'القطاع'), companyForm.industry],
        [lt('website', 'le site web', 'الموقع'), companyForm.website],
        [lt('size', "la taille", 'الحجم'), companyForm.size],
        [lt('city', 'la ville', 'المدينة'), companyForm.city],
        [lt('phone', 'le téléphone', 'الهاتف'), companyForm.phone],
        [lt('description', 'la description', 'الوصف'), companyForm.description],
      ] as const
    )
      .filter(([, value]) => !String(value ?? '').trim())
      .map(([label]) => label);

    if (missingCompany.length) {
      showToast(
        lt(
          `Please fill in: ${missingCompany.join(', ')}.`,
          `Merci de renseigner : ${missingCompany.join(', ')}.`,
          `يرجى ملء: ${missingCompany.join('، ')}.`
        ),
        'error'
      );
      return;
    }

    /* The logo too. It is uploaded separately — it is a file, not part of
       this form's payload — so it is checked against the saved company
       rather than against the form. */
    if (!company?.logo?.url) {
      showToast(
        lt(
          'Please add your company logo.',
          "Merci d'ajouter le logo de votre entreprise.",
          'يرجى إضافة شعار شركتك.'
        ),
        'error'
      );
      return;
    }

    try {
      setSavingCompany(true);
      applyCompany(await companyService.updateMyCompany(companyForm));
      showToast(lt('Company profile saved.', 'Profil entreprise enregistré.', 'تم حفظ ملف الشركة.'));
    } catch (error: any) {
      showToast(
        error?.response?.data?.message ||
          lt('Could not save.', "Impossible d'enregistrer.", 'تعذر الحفظ.'),
        'error'
      );
    } finally {
      setSavingCompany(false);
    }
  };

  const handleLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Cleared straight away so re-picking the same file still fires onChange.
    if (logoInputRef.current) logoInputRef.current.value = '';
    if (!file) return;

    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!file.type.startsWith('image/') || !AVATAR_EXTENSIONS.includes(extension)) {
      showToast(
        lt('Choose a JPG, PNG, WEBP or GIF image.', 'Choisissez une image JPG, PNG, WEBP ou GIF.', 'اختر صورة JPG أو PNG أو WEBP أو GIF.'),
        'error'
      );
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      showToast(
        lt('Your logo must be under 4 MB.', 'Votre logo doit faire moins de 4 Mo.', 'يجب أن يقل حجم الشعار عن 4 ميغابايت.'),
        'error'
      );
      return;
    }

    try {
      setUploadingLogo(true);
      applyCompany(await companyService.updateLogo(file));
      showToast(lt('Logo updated.', 'Logo mis à jour.', 'تم تحديث الشعار.'));
    } catch (error: any) {
      showToast(
        error?.response?.data?.message ||
          lt('Could not upload the logo.', "Impossible de téléverser le logo.", 'تعذر رفع الشعار.'),
        'error'
      );
    } finally {
      setUploadingLogo(false);
    }
  };

  // The candidate's own applications, for "Mes candidatures".
  const [myApplications, setMyApplications] = useState<
    import('../services/application.service').ApplicationRecord[]
  >([]);
  const [loadingMyApplications, setLoadingMyApplications] = useState(false);
  const [myApplicationsError, setMyApplicationsError] = useState<string | null>(null);

  const loadMyApplications = async () => {
    if (isDemo) {
      // A demo session has no real token, so the request would 401. Show the
      // empty state rather than a doomed call.
      setMyApplications([]);
      return;
    }
    try {
      setMyApplicationsError(null);
      setLoadingMyApplications(true);
      setMyApplications(await applicationService.getMyApplications());
    } catch (error: any) {
      console.error('Failed to load applications:', error);
      setMyApplicationsError(
        error?.response?.data?.message ||
          lt('Could not load your applications.', 'Impossible de charger vos candidatures.', 'تعذر تحميل ترشيحاتك.')
      );
    } finally {
      setLoadingMyApplications(false);
    }
  };

  /**
   * How an application's status reads to the candidate.
   *
   * Distinct from mapApplicationStatus, which labels the same enum for the
   * recruiter: "Nouveau" is meaningful to whoever received the application and
   * meaningless to whoever sent it.
   */
  const candidateStatusLabel = (status: string): { label: string; className: string } => {
    switch (status) {
      case 'REJECTED':
        return { label: lt('Not selected', 'Non retenue', 'غير مقبولة'), className: 'text-red-600 bg-red-50 border-red-100' };
      case 'HIRED':
        return { label: lt('Hired', 'Recruté(e)', 'تم التوظيف'), className: 'text-emerald-700 bg-emerald-50 border-emerald-100' };
      case 'ACCEPTED':
        return { label: lt('Accepted', 'Retenue', 'تم قبولها'), className: 'text-emerald-700 bg-emerald-50 border-emerald-100' };
      case 'INTERVIEW':
        return { label: lt('Interview', 'Entretien', 'مقابلة'), className: 'text-orange-600 bg-orange-50 border-orange-100' };
      case 'SHORTLISTED':
        return { label: lt('Shortlisted', 'Présélectionné(e)', 'مرشح مختار'), className: 'text-[#173E7D] bg-blue-50 border-blue-100' };
      case 'REVIEWING':
        return { label: lt('Under review', 'En cours d\'examen', 'قيد المراجعة'), className: 'text-blue-600 bg-blue-50 border-blue-100' };
      default:
        return { label: lt('Sent', 'Envoyée', 'تم الإرسال'), className: 'text-gray-600 bg-gray-50 border-gray-200' };
    }
  };

  /**
   * Everything the recruiter dashboard shows, derived from the applications
   * already loaded rather than fetched again.
   *
   * All of it used to be invented: 8 active offers, 145 applications, 42
   * AI-filtered, 6 hires, and four candidates named Ahmed Benali, Fatima Zohra
   * Kaci, Mohammed Saidi and Amina Bouzid with stock-photo avatars — identical
   * for every recruiter, including one with no jobs posted at all.
   */
  /* Declared here rather than beside its loader: the dashboard headline
     figures below are derived from these cards, and a block-scoped const
     cannot be read above its declaration. */
  const [postedJobs, setPostedJobs] = useState<import('../services/job.service').RecruiterJobCard[]>([]);

  const recruiterStats = useMemo(() => {
    /* Counted by the server on the jobs request, which arrives first.
     *
     * These four figures used to wait for every offer's applications to be
     * fetched separately — eight round trips on a seven-offer account — and
     * showed 0 until the last one landed. The offer cards already carry the
     * counts, so the headline is right as soon as the jobs arrive. */
    if (postedJobs.length > 0) {
      return {
        activeJobs: postedJobs.length,
        totalApplications: postedJobs.reduce((n, j) => n + (j.applicationsCount ?? 0), 0),
        aiFiltered: postedJobs.reduce((n, j) => n + (j.analysedCount ?? 0), 0),
        hired: postedJobs.reduce((n, j) => n + (j.hiredCount ?? 0), 0),
      };
    }

    // Fallback for the detailed views, which hold the applications anyway.
    const applications = candidatesByJob.flatMap((g: any) => g.candidates ?? []);

    return {
      activeJobs: candidatesByJob.length,
      totalApplications: applications.length,
      aiFiltered: applications.filter((c: any) => c.match !== null && c.match !== undefined)
        .length,
      hired: applications.filter((c: any) => c.status === 'Recruté').length,
    };
  }, [postedJobs, candidatesByJob]);

  /* True until the figures above are real. The tiles showed a confident "0"
     while loading, which is a number, not a blank — and a recruiter with
     offers reads it as "no candidates" rather than as "not loaded yet". */
  const statsLoading =
    loadingCandidates && postedJobs.length === 0 && candidatesByJob.length === 0;

  /** The most recent applications across every job, newest first. */
  const recentApplications = useMemo(
    () =>
      candidatesByJob
        .flatMap((g: any) =>
          (g.candidates ?? []).map((c: any) => ({ ...c, jobTitle: g.jobTitle }))
        )
        .sort(
          (a: any, b: any) =>
            new Date(b.appliedAt ?? 0).getTime() - new Date(a.appliedAt ?? 0).getTime()
        )
        .slice(0, 4),
    [candidatesByJob]
  );

  /** Open jobs with their real application counts, busiest first. */
  const activeJobSummaries = useMemo(
    () =>
      candidatesByJob
        .map((g: any) => ({
          jobId: g.jobId,
          title: g.jobTitle,
          applications: (g.candidates ?? []).length,
        }))
        .sort((a: any, b: any) => b.applications - a.applications)
        .slice(0, 5),
    [candidatesByJob]
  );

  /** How long ago, in the shape the dashboard already used ("Il y a 3h"). */
  const timeAgo = (iso?: string): string => {
    if (!iso) return '';
    const minutes = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return lt('just now', "à l'instant", 'الآن');
    if (minutes < 60) return lt(`${minutes}m ago`, `Il y a ${minutes} min`, `منذ ${minutes} د`);
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return lt(`${hours}h ago`, `Il y a ${hours}h`, `منذ ${hours} س`);
    const days = Math.floor(hours / 24);
    return lt(`${days}d ago`, `Il y a ${days}j`, `منذ ${days} ي`);
  };

  /**
   * Rows for the recruiter's CV Directory, derived from the applications
   * already loaded rather than fetched again — one source of truth for who has
   * applied, so the directory cannot drift from the candidates list.
   *
   * Deduplicated by candidate: someone who applied to three of this recruiter's
   * jobs is one person in a directory, listed once at their best AI score.
   *
   * Declared here, below candidatesByJob, and not beside the other list state
   * further up: a useMemo reading a const declared later in the component body
   * hits the temporal dead zone and throws on first render.
   */
  const candidateList = useMemo(() => {
    const byCandidate = new Map<string, any>();

    for (const group of candidatesByJob) {
      for (const c of group.candidates ?? []) {
        // The CandidateProfile id — what GET /candidates/:id/cv-file expects.
        // c.id is the application id and would 404.
        const key = c.candidateId;
        if (!key) continue;

        const row = {
          id: key,
          fullName: c.name || c.email,
          email: c.email,
          phone: c.phone ?? '',
          position: c.role || group.jobTitle || '',
          experience: c.yearsExperience ?? 0,
          location: c.location ?? '',
          aiScore: c.match ?? 0,
          quizScore: c.quizScore,
          oralPresentationScore: c.oralPresentationScore,
          isPreselected: c.isPreselected ?? false,
          createdAt: c.appliedAt ?? new Date().toISOString(),
          // Every offer this person applied to, not just the one that won the
          // dedupe below: someone who applied to three offers should be found
          // by filtering on any of the three.
          jobIds: group.jobId ? [group.jobId] : [],
          jobTitles: group.jobTitle ? [group.jobTitle] : [],
          sectors: group.jobSector ? [group.jobSector] : [],
        };

        const existing = byCandidate.get(key);
        if (!existing) {
          byCandidate.set(key, row);
          continue;
        }

        // The highest-scoring application supplies the displayed details; the
        // offers and sectors accumulate across all of them.
        const merged = row.aiScore > existing.aiScore ? { ...row } : { ...existing };
        merged.jobIds = [...new Set([...existing.jobIds, ...row.jobIds])];
        merged.jobTitles = [...new Set([...existing.jobTitles, ...row.jobTitles])];
        merged.sectors = [...new Set([...existing.sectors, ...row.sectors])];
        byCandidate.set(key, merged);
      }
    }

    return [...byCandidate.values()];
  }, [candidatesByJob]);

  /* The CV directory, loaded from its own endpoint.
   *
   * It used to be derived from candidateList above, which the browser builds
   * by fetching the recruiter's offers and then their applicants one request
   * per offer — fifty offers meant fifty-one requests before the screen could
   * draw. Searching it happened here too, with String.includes, so it could
   * not see accents and never looked at a candidate's skills.
   *
   * The term is held here rather than inside CVDirectory because the server
   * is what matches it now. */
  const [cvSearch, setCvSearch] = useState('');
  const [cvRows, setCvRows] = useState<any[]>([]);
  const [cvTotalAll, setCvTotalAll] = useState(0);
  const [loadingCvDirectory, setLoadingCvDirectory] = useState(false);

  const loadCvDirectory = React.useCallback(
    async (term: string) => {
      try {
        setLoadingCvDirectory(true);
        const page = await cvDirectoryService.search({
          q: term.trim() || undefined,
          // The screen derives its filter dropdowns and its own 10-per-page
          // paging from the set it holds, so it is given the whole thing
          // rather than a page the dropdowns would then be narrowed to.
          perPage: 200,
        });
        setCvRows(page.candidates);
        setCvTotalAll(page.totalAll);
      } catch (error) {
        console.error('Failed to load the CV directory:', error);
        setCvRows([]);
        setCvTotalAll(0);
      } finally {
        setLoadingCvDirectory(false);
      }
    },
    []
  );

  /* Debounced, because this now runs as the recruiter types rather than over
     an array already in memory. */
  useEffect(() => {
    if (user?.role !== 'employer' || !access.repertoireCv) return;

    const timer = setTimeout(
      () => loadCvDirectory(cvSearch),
      cvSearch.trim() ? 350 : 0
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cvSearch, user?.role, access.repertoireCv]);

  const [selectedCandidateCV, setSelectedCandidateCV] = useState<any>(null);

  // --- Real CV behind the recruiter's candidate viewer --------------------
  // The viewer used to render a hardcoded summary, experience list, skill set
  // and language list, so every candidate looked identical. It now loads the
  // candidate's actual CV document and renders it through the same CVDocument
  // component the candidate sees.
  const emptyCvDocument: CVDocumentData = {
    name: '',
    experiences: [],
    education: [],
    skills: [],
    languages: [],
  };
  const [candidateCvDoc, setCandidateCvDoc] = useState<CVDocumentData | null>(null);
  const [candidateCvPhoto, setCandidateCvPhoto] = useState<string | null>(null);
  const [candidateCvHasBuilt, setCandidateCvHasBuilt] = useState(true);
  const [candidateCvLoading, setCandidateCvLoading] = useState(false);
  const [candidateCvError, setCandidateCvError] = useState<string | null>(null);

  useEffect(() => {
    // The candidate's CandidateProfile id — what the CV endpoint is keyed on.
    const candidateId =
      selectedCandidateCV?.candidateId ??
      selectedCandidateCV?.candidateProfileId ??
      selectedCandidateCV?.id;

    if (!selectedCandidateCV) {
      setCandidateCvDoc(null);
      setCandidateCvError(null);
      return;
    }

    if (isDemo || !candidateId) {
      // Demo sessions have no backend candidate to read; show whatever the
      // demo row already carries rather than an error.
      setCandidateCvDoc({
        ...emptyCvDocument,
        name: selectedCandidateCV.name ?? '',
        title: selectedCandidateCV.role ?? '',
        email: selectedCandidateCV.email ?? '',
        phone: selectedCandidateCV.phone ?? '',
        address: selectedCandidateCV.location ?? '',
      });
      setCandidateCvPhoto(selectedCandidateCV.avatar ?? null);
      setCandidateCvHasBuilt(true);
      return;
    }

    let cancelled = false;
    setCandidateCvLoading(true);
    setCandidateCvError(null);

    candidateProfileService
      .getCandidateCvDocument(candidateId)
      .then((res) => {
        if (cancelled) return;
        setCandidateCvDoc(res.document as CVDocumentData);
        setCandidateCvPhoto(res.photoUrl);
        setCandidateCvHasBuilt(res.hasBuiltCv);
      })
      .catch((err) => {
        console.error('Could not load candidate CV:', err);
        if (!cancelled) {
          setCandidateCvError(
            err?.response?.data?.message ||
              lt('Could not load this CV.', 'Impossible de charger ce CV.', 'تعذر تحميل هذه السيرة.')
          );
        }
      })
      .finally(() => {
        if (!cancelled) setCandidateCvLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedCandidateCV, isDemo]);
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  // Separate from `selectedJob` above on purpose: `selectedJob` drives the
  // candidate-facing job-details modal (expects full listing fields like
  // requirements/benefits/salary). The recruiter's own posted-job objects
  // (from postedJobs) don't have that shape, so "Gérer" must not reuse
  // `selectedJob` — doing so crashed the page (selectedJob.requirements
  // was undefined).
  const [selectedManagedJob, setSelectedManagedJob] = useState<any | null>(null);
  const [savedJobs, setSavedJobs] = useState<string[]>([]);

  const loadPostedJobs = async () => {
    try {
      const jobs = await jobService.getRecruiterJobs();
      setPostedJobs(jobs);
    } catch (error) {
      console.error('Failed to load recruiter jobs:', error);
      setPostedJobs([]);
    }
  };

  useEffect(() => {
    if (!isDemo && user?.role === 'employer') {
      loadPostedJobs();
    }
  }, [isDemo, user?.role]);

  // Display-label (French UI) -> backend enum maps. See prisma/schema.prisma.
  const JOB_TYPE_MAP: Record<string, string> = {
    'Temps plein': 'FULL_TIME',
    'CDI': 'FULL_TIME',
    'Temps partiel': 'PART_TIME',
    'Freelance': 'FREELANCE',
    'Stage': 'INTERNSHIP',
    'CDD': 'CONTRACT',
  };
  const EXPERIENCE_MAP: Record<string, string> = {
    'Débutant (0-2 ans)': 'JUNIOR',
    'Confirmé (3-5 ans)': 'MID',
    'Senior (5-10 ans)': 'SENIOR',
    'Expert (10+ ans)': 'LEAD',
  };

  // Backend enum -> French label, for pre-filling the edit form's selects.
  // Not simply the inverse of the maps above: both 'Temps plein' and 'CDI'
  // encode to FULL_TIME, so decoding has to pick one canonical label.
  const JOB_TYPE_LABEL: Record<string, string> = {
    FULL_TIME: 'CDI',
    PART_TIME: 'Temps partiel',
    FREELANCE: 'Freelance',
    INTERNSHIP: 'Stage',
    CONTRACT: 'CDD',
    TEMPORARY: 'CDD',
  };
  const EXPERIENCE_LABEL: Record<string, string> = {
    INTERN: 'Débutant (0-2 ans)',
    JUNIOR: 'Débutant (0-2 ans)',
    MID: 'Confirmé (3-5 ans)',
    SENIOR: 'Senior (5-10 ans)',
    LEAD: 'Expert (10+ ans)',
    MANAGER: 'Expert (10+ ans)',
  };

  // --- Editing an existing job offer -------------------------------------
  // The recruiter's job cards (postedJobs) only carry summary fields, so
  // opening the editor fetches the full record via GET /jobs/:id first.
  const [editingJobId, setEditingJobId] = useState<string | null>(null);
  const [isLoadingEditJob, setIsLoadingEditJob] = useState(false);
  const [isSavingJob, setIsSavingJob] = useState(false);
  const [editJobData, setEditJobData] = useState({
    title: '',
    descriptionDoc: emptyRichDoc(),
    wilaya: 'Alger',
    type: 'CDI',
    experience: 'Confirmé (3-5 ans)',
    status: 'PUBLISHED',
  });

  const openEditJob = async (jobId: string) => {
    setEditingJobId(jobId);
    setIsLoadingEditJob(true);
    try {
      const job = await jobService.getJob(jobId);
      setEditJobData({
        title: job.title || '',
        /* An offer written before the editor existed opens as a document
           built from its plain text — paragraphs, and the dashes the
           recruiter typed as bullets kept as bullets. Editing an old offer
           must not mean retyping it. */
        descriptionDoc: isRichDoc(job.descriptionRich)
          ? job.descriptionRich
          : plainTextToRichDoc(job.description || ''),
        wilaya: job.wilaya || job.location || 'Alger',
        type: JOB_TYPE_LABEL[job.type] || 'CDI',
        experience: EXPERIENCE_LABEL[job.experienceLevel || ''] || 'Confirmé (3-5 ans)',
        status: job.status || 'PUBLISHED',
      });
    } catch (error: any) {
      console.error('Failed to load job for editing:', error);
      showToast(
        lt('Could not load this offer.', "Impossible de charger cette offre.", 'تعذر تحميل هذا العرض.'),
        'error'
      );
      setEditingJobId(null);
    } finally {
      setIsLoadingEditJob(false);
    }
  };

  const handleUpdateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingJobId) return;
    const descriptionText = richDocToPlainText(editJobData.descriptionDoc).trim();

    if (!editJobData.title.trim() || !descriptionText) {
      showToast(
        lt(
          'Please fill in all required fields.',
          'Veuillez remplir tous les champs obligatoires.',
          'يرجى ملء جميع الحقول المطلوبة.'
        ),
        'error'
      );
      return;
    }

    setIsSavingJob(true);
    try {
      await jobService.updateJob(editingJobId, {
        title: editJobData.title,
        description: descriptionText,
        descriptionRich: editJobData.descriptionDoc,
        location: editJobData.wilaya,
        wilaya: editJobData.wilaya,
        type: (JOB_TYPE_MAP[editJobData.type] || 'FULL_TIME') as any,
        experienceLevel: (EXPERIENCE_MAP[editJobData.experience] || 'MID') as any,
        status: editJobData.status,
      });
      await loadPostedJobs();
      setEditingJobId(null);
      showToast(
        lt('Offer updated successfully!', 'Offre mise à jour avec succès !', 'تم تحديث العرض بنجاح!')
      );
    } catch (error: any) {
      console.error('Failed to update job:', error);
      const message = error?.response?.data?.message || error.message;
      showToast(lt(`Error: ${message}`, `Erreur: ${message}`, `خطأ: ${message}`), 'error');
    } finally {
      setIsSavingJob(false);
    }
  };

  /* The real sectors, so the posting form offers what the database actually
   * has. The form used to list six hardcoded labels that matched none of the
   * eight JobCategory rows, and sent none of them — every offer was stored
   * with no sector at all, which is why filtering by one found nothing. */
  const [sectors, setSectors] = useState<JobCategory[]>([]);

  useEffect(() => {
    categoryService
      .getCategories()
      .then(setSectors)
      .catch((e) => console.error('Failed to load sectors:', e));
  }, []);

  const [newJobData, setNewJobData] = useState({
    title: '',
    /** A JobCategory id. Empty until the sectors load or the recruiter picks. */
    sector: '',
    wilaya: 'Alger',
    type: 'CDI',
    experience: 'Confirmé (3-5 ans)',
    /* The description is a document now, not a string. The plain text the
       API also needs is derived from it at submit time rather than tracked
       alongside, so the two can never drift apart. */
    descriptionDoc: emptyRichDoc(),
    requirements: '',
    benefits: '',
    deadline: ''
  });

  const handlePostJob = async (e: React.FormEvent) => {
    e.preventDefault();

    // Demo sessions carry no JWT, so posting would fail at `protect` with an
    // opaque "Not authorized to access this route". Say so plainly instead.
    if (isDemo || !user) {
      showToast(
        lt(
          'Demo mode: sign in with a recruiter account to publish a real offer.',
          'Mode démo : connectez-vous avec un compte recruteur pour publier une vraie offre.',
          'وضع التجربة: سجّل الدخول بحساب موظِّف لنشر عرض حقيقي.'
        ),
        'error'
      );
      return;
    }

    // The sector is marked required on the form and nothing checked it, so
    // every offer so far was stored without one. The CV directory filters on
    // it, so an offer with no sector is invisible to that filter.
    const descriptionText = richDocToPlainText(newJobData.descriptionDoc).trim();

    if (!newJobData.title || !descriptionText || !newJobData.sector) {
      alert(language === 'ar' ? 'يرجى ملء جميع الحقول المطلوبة.' : 'Veuillez remplir tous les champs obligatoires.');
      return;
    }

    try {
      await jobService.createJob({
        title: newJobData.title,
        // Both: the server derives the plain text from the document and
        // ignores this, but an older build of the API would not.
        description: descriptionText,
        descriptionRich: newJobData.descriptionDoc,
        location: newJobData.wilaya,
        wilaya: newJobData.wilaya,
        type: (JOB_TYPE_MAP[newJobData.type] || 'FULL_TIME') as any,
        experienceLevel: (EXPERIENCE_MAP[newJobData.experience] || 'MID') as any,
        categoryId: newJobData.sector || undefined,
      });

      await loadPostedJobs();

      setNewJobData({
        title: '',
        sector: '',
        type: 'CDI',
        description: '',
        requirements: '',
        benefits: '',
        deadline: '',
        wilaya: 'Alger',
        experience: 'Confirmé (3-5 ans)'
      } as any);

      showToast(
        lt(
          'Your job offer has been published successfully!',
          'Votre offre a été publiée avec succès !',
          'تم نشر عرضك بنجاح!'
        )
      );
      setActiveTab('manage-jobs');
    } catch (error: any) {
      console.error('Error posting job:', error);
      const message = error?.response?.data?.message || error.message;
      showToast(lt(`Error: ${message}`, `Erreur: ${message}`, `خطأ: ${message}`), 'error');
    }
  };
  const cvPreviewRef = useRef<HTMLDivElement>(null);
  /**
   * Hands out the same /jobs/<id> link the home page does, through the same
   * helper — so an offer shared from the dashboard and one shared from the
   * public page are the same address.
   */
  const shareJob = async (job: { id: string; title?: string; company?: string }) => {
    const outcome = await shareJobLink(job, {
      title: "Dar L'emploi",
      copyPrompt: lt('Copy the link', 'Copiez le lien', 'انسخ الرابط'),
    });

    // Only a copy needs saying; a dismissed share sheet is not news.
    if (outcome === 'copied') {
      showToast(lt('Link copied', 'Lien copié', 'تم نسخ الرابط'));
    }
  };

  /* The profile details still missing after an application, if any. Null
   * means nothing to ask for — see CompleteProfilePrompt. */
  const [profileGap, setProfileGap] = useState<{
    jobTitle: string | null;
    initial: ProfileGapFields;
  } | null>(null);

  /**
   * Which of the deferred fields the candidate has not given yet.
   *
   * Returns null when there is nothing to ask — all three are present, or the
   * profile could not be read, and a prompt we are not sure about is worse
   * than none.
   */
  const missingProfileFields = async () => {
    try {
      const me = await candidateProfileService.getMyProfile();
      const profile = me?.candidateProfile ?? {};
      const initial: ProfileGapFields = {
        // A marketplace signup has no phone on file: /freelance asks for a
        // name and an email, and proves the number through its verified badge.
        // Somebody who then applies to a job needs one, so it is asked here.
        phone: profile.phone ?? '',
        wilaya: profile.wilaya ?? '',
        city: profile.city ?? '',
        currentJobTitle: profile.currentJobTitle ?? '',
      };
      return Object.values(initial).some((v) => !String(v).trim()) ? initial : null;
    } catch {
      return null;
    }
  };

  const handleApplyToJob = async (jobId: string) => {
    if (!user) {
      alert(language === 'ar' ? 'يرجى تسجيل الدخول للتقديم.' : 'Veuillez vous connecter pour postuler.');
      return;
    }

    try {
      const appliedTo = postedJobs.find((j) => j.id === jobId)?.title ?? selectedJob?.title ?? null;
      await applicationService.applyToJob(jobId);

      /* The rest of the profile, now that the application has gone.
       *
       * Wilaya, city and job title are no longer asked for at registration —
       * five fields between an advert and an account is where that traffic
       * was lost — so they are collected here, at the moment the candidate is
       * most willing to answer. Same prompt as the landing page uses, because
       * an application sent from either place leaves the same gap.
       *
       * The prompt carries its own confirmation, so the alert is only for the
       * case where there is nothing left to ask.
       */
      const missing = await missingProfileFields();
      if (missing) {
        setProfileGap({ jobTitle: appliedTo, initial: missing });
      } else {
        alert(language === 'ar' ? 'تم إرسال طلبك بنجاح!' : 'Votre candidature a été envoyée avec succès !');
      }
    } catch (error: any) {
      console.error('Error applying to job:', error);
      const message = error?.response?.data?.message || error.message;

      /* A Corporate employer requires the quiz before it will take an
         application. Send the candidate to it rather than leaving them with
         a sentence and no way to act on it. */
      if (error?.response?.data?.code === 'QUIZ_REQUIRED') {
        alert(
          lt(
            `${message}\n\nYou will be taken to the quiz now.`,
            `${message}\n\nVous allez être dirigé vers le quiz.`,
            `${message}\n\nسيتم توجيهك إلى الاختبار الآن.`
          )
        );
        setShowApplyConfirmation(false);
        setSelectedJob(null);
        setActiveTab('ai-quiz');
        return;
      }

      /* No CV on the profile. Same treatment as the quiz: the message
         already says where the button is, so open the page that has it
         rather than leave them to find it. Shown unprefixed — it is an
         instruction in three languages, and "Erreur :" in one of them in
         front of it reads as a failure rather than a next step. */
      if (error?.response?.data?.code === 'CV_REQUIRED') {
        alert(message);
        setShowApplyConfirmation(false);
        setSelectedJob(null);
        setActiveTab('profile');
        return;
      }

      alert(lt(`Error: ${message}`, `Erreur: ${message}`, `خطأ: ${message}`));
    }
  };

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedWilaya, setSelectedWilaya] = useState('');
  const [selectedType, setSelectedType] = useState('');
  const [selectedSector, setSelectedSector] = useState('');

  // NOTE: there is no backend endpoint for saved jobs yet (the SavedJob
  // Prisma model exists but has no controller/route). This keeps saves
  // in-memory for the session rather than writing to the old, disconnected
  // Firestore 'saved_jobs' collection. Persisting across sessions/devices
  // needs a real backend endpoint.
  const toggleSaveJob = (id: string) => {
    setSavedJobs((prev) =>
      prev.includes(id) ? prev.filter((j) => j !== id) : [...prev, id]
    );
  };


  // Maps the backend JobType enum to the localized label used by the
  // job-type filter dropdown (best-effort -- the backend has 6 enum
  // values, the filter UI has 5 French/Arabic labels).
  const mapJobType = (type: string): string => {
    const map: Record<string, [string, string]> = {
      FULL_TIME: ['CDI', 'دوام كامل'],
      CONTRACT: ['CDD', 'عقد محدد المدة'],
      TEMPORARY: ['CDD', 'عقد محدد المدة'],
      PART_TIME: ['CDI', 'دوام كامل'],
      INTERNSHIP: ['Stage', 'تدريب'],
      FREELANCE: ['Freelance', 'عمل حر'],
    };
    const [fr, ar] = map[type] || [type, type];
    return language === 'ar' ? ar : fr;
  };

  const mapBackendJobToFrontend = (job: any): Job => ({
    id: job.id,
    title: job.title,
    company: job.company?.name || '',
    location: job.location,
    type: mapJobType(job.type),
    remote: job.remote
      ? (language === 'ar' ? 'عن بعد' : 'Télétravail')
      : (language === 'ar' ? 'في الموقع' : 'Sur site'),
    salary: job.salaryMin
      ? `${Math.round(job.salaryMin / 1000)}k${job.salaryMax ? ` - ${Math.round(job.salaryMax / 1000)}k` : ''} ${job.currency || 'DZD'}`
      : (language === 'ar' ? 'غير محدد' : 'Non précisé'),
    salaryMin: job.salaryMin || 0,
    description: job.description,
    descriptionRich: job.descriptionRich,
    requirements: [],
    benefits: [],
    logo: job.company?.logo?.url || 'https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&q=80&w=200',
    sector: job.category?.name || '',
    // Carried through so the details dialog can show the seniority asked
    // for. It was fetched and then dropped here, which is why the dialog
    // never mentioned it.
    experienceLevel: job.experienceLevel ?? null,
    publishedAt: job.publishedAt ?? job.createdAt ?? null,
  });

  const [realJobs, setRealJobs] = useState<Job[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  /** Total across every page, and whether the spelling was corrected. */
  const [jobsTotal, setJobsTotal] = useState(0);
  const [jobsCorrected, setJobsCorrected] = useState(false);

  /* Searching happens on the server.
   *
   * This used to fetch every published offer and filter it here with
   * String.includes, which could not see accents — "developpeur" found
   * nothing against "Développeur" — never looked past the title and the
   * company name, and grew heavier with every offer posted.
   *
   * Debounced, because it now runs as the reader types rather than over an
   * array already in memory. 350ms is below the point where typing feels
   * laggy and well above one request per character.
   */
  useEffect(() => {
    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        setLoadingJobs(true);
        const page = await jobService.searchJobs({
          q: searchQuery.trim() || undefined,
          wilaya: selectedWilaya || undefined,
          type: (selectedType as any) || undefined,
          perPage: 60,
        });

        if (cancelled) return;
        setRealJobs(page.jobs.map(mapBackendJobToFrontend));
        setJobsTotal(page.total);
        setJobsCorrected(page.didYouMean);
      } catch (error) {
        console.error('Failed to load jobs:', error);
        if (!cancelled) {
          setRealJobs([]);
          setJobsTotal(0);
          setJobsCorrected(false);
        }
      } finally {
        if (!cancelled) setLoadingJobs(false);
      }
    }, searchQuery.trim() ? 350 : 0);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language, searchQuery, selectedWilaya, selectedType]);

  const handleLogout = async () => {
    try {
      if (onLogout) {
        onLogout();
      } else {
        localStorage.removeItem('token');
        onGoHome();
      }
    } catch (error) {
      console.error("Error signing out:", error);
    }
  };

  const handleSaveProfile = async () => {
    if (!user) return;

    if (isDemo) {
      alert(lt('Profile updated successfully (Demo)!', 'Profil mis à jour avec succès (Démo) !', 'تم تحديث الملف الشخصي بنجاح (تجربة)!'));
      return;
    }

    try {
      const [firstName, ...rest] = (profileData.name || '').trim().split(' ');
      const lastName = rest.join(' ');

      await candidateProfileService.updateProfile({
        firstName: firstName || undefined,
        lastName: lastName || undefined,
        phone: profileData.phone,
        wilaya: profileData.wilaya,
        city: profileData.location,
        bio: profileData.bio,
        currentJobTitle: profileData.jobTitle,
      });

      alert(language === 'ar' ? 'تم تحديث الملف الشخصي بنجاح!' : 'Profil mis à jour avec succès !');
    } catch (error: any) {
      console.error("Error saving profile:", error);
      const message = error?.response?.data?.message;
      alert(
        language === 'ar'
          ? `خطأ أثناء تحديث الملف الشخصي.${message ? ` (${message})` : ''}`
          : `Erreur lors de la mise à jour du profil.${message ? ` (${message})` : ''}`
      );
    }
  };

  // Saves the CV Maker document to our own backend (CandidateProfile.
  // cvBuilderData). Previously this wrote to a Supabase `cvs` table belonging
  // to a different, legacy project, so nothing the candidate typed actually
  // came back when they returned.
  const handleSaveCV = async () => {
    if (!user || isDemo) {
      showToast(
        lt(
          'Sign in to save your CV.',
          'Connectez-vous pour sauvegarder votre CV.',
          'سجّل الدخول لحفظ سيرتك الذاتية.'
        ),
        'error'
      );
      return;
    }

    setIsSavingCV(true);
    try {
      const updatedAt = await candidateProfileService.saveCvBuilder(cvData);
      setCvLastSavedAt(updatedAt);
      showToast(
        lt('CV saved successfully!', 'CV sauvegardé avec succès !', 'تم حفظ السيرة الذاتية بنجاح!')
      );
    } catch (error: any) {
      console.error('Error saving CV:', error);
      const message = error?.response?.data?.message || error.message;
      showToast(
        lt(
          `Could not save your CV: ${message}`,
          `Impossible de sauvegarder le CV : ${message}`,
          `تعذر حفظ السيرة الذاتية: ${message}`
        ),
        'error'
      );
    } finally {
      setIsSavingCV(false);
    }
  };
  const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
  const [isGeneratingEmployerPDF, setIsGeneratingEmployerPDF] = useState(false);

function handlePrintCVElement(id: string): Promise<void> {
    return new Promise((resolve) => {
      const printContent = document.getElementById(id);
      if (!printContent) {
        alert(language === 'ar' ? 'حدث خطأ: لم يتم العثور على نموذج السيرة الذاتية.' : 'Erreur: Conteneur de CV non trouvé.');
        resolve();
        return;
      }
      
      const iframe = document.createElement('iframe');
      iframe.style.position = 'absolute';
      iframe.style.width = '0px';
      iframe.style.height = '0px';
      iframe.style.border = 'none';
      document.body.appendChild(iframe);
      
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        
        // Clone all style elements and stylesheet links on the main page with absolute URLs to ensure style fidelity
        const parentStyles = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
          .map(el => {
            const outer = el.outerHTML;
            if (el.tagName.toLowerCase() === 'link') {
              const href = el.getAttribute('href');
              if (href && !href.startsWith('http')) {
                try {
                  const absUrl = new URL(href, window.location.href).href;
                  return `<link rel="stylesheet" href="${absUrl}">`;
                } catch (e) {
                  return `<link rel="stylesheet" href="${window.location.origin}${href}">`;
                }
              }
            }
            return outer;
          })
          .join('\n');
        
        const isRtlLang = language === 'ar';
        
        doc.write(`
          <!DOCTYPE html>
          <html dir="${isRtlLang ? 'rtl' : 'ltr'}" lang="${language}">
            <head>
              <title>${language === 'ar' ? 'السيرة الذاتية' : 'Curriculum Vitae'}</title>
              ${parentStyles}
              <style>
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;900&display=swap');
                * {
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                body {
                  font-family: 'Inter', sans-serif;
                  background: white;
                  color: black;
                  padding: 10px;
                  margin: 0;
                  box-sizing: border-box;
                }
                .pdf-export {
                  width: 100% !important;
                  max-width: 100% !important;
                  min-width: 100% !important;
                }
                @media print {
                  @page {
                    size: A4;
                    margin: 8mm;
                  }
                  body {
                    background: white;
                  }
                  .no-print { display: none !important; }
                }
              </style>
            </head>
            <body>
              <div class="${printContent.className} pdf-export" style="box-shadow: none !important; border: none !important; border-radius: 0 !important; max-width: 100% !important; margin: 0 !important;">
                ${printContent.innerHTML}
              </div>
              <script>
                const hideElements = () => {
                  const items = document.querySelectorAll('button, .no-print');
                  items.forEach(el => el.style.setProperty('display', 'none', 'important'));
                };
                
                window.onload = function() {
                  hideElements();
                  setTimeout(() => {
                    window.focus();
                    window.print();
                    setTimeout(() => {
                      window.frameElement.remove();
                    }, 1000);
                  }, 500);
                };
              </script>
            </body>
          </html>
        `);
        doc.close();
      }
      resolve();
    });
  }  
async function generatePDFDirectly(elementId: string, filename: string): Promise<void> {
    const originalElement = document.getElementById(elementId);
    if (!originalElement) {
      alert(language === 'ar' ? 'حدث خطأ: لم يتم العثور على نموذج السيرة الذاتية.' : 'Erreur: Conteneur de CV non trouvé.');
      return;
    }

    const tryBuildPDF = async (withImages: boolean): Promise<boolean> => {
      // 1. Clone the element to perform mutations without affecting the screen rendering
      const clone = originalElement.cloneNode(true) as HTMLElement;
      
      // 2. Wrap and paint with physical viewport coordinates to force stylesheet layout evaluation
      clone.style.position = 'fixed';
      clone.style.top = '0';
      clone.style.left = '0';
      clone.style.width = '1024px'; // Set standard fixed width for rendering pixel accuracy
      clone.style.height = 'auto';
      clone.style.maxHeight = 'none';
      clone.style.overflow = 'visible';
      clone.style.zIndex = '-9999';
      clone.style.opacity = '0.99'; // fully rendered by Chrome/Webkit paint engines
      clone.style.boxShadow = 'none';
      
      // 3. Force multi-column styling using the override utilities
      clone.classList.add('pdf-export');
      
      const cleanConstraints = (el: HTMLElement) => {
        // Inline styles
        el.style.maxHeight = 'none';
        el.style.overflow = 'visible';
        el.style.boxShadow = 'none';
        
        // Remove interactive elements and scroll elements
        if (el.classList) {
          el.classList.remove('overflow-y-auto');
          el.classList.remove('max-h-[90vh]');
          el.classList.remove('max-h-[85vh]');
          el.classList.remove('max-h-[80vh]');
          el.classList.remove('shadow-2xl');
        }

        // Inline OKLCH styles or CSS variables override
        if (el.style) {
          if (el.style.color && el.style.color.includes('oklch')) {
            el.style.color = '#173E7D';
          }
          if (el.style.backgroundColor && el.style.backgroundColor.includes('oklch')) {
            el.style.backgroundColor = '#ffffff';
          }
          if (el.style.borderColor && el.style.borderColor.includes('oklch')) {
            el.style.borderColor = '#e5e7eb';
          }
        }

        // Handle image removals or crossorigin
        if (el instanceof HTMLImageElement) {
          if (!withImages) {
            // Replace the image element with a friendly fallback user initials container
            const placeholder = document.createElement('div');
            placeholder.className = "w-full h-full bg-blue-100 flex items-center justify-center text-blue-800 font-bold text-3xl rounded-[3rem]";
            placeholder.innerText = cvData.name ? cvData.name.charAt(0).toUpperCase() : 'CV';
            el.replaceWith(placeholder);
          } else {
            el.crossOrigin = 'anonymous';
            // Force re-trigger request with CORS rules
            const src = el.src;
            el.src = '';
            el.src = src;
          }
        }
        
        for (const child of Array.from(el.children)) {
          cleanConstraints(child as HTMLElement);
        }
      };
      
      cleanConstraints(clone);
      document.body.appendChild(clone);

      // Temporary monkey-patch for computed styles to handle OKLCH colors for html2canvas
      const originalGetComputedStyle = window.getComputedStyle;
      window.getComputedStyle = function(el, pseudoElt) {
        const style = originalGetComputedStyle(el, pseudoElt);
        return new Proxy(style, {
          get(target, prop) {
            if (prop === 'getPropertyValue') {
              return (name: string) => {
                const value = target.getPropertyValue(name);
                if (typeof value === 'string' && value.includes('oklch')) {
                  if (name.includes('background')) return '#ffffff';
                  if (name.includes('border')) return '#e5e7eb';
                  return '#173E7D';
                }
                return value;
              };
            }
            const value = Reflect.get(target, prop);
            
            // CRITICAL FIX: Bind functions to target to restore context and prevent Illegal invocation
            if (typeof value === 'function') {
              return value.bind(target);
            }
            
            if (typeof value === 'string' && value.includes('oklch')) {
              if (prop === 'backgroundColor') return '#ffffff';
              if (prop === 'borderColor') return '#e5e7eb';
              return '#173E7D';
            }
            return value;
          }
        });
      };

      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        
        const canvas = await html2canvas(clone, {
          scale: 2,
          useCORS: true,
          allowTaint: false,
          logging: false,
          backgroundColor: '#ffffff',
          windowWidth: 1024,
          windowHeight: clone.scrollHeight || undefined
        });

        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF({
          orientation: 'p',
          unit: 'mm',
          format: 'a4',
          compress: true
        });

        const imgWidth = 210;
        const pageHeight = 297;
        const imgHeight = (canvas.height * imgWidth) / canvas.width;
        let heightLeft = imgHeight;
        let position = 0;

        pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
        heightLeft -= pageHeight;

        while (heightLeft >= 0) {
          position = heightLeft - imgHeight;
          pdf.addPage();
          pdf.addImage(imgData, 'PNG', 0, position, imgWidth, imgHeight, undefined, 'FAST');
          heightLeft -= pageHeight;
        }

        pdf.save(`${filename}.pdf`);
        return true;
      } catch (err) {
        console.error('Render attempt failed, withImages =', withImages, err);
        return false;
      } finally {
        window.getComputedStyle = originalGetComputedStyle;
        if (clone.parentNode) {
          clone.parentNode.removeChild(clone);
        }
      }
    };

    let success = await tryBuildPDF(true);
    if (!success) {
      success = await tryBuildPDF(false);
    }
    if (!success) {
      // Last resort: skip the visual snapshot entirely and build a plain
      // text PDF directly from the CV Maker's own data, so this always
      // ends in a real downloaded file instead of opening the print dialog.
      if (elementId === 'cv-preview-container') {
        generateTextPDF(filename);
      } else {
        await handlePrintCVElement(elementId);
      }
    }
  }
  // Guaranteed-to-work fallback: builds the CV as a plain vector-text PDF
  // straight from cvData (no screenshot, no fonts/colors that can fail).
  // Used only if the visual html2canvas snapshot fails twice, so the user
  // always gets a real downloaded .pdf file and never a print dialog.
  // Loads an image URL and returns it as a circular PNG data URL, so the photo
  // can be placed in the PDF as a circle (jsPDF's addImage is rectangle-only).
  // Returns null on any failure — a CORS-blocked avatar must not break the
  // download, the caller falls back to drawing initials.
  async function loadCircularPhoto(url: string, px = 320): Promise<string | null> {
    try {
      const blob = await (await fetch(url, { mode: 'cors' })).blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.beginPath();
      ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      // Cover-fit the source into the square so faces aren't distorted.
      const side = Math.min(bitmap.width, bitmap.height);
      ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, px, px);
      return canvas.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  /**
   * Builds the candidate's CV as a real vector-text PDF.
   *
   * Deliberately NOT an html2canvas screenshot: an image of text is invisible
   * to applicant tracking systems. Everything here is selectable, searchable
   * text in a single logical reading order.
   *
   * Layout: navy sidebar (~31% width) carrying photo, contact, skills and
   * languages; white main column carrying name, title, profile, experience and
   * education. One accent colour (the brand navy), generous white space, dates
   * right-aligned — per the agreed design brief.
   */
  async function generateProfessionalCvPDF(filename: string): Promise<void> {
    const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4', compress: true });

    const PAGE_W = 210;
    const PAGE_H = 297;
    const SIDEBAR_W = 66;
    const SIDE_PAD = 10;
    const SIDE_X = SIDE_PAD;
    const SIDE_W = SIDEBAR_W - SIDE_PAD * 2;
    const MAIN_X = SIDEBAR_W + 12;
    const MAIN_W = PAGE_W - MAIN_X - 15;
    const BOTTOM = 280;

    const NAVY: [number, number, number] = [23, 62, 125];
    const INK: [number, number, number] = [38, 45, 58];
    const BODY: [number, number, number] = [72, 82, 96];
    const MUTED: [number, number, number] = [130, 140, 153];
    const RULE: [number, number, number] = [223, 227, 233];
    const SIDE_TEXT: [number, number, number] = [214, 224, 238];
    const SIDE_MUTED: [number, number, number] = [150, 170, 200];

    const paintSidebar = () => {
      pdf.setFillColor(...NAVY);
      pdf.rect(0, 0, SIDEBAR_W, PAGE_H, 'F');
    };

    paintSidebar();

    let y = 0; // main column cursor
    let sy = 0; // sidebar cursor

    const ensureMain = (needed: number) => {
      if (y + needed > BOTTOM) {
        pdf.addPage();
        paintSidebar();
        y = 24;
      }
    };

    // ---------- Sidebar ----------
    sy = 18;

    const photo = displayPhotoURL ? await loadCircularPhoto(displayPhotoURL) : null;
    const photoSize = 34;
    const photoX = (SIDEBAR_W - photoSize) / 2;
    if (photo) {
      pdf.addImage(photo, 'PNG', photoX, sy, photoSize, photoSize);
    } else {
      pdf.setFillColor(255, 255, 255);
      pdf.circle(SIDEBAR_W / 2, sy + photoSize / 2, photoSize / 2, 'F');
      pdf.setTextColor(...NAVY);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(24);
      pdf.text((cvData.name || 'CV').trim().charAt(0).toUpperCase(), SIDEBAR_W / 2, sy + photoSize / 2 + 3.2, {
        align: 'center',
      });
    }
    sy += photoSize + 14;

    const sideHeading = (label: string) => {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8);
      pdf.setTextColor(255, 255, 255);
      pdf.text(label.toUpperCase(), SIDE_X, sy, { charSpace: 0.6 });
      sy += 2.2;
      pdf.setDrawColor(90, 120, 165);
      pdf.setLineWidth(0.3);
      pdf.line(SIDE_X, sy, SIDE_X + SIDE_W, sy);
      sy += 5.5;
    };

    const sideLine = (text: string, muted = false) => {
      if (!text) return;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8.4);
      pdf.setTextColor(...(muted ? SIDE_MUTED : SIDE_TEXT));
      const lines = pdf.splitTextToSize(text, SIDE_W);
      pdf.text(lines, SIDE_X, sy);
      sy += lines.length * 3.7 + 1.6;
    };

    const contactItems = [
      cvData.phone,
      cvData.email,
      cvData.address,
      (cvData as any).linkedin,
      (cvData as any).portfolio,
    ].filter(Boolean) as string[];

    if (contactItems.length) {
      sideHeading(language === 'ar' ? 'الاتصال' : 'Contact');
      contactItems.forEach((c) => sideLine(c));
      sy += 4;
    }

    if (cvData.skills?.length) {
      sideHeading(language === 'ar' ? 'المهارات' : 'Compétences');
      cvData.skills.filter(Boolean).forEach((s) => sideLine(`· ${s}`));
      sy += 4;
    }

    if (cvData.languages?.length) {
      sideHeading(language === 'ar' ? 'اللغات' : 'Langues');
      cvData.languages.filter((l) => l.name).forEach((l) => {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(8.4);
        pdf.setTextColor(255, 255, 255);
        pdf.text(l.name, SIDE_X, sy);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(7.4);
        pdf.setTextColor(...SIDE_MUTED);
        pdf.text(l.level || '', SIDE_X + SIDE_W, sy, { align: 'right' });
        sy += 2.4;
        pdf.setFillColor(60, 88, 132);
        pdf.roundedRect(SIDE_X, sy, SIDE_W, 1.3, 0.6, 0.6, 'F');
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(SIDE_X, sy, (SIDE_W * languageLevelPercent(l.level)) / 100, 1.3, 0.6, 0.6, 'F');
        sy += 6;
      });
    }

    // ---------- Main column ----------
    y = 26;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(25);
    pdf.setTextColor(...NAVY);
    const nameLines = pdf.splitTextToSize((cvData.name || 'Votre Nom').toUpperCase(), MAIN_W);
    pdf.text(nameLines, MAIN_X, y, { charSpace: 0.3 });
    y += nameLines.length * 9;

    const professionalTitle = (cvData as any).title || cvData.experiences?.[0]?.role || '';
    if (professionalTitle) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(...MUTED);
      pdf.text(professionalTitle.toUpperCase(), MAIN_X, y, { charSpace: 1.1 });
      y += 6;
    }

    pdf.setDrawColor(...NAVY);
    pdf.setLineWidth(0.7);
    pdf.line(MAIN_X, y, MAIN_X + 18, y);
    y += 9;

    const mainHeading = (label: string) => {
      ensureMain(16);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(9.5);
      pdf.setTextColor(...NAVY);
      pdf.text(label.toUpperCase(), MAIN_X, y, { charSpace: 0.8 });
      y += 2.4;
      pdf.setDrawColor(...RULE);
      pdf.setLineWidth(0.3);
      pdf.line(MAIN_X, y, MAIN_X + MAIN_W, y);
      y += 6;
    };

    const paragraph = (text: string) => {
      if (!text) return;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(9.6);
      pdf.setTextColor(...BODY);
      const lines = pdf.splitTextToSize(text, MAIN_W);
      ensureMain(lines.length * 4.4 + 3);
      pdf.text(lines, MAIN_X, y);
      y += lines.length * 4.4 + 3;
    };

    // One bullet per line, or per sentence when the candidate wrote a block of
    // prose — achievement bullets read far better than a paragraph.
    const bullets = (text: string) => {
      if (!text) return;
      const parts = text.includes('\n')
        ? text.split('\n')
        : text.split(/(?<=\.)\s+/);
      parts
        .map((p) => p.trim().replace(/^[-•·]\s*/, ''))
        .filter(Boolean)
        .forEach((p) => {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(9.4);
          pdf.setTextColor(...BODY);
          const lines = pdf.splitTextToSize(p, MAIN_W - 4.5);
          ensureMain(lines.length * 4.3 + 1.5);
          pdf.setTextColor(...NAVY);
          pdf.text('•', MAIN_X, y);
          pdf.setTextColor(...BODY);
          pdf.text(lines, MAIN_X + 4.5, y);
          y += lines.length * 4.3 + 1.5;
        });
      y += 2;
    };

    // Title on the left, dates right-aligned on the same baseline.
    const entryHeader = (title: string, right: string, subtitle: string) => {
      ensureMain(14);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10.6);
      pdf.setTextColor(...INK);
      pdf.text(title, MAIN_X, y);
      if (right) {
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8.6);
        pdf.setTextColor(...MUTED);
        pdf.text(right, MAIN_X + MAIN_W, y, { align: 'right' });
      }
      y += 4.6;
      if (subtitle) {
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.2);
        pdf.setTextColor(...NAVY);
        pdf.text(subtitle, MAIN_X, y);
        y += 5;
      }
    };

    if (cvData.summary) {
      mainHeading(language === 'ar' ? 'الملف الشخصي' : 'Profil');
      paragraph(cvData.summary);
      y += 3;
    }

    const realExperiences = (cvData.experiences || []).filter((e) => e.role || e.company);
    if (realExperiences.length) {
      mainHeading(language === 'ar' ? 'الخبرة المهنية' : 'Expérience Professionnelle');
      realExperiences.forEach((exp) => {
        entryHeader(exp.role || '', exp.period || '', exp.company || '');
        bullets([exp.missions, exp.desc].filter(Boolean).join('\n'));
      });
      y += 1;
    }

    const realEducation = (cvData.education || []).filter((e) => e.degree || e.school);
    if (realEducation.length) {
      mainHeading(language === 'ar' ? 'التعليم' : 'Formation');
      realEducation.forEach((edu) => {
        entryHeader(edu.degree || '', edu.year || '', edu.school || '');
        y += 2;
      });
      y += 1;
    }

    // Rendered only when the CV Maker gains editors for them; the layout is
    // ready so no PDF change is needed when that data starts arriving.
    const projects = (cvData as any).projects as
      | { name?: string; description?: string; tech?: string; link?: string }[]
      | undefined;
    if (projects?.length) {
      mainHeading(language === 'ar' ? 'المشاريع' : 'Projets');
      projects.filter((p) => p.name).forEach((p) => {
        entryHeader(p.name || '', p.tech || '', '');
        paragraph([p.description, p.link].filter(Boolean).join(' — '));
      });
    }

    const certifications = (cvData as any).certifications as
      | { name?: string; issuer?: string; year?: string }[]
      | undefined;
    if (certifications?.length) {
      mainHeading(language === 'ar' ? 'الشهادات' : 'Certifications');
      certifications.filter((c) => c.name).forEach((c) => {
        ensureMain(7);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.6);
        pdf.setTextColor(...INK);
        pdf.text(c.name || '', MAIN_X, y);
        if (c.year) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8.6);
          pdf.setTextColor(...MUTED);
          pdf.text(c.year, MAIN_X + MAIN_W, y, { align: 'right' });
        }
        y += 4.2;
        if (c.issuer) {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8.8);
          pdf.setTextColor(...BODY);
          pdf.text(c.issuer, MAIN_X, y);
          y += 5;
        }
      });
    }

    pdf.save(`${filename}.pdf`);
  }

  function generateTextPDF(filename: string): void {
    const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
    const marginX = 18;
    const pageWidth = 210;
    const contentWidth = pageWidth - marginX * 2;
    let y = 22;

    const ensureSpace = (needed: number) => {
      if (y + needed > 285) {
        pdf.addPage();
        y = 22;
      }
    };

    const addHeading = (text: string) => {
      ensureSpace(12);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.setTextColor(23, 62, 125); // #173E7D
      pdf.text(text, marginX, y);
      y += 2;
      pdf.setDrawColor(230, 230, 230);
      pdf.line(marginX, y, pageWidth - marginX, y);
      y += 7;
    };

    const addParagraph = (text: string, size = 10.5, color: [number, number, number] = [55, 65, 81]) => {
      if (!text) return;
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(size);
      pdf.setTextColor(...color);
      const lines = pdf.splitTextToSize(text, contentWidth);
      ensureSpace(lines.length * 5 + 2);
      pdf.text(lines, marginX, y);
      y += lines.length * 5 + 3;
    };

    // Name + contact header
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    pdf.setTextColor(23, 62, 125);
    pdf.text(cvData.name || 'CV', marginX, y);
    y += 8;

    const contactParts = [cvData.email, cvData.phone, cvData.address].filter(Boolean);
    if (contactParts.length) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(107, 114, 128);
      pdf.text(contactParts.join('  •  '), marginX, y);
      y += 10;
    } else {
      y += 4;
    }

    if (cvData.summary) {
      addHeading(language === 'ar' ? 'نبذة' : 'Résumé');
      addParagraph(cvData.summary);
    }

    if (cvData.experiences?.length) {
      addHeading(language === 'ar' ? 'الخبرة المهنية' : 'Expérience professionnelle');
      cvData.experiences.forEach((exp) => {
        ensureSpace(14);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(17, 24, 39);
        pdf.text(`${exp.role || ''}${exp.company ? ' — ' + exp.company : ''}`, marginX, y);
        y += 5;
        if (exp.period) {
          pdf.setFont('helvetica', 'italic');
          pdf.setFontSize(9.5);
          pdf.setTextColor(107, 114, 128);
          pdf.text(exp.period, marginX, y);
          y += 5;
        }
        addParagraph(exp.desc || '');
        y += 1;
      });
    }

    if (cvData.education?.length) {
      addHeading(language === 'ar' ? 'التعليم' : 'Formation');
      cvData.education.forEach((edu) => {
        ensureSpace(10);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(17, 24, 39);
        pdf.text(edu.degree || '', marginX, y);
        y += 5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9.5);
        pdf.setTextColor(107, 114, 128);
        pdf.text(`${edu.school || ''}${edu.year ? ' — ' + edu.year : ''}`, marginX, y);
        y += 7;
      });
    }

    if (cvData.skills?.length) {
      addHeading(language === 'ar' ? 'المهارات' : 'Compétences');
      addParagraph(cvData.skills.join('  •  '));
    }

    if (cvData.languages?.length) {
      addHeading(language === 'ar' ? 'اللغات' : 'Langues');
      // Mirrors the proficiency bars in the on-screen preview: label + level on
      // one line, then a track with an orange fill sized by languageLevelPercent.
      const barWidth = contentWidth * 0.45;
      const barHeight = 1.6;
      cvData.languages.forEach((l) => {
        if (!l.name) return;
        ensureSpace(11);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10.5);
        pdf.setTextColor(23, 62, 125);
        pdf.text(l.name, marginX, y);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9);
        pdf.setTextColor(107, 114, 128);
        pdf.text(l.level || '', marginX + barWidth, y, { align: 'right' });
        y += 2.5;

        pdf.setFillColor(233, 235, 238);
        pdf.roundedRect(marginX, y, barWidth, barHeight, 0.8, 0.8, 'F');
        pdf.setFillColor(246, 141, 88); // #F68D58
        pdf.roundedRect(
          marginX,
          y,
          (barWidth * languageLevelPercent(l.level)) / 100,
          barHeight,
          0.8,
          0.8,
          'F'
        );
        y += barHeight + 5;
      });
      y += 2;
    }

    pdf.save(`${filename}.pdf`);
  }

  const handleDownloadPDF = async () => {
    setIsGeneratingPDF(true);
    try {
      // Arabic still goes through the screenshot path: the vector generator
      // uses jsPDF's built-in Helvetica, which has no Arabic glyphs and no RTL
      // shaping, so real-text output would come out as boxes. Latin-script CVs
      // get the designed, ATS-readable vector layout.
      if (language === 'ar') {
        await generatePDFDirectly('cv-preview-container', cvData.name || 'CV');
      } else {
        await generateProfessionalCvPDF(cvData.name || 'CV');
      }
    } catch (error) {
      console.error('Error generating PDF:', error);
      // Never leave the user without a file: fall back to the snapshot path.
      try {
        await generatePDFDirectly('cv-preview-container', cvData.name || 'CV');
      } catch (fallbackError) {
        console.error('Fallback PDF generation also failed:', fallbackError);
        showToast(
          lt('Could not generate the PDF.', 'Impossible de générer le PDF.', 'تعذر إنشاء ملف PDF.'),
          'error'
        );
      }
    } finally {
      setIsGeneratingPDF(false);
    }
  };

  const [downloadingCandidateCv, setDownloadingCandidateCv] = useState(false);

  /**
   * Downloads the file the candidate actually uploaded.
   *
   * Not the rendered CV-Maker document: a recruiter asking for "the CV" wants
   * the PDF the candidate sent, with its original filename. The link comes from
   * /candidates/:id/cv-file, which checks that this recruiter is entitled to
   * read it before signing anything.
   *
   * Fetched as a blob rather than pointed at with <a download>: the file lives
   * on Supabase, and the download attribute is ignored cross-origin — the
   * browser would open the PDF in a tab instead of saving it.
   */
  const handleDownloadCandidateCv = async () => {
    const candidateId =
      selectedCandidateCV?.candidateId ??
      selectedCandidateCV?.candidateProfileId ??
      selectedCandidateCV?.id;

    if (!candidateId) return;

    setDownloadingCandidateCv(true);
    try {
      const resume = await candidateProfileService.getCandidateCvFile(candidateId);

      const response = await fetch(resume.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download =
        resume.fileName ||
        `CV_${(selectedCandidateCV?.name || 'candidat').replace(/\s+/g, '_')}.${resume.extension || 'pdf'}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error: any) {
      // 404 means this candidate never uploaded a file. The on-screen document
      // is built from their CV Maker record, so offer that instead of failing.
      if (error?.response?.status === 404) {
        showToast(
          lt(
            'This candidate has not uploaded a CV. Generating the on-screen version instead.',
            "Ce candidat n'a pas téléversé de CV. Génération de la version affichée à la place.",
            'لم يرفع هذا المترشح سيرة ذاتية. سيتم إنشاء النسخة المعروضة بدلاً من ذلك.'
          )
        );
        await handleDownloadEmployerPDF();
        return;
      }

      console.error('CV download failed:', error);
      showToast(
        lt(
          'Could not download the CV.',
          'Impossible de télécharger le CV.',
          'تعذر تنزيل السيرة الذاتية.'
        ),
        'error'
      );
    } finally {
      setDownloadingCandidateCv(false);
    }
  };

  const handleDownloadEmployerPDF = async () => {
    setIsGeneratingEmployerPDF(true);
    try {
      await generatePDFDirectly('employer-cv-view-container', selectedCandidateCV?.name || 'CV_Candidat');
    } catch (error) {
      console.error('Error generating Employer PDF:', error);
    } finally {
      setIsGeneratingEmployerPDF(false);
    }
  };
  
  const renderContent = () => {
    if (user?.role === 'employer') {
      switch (activeTab) {
        case "repertoire-cv":
          // Guarded on the page too: hiding a menu entry is not access
          // control, and activeTab can be reached from elsewhere.
          if (!access.repertoireCv) {
            return (
              <TierLockedScreen
                title="Répertoire CV"
                description="Consultez et filtrez les CV de tous les candidats ayant postulé à vos offres. Réservé au plan Corporate."
                requiredTier="Corporate"
                icon={BookOpen}
                onUpgrade={() => setActiveTab('subscription')}
              />
            );
          }

          return (
            <CVDirectory
              candidates={cvRows}
              recruiterPlan={recruiterTier}
              loading={loadingCvDirectory}
              searchValue={cvSearch}
              onSearchChange={setCvSearch}
              totalAll={cvTotalAll}
              onRefresh={() => loadCvDirectory(cvSearch)}
              onOpenCV={handleOpenCV}
            />
          );

        case "quiz-results":
          /* Guarded on the page, not only in the menu. A disabled sidebar
             entry is a courtesy; activeTab is reachable from a deep link and
             from the mobile menu, and /quiz/recruiter refuses a non-Corporate
             account regardless — so without this the tab would render an
             empty list and read as "you have no quiz results" rather than
             "this is not in your plan". */
          if (!access.preselection) {
            return (
              <TierLockedScreen
                title="Résultats Quiz"
                description="Consultez les réponses, le score et la date de passage du quiz d'évaluation de chaque candidat ayant postulé à vos offres. Réservé au plan Corporate."
                requiredTier="Corporate"
                icon={Award}
                onUpgrade={() => setActiveTab('subscription')}
              />
            );
          }

          return (
            <QuizResults
              candidates={quizResults}
              recruiterPlan={recruiterTier}
              loading={loadingQuiz}
              onRefresh={loadQuizResults}
              onOpenCandidate={handleOpenQuizCandidate}
            />
          );

        case "oral-results":
          if (!access.oralPresentation) {
            return (
              <TierLockedScreen
                title="Présentations orales"
                description="Regardez la présentation vidéo enregistrée par chaque candidat. Réservé au plan Corporate."
                requiredTier="Corporate"
                icon={Volume2}
                onUpgrade={() => setActiveTab('subscription')}
              />
            );
          }

          return (
            <OralPresentationResults
              candidates={oralPresentationResults}
              recruiterPlan={recruiterTier}
              loading={loadingPresentations}
              onRefresh={loadPresentations}
              onViewPresentation={handleViewPresentation}
            />
          );

        case "preselected":
          if (!access.preselection) {
            return (
              <TierLockedScreen
                title="Présélection"
                description="Classez et présélectionnez automatiquement vos candidats offre par offre. Réservé au plan Corporate."
                requiredTier="Corporate"
                icon={Star}
                onUpgrade={() => setActiveTab('subscription')}
              />
            );
          }

          return (
            <PreselectionByOffer
              data={preselectionData}
              loading={loadingPreselected}
              error={preselectionError}
              search={preselectionSearch}
              onSearchChange={setPreselectionSearch}
              status={preselectionStatus}
              onStatusChange={setPreselectionStatus}
              preselectedOnly={preselectedOnly}
              onPreselectedOnlyChange={setPreselectedOnly}
              onRefresh={loadPreselectedCandidates}
              busyApplicationId={preselectionBusyId}
              onOpenCV={(c) => handleOpenCV({ id: c.candidateId, name: c.fullName } as never)}
              onShortlist={(c) => decidePreselection(c, 'shortlist')}
              onReject={(c) => decidePreselection(c, 'reject')}
            />
          );

        case "ai-filter":
          // Premium, not Corporate: aiAnalysis.routes.ts asks for PREMIUM,
          // and the gate here has to name the same tier the server does or
          // the padlock lies in one direction or the other.
          if (!access.aiFilter) {
            return (
              <TierLockedScreen
                title="Filtrage IA"
                description="Laissez l'IA lire les CV reçus et classer vos candidats par pertinence pour chaque offre. Inclus à partir du plan Annonces."
                requiredTier="Premium"
                icon={Zap}
                onUpgrade={() => setActiveTab('subscription')}
              />
            );
          }

          return (
            <AIFilterResults
              candidates={aiCandidates}
              recruiterPlan={recruiterTier}
              loading={loadingAI}
              onRefresh={() => loadAICandidates(true)}
              analyzingCount={aiPendingCount}
              thinOffers={thinOffers}
              onOpenCandidate={handleOpenCandidate}
            />
          );
        case 'employer-dashboard':
          return (
            <div className="space-y-10">
              {/* Welcome & Quick Actions */}
              <div className={`flex flex-col lg:flex-row lg:items-center justify-between gap-6 ${isRTL ? 'lg:flex-row-reverse' : ''}`}>
                <div className={`min-w-0 ${isRTL ? 'text-right' : ''}`}>
                  {/* break-words because this is often an email address, which
                      has no spaces to wrap at: at text-4xl one long address was
                      wider than a phone and dragged the whole page sideways. */}
                  <h1 className="text-2xl sm:text-3xl lg:text-4xl font-display font-black text-[#173E7D] tracking-tight break-words">
                    {language === 'ar' ? 'مرحباً بك،' : 'Bienvenue,'} {displayIdentityName} !
                  </h1>
                  <p className="text-gray-500 mt-2 text-lg font-medium">
                    {language === 'ar' ? 'إليك ما يحدث في حملات التوظيف الخاصة بك اليوم.' : 'Voici ce qui se passe dans vos campagnes de recrutement aujourd\'hui.'}
                  </p>
                </div>
                <div className={`flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <button 
                    onClick={() => setActiveTab('post-job')}
                    className="bg-[#F68D58] text-white px-8 py-4 rounded-2xl font-bold hover:bg-[#e57d47] transition-all shadow-lg shadow-orange-500/20 flex items-center gap-2"
                  >
                    <PlusCircle size={20} />
                    {t('postJob')}
                  </button>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {/* `change` is gone: there was no historical data behind
                    "+23%" or "Top 30%", and a trend nobody measures is worse
                    than no trend at all. */}
                {[
                  { label: lt('Active offers', 'Offres actives', 'العروض النشطة'), value: String(recruiterStats.activeJobs), icon: Briefcase, color: 'emerald' },
                  { label: lt('Applications', 'Candidatures', 'الترشيحات'), value: String(recruiterStats.totalApplications), icon: UsersIcon, color: 'blue' },
                  { label: lt('AI analysed', 'Analysés par IA', 'تم تحليلها'), value: String(recruiterStats.aiFiltered), icon: Cpu, color: 'purple' },
                  { label: lt('Hires', 'Recrutements', 'التوظيفات'), value: String(recruiterStats.hired), icon: CheckCircle2, color: 'orange' },
                ].map((stat, i) => (
                  <motion.div 
                    key={i}
                    whileHover={{ y: -5 }}
                    className="bg-white p-6 sm:p-8 lg:p-10 rounded-[3.5rem] border border-gray-100 shadow-[0_20px_40px_-10px_rgba(0,0,0,0.03)] hover:shadow-[0_40px_80px_-15px_rgba(0,0,0,0.06)] transition-all duration-500 group relative overflow-hidden"
                  >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gray-50 rounded-bl-[3rem] -z-0 group-hover:bg-[#173E7D]/5 transition-colors" />
                    <div className="relative z-10 flex justify-between items-start mb-8">
                      <div className={`w-16 h-16 rounded-2xl flex items-center justify-center transition-all duration-500 shadow-sm ${
                        stat.color === 'emerald' ? 'bg-emerald-50 text-emerald-600 group-hover:bg-emerald-600 group-hover:text-white' :
                        stat.color === 'blue' ? 'bg-blue-50 text-[#173E7D] group-hover:bg-[#173E7D] group-hover:text-white' :
                        stat.color === 'purple' ? 'bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white' :
                        'bg-orange-50 text-[#F68D58] group-hover:bg-[#F68D58] group-hover:text-white'
                      }`}>
                        <stat.icon size={24} />
                      </div>
                    </div>
                    <div className="relative z-10">
                      {/* A bar while the figures load, not a zero: "0" is an
                          answer, and a recruiter with seven offers reads it
                          as "no candidates" rather than "not loaded yet". */}
                      {statsLoading ? (
                        <div className="h-12 w-20 rounded-2xl bg-gray-100 animate-pulse" />
                      ) : (
                        <p className="text-5xl font-black text-[#173E7D] tracking-tighter group-hover:text-[#F68D58] transition-colors">{stat.value}</p>
                      )}
                      <p className="text-[10px] text-gray-400 font-black uppercase tracking-[0.2em] mt-3">{stat.label}</p>
                    </div>
                  </motion.div>
                ))}
              </div>

              {/* Main Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left Column: Recent Applications */}
                <div className="lg:col-span-2 bg-white rounded-[3rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm">
                  <div className="flex justify-between items-center mb-10">
                    <div>
                      <h3 className="text-2xl font-black text-[#173E7D] tracking-tight">{lt("Latest applications", "Dernières candidatures", "أحدث الترشيحات")}</h3>
                      <p className="text-gray-400 text-sm font-medium mt-1">{lt("Your new talent at a glance.", "Gérez vos nouveaux talents en un coup d'œil.", "مواهبك الجديدة في لمحة.")}</p>
                    </div>
                    <button className="text-sm font-black text-[#F68D58] hover:underline uppercase tracking-widest">
                      Voir tout
                    </button>
                  </div>
                  {recentApplications.length === 0 ? (
                    <div className="py-14 text-center">
                      <div className="w-14 h-14 mx-auto rounded-2xl bg-gray-50 text-gray-300 flex items-center justify-center">
                        <UsersIcon size={26} />
                      </div>
                      <p className="font-black text-[#173E7D] mt-5">
                        {lt('No applications yet', 'Aucune candidature', 'لا توجد ترشيحات')}
                      </p>
                      <p className="text-gray-400 font-medium mt-2 max-w-sm mx-auto text-sm">
                        {lt(
                          'Applications to your offers will appear here.',
                          'Les candidatures à vos offres apparaîtront ici.',
                          'ستظهر هنا الترشيحات على عروضك.'
                        )}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-8">
                      {recentApplications.map((candidate: any) => (
                        <div
                          key={candidate.id}
                          onClick={() => setActiveTab('candidates')}
                          className="flex items-center justify-between gap-3 group p-3 sm:p-4 hover:bg-gray-50 rounded-3xl transition-all cursor-pointer"
                        >
                          <div className="flex items-center gap-3 sm:gap-6 min-w-0 flex-1">
                            <div className="relative">
                              <div className="w-12 h-12 sm:w-16 sm:h-16 bg-blue-50 rounded-2xl overflow-hidden border-2 border-white shadow-sm flex items-center justify-center shrink-0">
                                {/* Only render an img when there is a real URL —
                                    src="" makes the browser refetch the page. */}
                                {candidate.avatar ? (
                                  <img src={candidate.avatar} alt={candidate.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                ) : (
                                  <span className="text-xl font-black text-[#173E7D]">
                                    {(candidate.name || candidate.email || '?').trim().charAt(0).toUpperCase()}
                                  </span>
                                )}
                              </div>
                              {candidate.match > 0 && (
                                <div className="absolute -bottom-2 -right-2 w-8 h-8 bg-white rounded-full shadow-md flex items-center justify-center border border-gray-50">
                                  <span className="text-[10px] font-black text-emerald-600">{candidate.match}%</span>
                                </div>
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-base sm:text-lg font-black text-[#173E7D] group-hover:text-[#F68D58] transition-colors truncate">
                                {candidate.name || candidate.email}
                              </p>
                              <p className="text-xs sm:text-sm text-gray-400 font-bold uppercase tracking-wider truncate">
                                {candidate.role || candidate.jobTitle}
                              </p>
                            </div>
                          </div>
                          <div className="text-right hidden sm:block">
                            <p className="text-sm font-black text-[#173E7D]">{candidate.location ?? ''}</p>
                            <p className="text-[10px] text-gray-400 font-black uppercase tracking-widest mt-1">
                              {timeAgo(candidate.appliedAt)}
                            </p>
                          </div>
                          <button className="p-3 bg-white border border-gray-100 rounded-xl text-gray-400 group-hover:text-[#F68D58] group-hover:border-[#F68D58] transition-all shrink-0">
                            <ChevronRight size={20} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Column: Active Jobs & AI Insights */}
                <div className="space-y-8">
                  <div className="bg-[#173E7D] rounded-[3rem] p-6 sm:p-8 lg:p-10 text-white shadow-xl shadow-blue-900/20 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-32 h-32 bg-white/5 rounded-full -mr-16 -mt-16 blur-2xl" />
                    <h3 className="text-xl font-black mb-8 relative z-10">{lt("Active offers", "Offres actives", "العروض النشطة")}</h3>
                    <div className="space-y-6 relative z-10">
                      {activeJobSummaries.length === 0 ? (
                        <p className="text-blue-100/70 text-sm font-medium">
                          {lt(
                            'You have no published offers yet.',
                            "Vous n'avez pas encore publié d'offre.",
                            'لم تنشر أي عرض بعد.'
                          )}
                        </p>
                      ) : (
                        activeJobSummaries.map((job: any) => (
                          <div
                            key={job.jobId}
                            onClick={() => setActiveTab('manage-jobs')}
                            className="flex justify-between items-center group cursor-pointer"
                          >
                            <div>
                              <p className="font-bold text-sm group-hover:text-[#F68D58] transition-colors">{job.title}</p>
                              <p className="text-[10px] text-blue-200 font-bold uppercase tracking-widest mt-1">
                                {lt(
                                  `${job.applications} application(s)`,
                                  `${job.applications} candidature(s)`,
                                  `${job.applications} ترشيح`
                                )}
                              </p>
                            </div>
                            {/* Only for offers that actually received something —
                                an "up" arrow on a job with no applicants is a
                                decoration pretending to be data. */}
                            <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${job.applications > 0 ? 'bg-emerald-400/20 text-emerald-400' : 'bg-white/10 text-blue-200'}`}>
                              <TrendingUp size={14} />
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                    <button 
                      onClick={() => setActiveTab('manage-jobs')}
                      className="w-full mt-10 py-4 bg-white/10 hover:bg-white/20 rounded-2xl font-bold text-sm transition-all border border-white/10"
                    >
                      Gérer toutes les offres
                    </button>
                  </div>

                  {/* Only shown once the AI has actually scored something.
                      This panel used to assert that an offer named "Full Stack
                      Dev" was attracting strong profiles and recommend
                      contacting Ahmed Benali — to every recruiter, whatever
                      they had posted. */}
                  {recruiterStats.aiFiltered > 0 && (
                    <div className="bg-white rounded-[3rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm">
                      <div className="flex items-center gap-3 mb-6">
                        <div className="w-10 h-10 bg-purple-50 text-purple-600 rounded-xl flex items-center justify-center">
                          <Cpu size={20} />
                        </div>
                        <h3 className="text-lg font-black text-[#173E7D]">{lt('AI analysis', 'Analyse IA', 'تحليل الذكاء الاصطناعي')}</h3>
                      </div>
                      <p className="text-sm text-gray-500 leading-relaxed font-medium">
                        {lt(
                          `${recruiterStats.aiFiltered} of your ${recruiterStats.totalApplications} application(s) have been scored.`,
                          `${recruiterStats.aiFiltered} de vos ${recruiterStats.totalApplications} candidature(s) ont été analysées.`,
                          `تم تحليل ${recruiterStats.aiFiltered} من ${recruiterStats.totalApplications} ترشيح.`
                        )}
                      </p>
                      {(() => {
                        const scored = candidatesByJob
                          .flatMap((g: any) => g.candidates ?? [])
                          .filter((c: any) => (c.match ?? 0) > 0);
                        const average = Math.round(
                          scored.reduce((sum: number, c: any) => sum + c.match, 0) / scored.length
                        );
                        return (
                          <div className="mt-6 p-4 bg-purple-50 rounded-2xl border border-purple-100">
                            <div className="flex justify-between items-center mb-2">
                              <span className="text-[10px] font-black text-purple-600 uppercase tracking-widest">
                                {lt('Average match', 'Score moyen', 'المعدل')}
                              </span>
                              <span className="text-sm font-black text-purple-600">{average}%</span>
                            </div>
                            <div className="w-full h-2 bg-purple-200 rounded-full overflow-hidden">
                              <div className="h-full bg-purple-600 rounded-full" style={{ width: `${average}%` }} />
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        case 'manage-jobs':
          return (
            <div className="space-y-8">
              <div className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                <div className={isRTL ? 'text-right' : ''}>
                  <h2 className="text-4xl font-display font-black text-[#173E7D] tracking-tight">{t('manageJobs')}</h2>
                  <p className="text-gray-500 mt-1 font-medium">{lt("Track and manage your job ads.", "Suivez et gérez vos annonces de recrutement.", "تابع وأدر إعلانات التوظيف الخاصة بك.")}</p>
                </div>
                <button 
                  onClick={() => setActiveTab('post-job')}
                  className="bg-[#F68D58] text-white px-8 py-4 rounded-2xl font-bold hover:bg-[#e57d47] transition-all shadow-lg shadow-orange-500/20 flex items-center gap-2"
                >
                  <PlusCircle size={20} />
                  {t('postJob')}
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                {postedJobs.map((job) => (
                  <motion.div 
                    key={job.id} 
                    whileHover={{ y: -10, scale: 1.02 }}
                    className="bg-white p-6 sm:p-8 lg:p-10 rounded-[3.5rem] border border-gray-100 shadow-sm hover:shadow-[0_20px_50px_rgba(23,62,125,0.08)] transition-all duration-500 group relative overflow-hidden flex flex-col"
                  >
                    <div className="absolute top-0 right-0 w-24 h-24 bg-gray-50 rounded-bl-[3rem] -z-0 group-hover:bg-[#173E7D]/5 transition-colors" />
                    
                    <div className="flex justify-between items-start mb-8 relative z-10">
                      <div className={`w-14 h-14 rounded-2xl flex items-center justify-center bg-blue-50 text-[#173E7D] group-hover:bg-[#173E7D] group-hover:text-white transition-all duration-500 shadow-sm shadow-blue-100`}>
                        <Briefcase size={22} />
                      </div>
                      <span className={`px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest border shadow-sm ${
                        job.status === 'PUBLISHED' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-gray-100 text-gray-400 border-gray-200'
                      }`}>
                        {job.status === 'PUBLISHED' ? lt('Active', 'Active', 'نشط') : lt('Closed', 'Fermée', 'مغلقة')}
                      </span>
                    </div>

                    <div className="relative z-10 mb-8 flex-1">
                      <h3 className="text-2xl font-black text-[#173E7D] group-hover:text-[#F68D58] transition-colors tracking-tight line-clamp-2 min-h-[4rem]">{job.title}</h3>
                      <div className="flex items-center gap-3 text-[10px] font-black text-gray-400 uppercase tracking-widest mt-2">
                        <Clock size={14} className="text-[#F68D58]" />
                        {lt('Published on ', 'Publiée le ', 'نشرت في ')} {job.publishedAt ? new Date(job.publishedAt).toLocaleDateString('fr-FR') : '—'}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 mb-10 relative z-10">
                      <div className="bg-gray-50/80 backdrop-blur-sm p-5 rounded-3xl border border-gray-100 group-hover:bg-white transition-colors">
                        <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest mb-1.5">{lt('Applications', 'Candidatures', 'التقديمات')}</p>
                        <p className="text-2xl font-black text-[#173E7D]">{job.applicationsCount}</p>
                      </div>
                      <div className="bg-gray-50/80 backdrop-blur-sm p-5 rounded-3xl border border-gray-100 group-hover:bg-white transition-colors">
                        <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest mb-1.5">IA Match</p>
                        <p className="text-2xl font-black text-[#F68D58]">{job.averageMatch != null ? `${job.averageMatch}%` : '—'}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 relative z-10">
                      <button 
                        onClick={() => {
                          setSelectedManagedJob(job);
                          setActiveTab('candidates');
                        }}
                        className="flex-1 bg-[#173E7D] text-white py-5 rounded-[1.5rem] font-black text-[10px] uppercase tracking-[0.2em] hover:bg-blue-800 hover:scale-[1.02] active:scale-95 transition-all duration-500 shadow-xl shadow-blue-900/10"
                      >
                        {lt('Manage', 'Gérer', 'عمليات')}
                      </button>
                      <button
                        className="w-14 h-14 bg-white border border-gray-100 rounded-2xl flex items-center justify-center text-gray-400 hover:text-[#173E7D] hover:border-blue-100 hover:bg-blue-50 transition-all"
                        onClick={() => openEditJob(job.id)}
                        title={lt('Edit', 'Modifier', 'تعديل')}
                      >
                        <Pencil size={20} />
                      </button>
                      <button
                        className="w-14 h-14 bg-white border border-gray-100 rounded-2xl flex items-center justify-center text-gray-400 hover:text-red-500 hover:border-red-100 hover:bg-red-50 transition-all"
                        onClick={async () => {
                          if (!confirm(lt('Delete this job?', 'Supprimer cette offre ?', 'حذف هذا العرض؟'))) return;
                          try {
                            await jobService.deleteJob(job.id);
                            setPostedJobs((prev) => prev.filter((j) => j.id !== job.id));
                          } catch (error) {
                            console.error('Failed to delete job:', error);
                          }
                        }}
                        title={lt('Delete', 'Supprimer', 'حذف')}
                      >
                        <Trash2 size={20} />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          );
          case 'interviews':
            /* No tier guard: booking an interview is part of managing
               applications, which every plan can do, and the endpoint behind
               this is open to every recruiter for the same reason. */
            return <InterviewsCalendar isRTL={isRTL} lt={lt} />;

          case 'candidates':
  return (
    <CandidatesSection
      candidatesByJob={candidatesByJob}
      isRTL={isRTL}
      t={t}
      setSelectedCandidateCV={setSelectedCandidateCV}
      selectedPresentationCandidate={selectedPresentationCandidate}
      setSelectedPresentationCandidate={setSelectedPresentationCandidate}
      OralPresentationViewer={OralPresentationViewer}
handleAccept={handleAccept}
      handleReject={handleReject}
      handleEmail={handleEmail}
      handleShortlist={handleShortlist}
      // NEW — tier-gated visibility inside the Candidatures view
      canViewOralPresentation={access.oralPresentation}
      canViewPreselection={access.preselection}
      onRequestUpgrade={() => setActiveTab('subscription')}
      /* The quiz button opens the Résultats Quiz screen, which holds the
         status, the score, the completion date and the answers. It did
         nothing at all before — the prop was left out, so a Corporate
         recruiter clicked a button with no handler. A per-candidate modal
         would be better and this is not it; a screen that exists beats a
         button that does nothing. */
      handleViewQuiz={() => setActiveTab('quiz-results')}
    />
  );
        // case 'candidates':
        //   return (
        //     <>
        //     <div className="space-y-16">
        //       <div className={`flex flex-col md:flex-row md:items-end justify-between gap-6 ${isRTL ? 'text-right' : ''}`}>
        //         <div>
        //           <h2 className="text-5xl font-display font-black text-[#173E7D] tracking-tighter">{t('candidates')}</h2>
        //           <p className="text-gray-500 mt-2 text-lg font-medium">Gérez vos talents par offre d'emploi avec une analyse prédictive par IA.</p>
        //         </div>
        //         <div className="flex items-center gap-3">
        //           <div className="bg-white px-6 py-3 rounded-2xl border border-gray-100 shadow-sm flex items-center gap-3">
        //             <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse"></div>
        //             <span className="text-xs font-black text-[#173E7D] uppercase tracking-widest">12 Nouveaux aujourd'hui</span>
        //           </div>
        //         </div>
        //       </div>
              
        //       <div className="space-y-24">
        //         {candidatesByJob.map((group, groupIdx) => (
        //           <motion.div 
        //             key={groupIdx} 
        //             initial={{ opacity: 0, y: 30 }}
        //             animate={{ opacity: 1, y: 0 }}
        //             transition={{ delay: groupIdx * 0.15, duration: 0.8, ease: "easeOut" }}
        //             className="relative"
        //           >
        //             {/* Job Header Section */}
        //             <div className="flex flex-col items-center mb-12">
        //               <div className="relative z-10 bg-white px-10 py-6 rounded-[3rem] border border-gray-100 shadow-xl shadow-blue-900/5 flex flex-col items-center gap-2 group hover:scale-105 transition-transform duration-500">
        //                 <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-[#173E7D] text-white px-4 py-1 rounded-full text-[9px] font-black uppercase tracking-[0.3em]">
        //                   Offre Active
        //                 </div>
        //                 <h3 className="text-2xl font-black text-[#173E7D] uppercase tracking-[0.15em] flex items-center gap-4">
        //                   <div className="w-10 h-10 bg-orange-50 text-[#F68D58] rounded-xl flex items-center justify-center shadow-inner">
        //                     <Briefcase size={20} />
        //                   </div>
        //                   {group.jobTitle}
        //                   <div className="bg-blue-50 text-[#173E7D] w-10 h-10 rounded-full flex items-center justify-center text-sm border border-blue-100 font-black">
        //                     {group.candidates.length}
        //                   </div>
        //                 </h3>
        //                 <div className="flex items-center gap-3 text-[11px] font-bold text-gray-400 uppercase tracking-[0.2em] mt-1">
        //                   <Clock size={14} className="text-[#F68D58]" />
        //                   Publiée le <span className="text-[#173E7D]">{group.publishedAt}</span>
        //                 </div>
        //               </div>
        //               <div className="absolute top-1/2 left-0 right-0 h-px bg-gradient-to-r from-transparent via-gray-100 to-transparent -z-0"></div>
        //             </div>

        //             {/* Candidates Grid */}
        //             <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-10">
        //               {group.candidates.map((candidate: any, i) => (
        //                 <motion.div 
        //                   key={i} 
        //                   whileHover={{ y: -10, scale: 1.02 }}
        //                   className={`bg-white p-6 sm:p-8 lg:p-10 rounded-[3.5rem] border border-gray-100 shadow-sm hover:shadow-[0_20px_50px_rgba(23,62,125,0.08)] transition-all duration-500 group relative overflow-hidden ${isRTL ? 'text-right' : ''}`}
        //                 >
        //                   {/* Decorative Background Element */}
        //                   <div className="absolute -top-20 -right-20 w-40 h-40 bg-blue-50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-700 blur-3xl"></div>
                          
        //                   {/* Status & Match Header */}
        //                   <div className="flex justify-between items-start mb-8 relative z-10">
        //                     <span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest border shadow-sm ${
        //                       candidate.status === 'Nouveau' ? 'bg-emerald-50 text-emerald-600 border-emerald-100' :
        //                       candidate.status === 'En cours' ? 'bg-blue-50 text-blue-600 border-blue-100' :
        //                       candidate.status === 'Refusé' ? 'bg-red-50 text-red-600 border-red-100' :
        //                       'bg-gray-50 text-gray-600 border-gray-100'
        //                     }`}>
        //                       {candidate.status}
        //                     </span>
        //                     <div className="flex flex-col items-end">
        //                       <span className="text-[9px] font-black text-gray-300 uppercase tracking-widest mb-1">Score IA</span>
        //                       <span className="text-2xl font-black text-[#173E7D] tracking-tighter">{candidate.match}%</span>
        //                     </div>
        //                   </div>

        //                   {/* Profile Info */}
        //                   <div className="flex flex-col items-center text-center space-y-6 relative z-10">
        //                     <div className="relative">
        //                       <div className="w-32 h-32 rounded-[2.5rem] overflow-hidden border-8 border-gray-50 shadow-2xl group-hover:rotate-3 transition-all duration-500">
        //                         <img src={candidate.avatar} alt={candidate.name} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
        //                       </div>
        //                       <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-emerald-500 text-white rounded-2xl flex items-center justify-center shadow-lg border-4 border-white">
        //                         <CheckCircle2 size={18} />
        //                       </div>
        //                     </div>

        //                     <div className="space-y-1">
        //                       <h4 className="text-2xl font-black text-[#173E7D] group-hover:text-[#F68D58] transition-colors tracking-tight">{candidate.name}</h4>
        //                       <p className="text-gray-400 font-bold uppercase tracking-[0.2em] text-[10px]">{candidate.role}</p>
        //                     </div>

        //                     {/* Stats Bento */}
        //                     <div className="grid grid-cols-2 gap-3 w-full">
        //                       <div className="bg-gray-50/80 backdrop-blur-sm p-4 rounded-3xl border border-gray-100 group-hover:bg-white transition-colors">
        //                         <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest mb-1">Expérience</p>
        //                         <p className="text-sm font-black text-[#173E7D]">{candidate.exp}</p>
        //                       </div>
        //                       <div className="bg-gray-50/80 backdrop-blur-sm p-4 rounded-3xl border border-gray-100 group-hover:bg-white transition-colors">
        //                         <p className="text-[9px] text-gray-400 font-black uppercase tracking-widest mb-1">Localisation</p>
        //                         <p className="text-sm font-black text-[#173E7D]">Alger</p>
        //                       </div>
        //                     </div>

        //                     {/* Action Button */}
        //                     <div className="grid grid-cols-5 gap-3 w-full">
        //                       <button 
        //                         onClick={() => setSelectedCandidateCV(candidate)}
        //                         className="col-span-3 bg-[#173E7D] text-white py-5 rounded-[1.5rem] font-black text-[10px] uppercase tracking-[0.2em] hover:bg-blue-800 hover:scale-[1.02] active:scale-95 transition-all duration-500 shadow-xl shadow-blue-900/10 flex items-center justify-center gap-2 group/btn"
        //                       >
        //                         <span>Voir Profil</span>
        //                         <ChevronRight size={14} className={`group-hover/btn:translate-x-1 transition-transform ${isRTL ? 'rotate-180' : ''}`} />
        //                       </button>
        //                       <button 
        //                         onClick={() => handleWhatsAppContact(candidate.phone ?? '', candidate.name)}
        //                         className="col-span-1 bg-[#25D366] text-white py-5 rounded-[1.5rem] font-black hover:scale-[1.02] active:scale-95 transition-all duration-500 shadow-xl shadow-green-500/10 flex items-center justify-center"
        //                         title="Contact WhatsApp"
        //                       >
        //                         <MessageCircle size={20} />
        //                       </button>
        //                       <button
        //                         onClick={() => setSelectedPresentationCandidate(candidate)}
        //                         className="col-span-1 bg-gradient-to-br from-purple-500 to-pink-500 text-white py-5 rounded-[1.5rem] font-black hover:scale-[1.02] active:scale-95 transition-all duration-500 shadow-xl shadow-purple-500/10 flex items-center justify-center"
        //                         title="View Oral Presentation"
        //                       >
        //                         <Camera size={20} />
        //                       </button>
        //                     </div>
        //                   </div>
        //                 </motion.div>
        //               ))}
        //             </div>
        //           </motion.div>
        //         ))}
        //       </div>
        //     </div>
        //     <AnimatePresence>
        //       {selectedPresentationCandidate && (
        //         <motion.div
        //           className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-8"
        //           initial={{ opacity: 0 }}
        //           animate={{ opacity: 1 }}
        //           exit={{ opacity: 0 }}
        //         >
        //           <motion.div
        //             initial={{ scale: .9, opacity: 0 }}
        //             animate={{ scale: 1, opacity: 1 }}
        //             exit={{ scale: .9, opacity: 0 }}
        //             className="bg-white rounded-[2rem] w-full max-w-4xl p-8 relative"
        //           >

        //             <button
        //               onClick={() => setSelectedPresentationCandidate(null)}
        //               className="absolute right-6 top-6"
        //             >
        //               <X size={24} />
        //             </button>

        //             <h2 className="text-3xl font-black text-[#173E7D] mb-8">
        //               Oral Presentation
        //             </h2>

        //             <OralPresentationViewer
        //               candidateId={selectedPresentationCandidate.id}
        //             />

        //           </motion.div>
        //         </motion.div>
        //       )}
        //     </AnimatePresence>
        //     </>
        //   );
        case 'sourcing-ia': {
          // Corporate-only, and the server enforces the same rule on
          // /candidates/directory — unlocking it here alone would only reach
          // a 403.
          if (!access.sourcingIA) {
            return (
              <TierLockedScreen
                title="Base de CV"
                description="Recherchez tous les candidats de la plateforme ayant téléversé un CV, y compris ceux qui n'ont pas postulé à vos offres. Réservé au plan Corporate."
                requiredTier="Corporate"
                icon={UsersIcon}
                onUpgrade={() => setActiveTab('subscription')}
              />
            );
          }

          return (
            <CandidateDirectory
              isRTL={isRTL}
              lt={lt}
              onOpenCv={(candidateId) =>
                openSignedCv(() => candidateProfileService.getCandidateCvFile(candidateId))
              }
              onDownloadCv={(candidate) =>
                downloadCvById(
                  candidate.id,
                  [candidate.user.firstName, candidate.user.lastName]
                    .filter(Boolean)
                    .join(' ')
                    .trim() || candidate.user.email
                )
              }
            />
          );
        }

        case 'analytics-wilaya':
          return (
            <div className="space-y-10">
              <div className={isRTL ? 'text-right' : ''}>
                <div className={`flex items-center gap-3 mb-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <h2 className="text-4xl font-display font-black text-[#173E7D] tracking-tight">
                    {lt('Talent heatmap', 'Carte de Chaleur des Talents', 'خريطة المواهب')}
                  </h2>
                  <PremiumBadge />
                </div>
                <p className="text-gray-500 font-medium max-w-2xl">
                  {lt(
                    'Where qualified candidates are concentrated across Algeria.',
                    'La concentration des candidats qualifiés par région en Algérie.',
                    'توزع المترشحين المؤهلين حسب الولاية.'
                  )}
                </p>
              </div>

              <div className="bg-white rounded-[3rem] border border-dashed border-gray-200 py-20 px-8 text-center">
                <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 text-[#173E7D]/40 flex items-center justify-center">
                  <MapPin size={30} />
                </div>
                <h3 className="text-xl font-black text-[#173E7D] mt-6">
                  {lt('Not enough data yet', 'Pas encore assez de données', 'لا توجد بيانات كافية')}
                </h3>
                <p className="text-gray-400 font-medium mt-3 max-w-md mx-auto">
                  {lt(
                    'Regional figures will appear here once enough candidates have applied to your offers.',
                    "Les statistiques régionales apparaîtront ici lorsque suffisamment de candidats auront postulé à vos offres.",
                    'ستظهر الإحصائيات الجهوية بمجرد ترشح عدد كافٍ من المترشحين.'
                  )}
                </p>
              </div>
            </div>
          );
        case 'subscription':
          return (
            <div className="space-y-10">
              <div className={isRTL ? 'text-right' : ''}>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-display font-black text-[#173E7D] tracking-tight">
                  {lt('Subscription', 'Abonnement', 'الاشتراك')}
                </h2>
                <p className="text-gray-500 mt-1 font-medium">
                  {lt(
                    'Choose the plan that fits your growth.',
                    'Choisissez le plan qui correspond à vos besoins de croissance.',
                    'اختر الباقة التي تناسب نموك.'
                  )}
                </p>
              </div>

              {/* What they already have, before what they could buy. Reads its
                  own figures from the server rather than from dashboard state,
                  so the plan, the term and the annonces left are the stored
                  ones and not a second copy that can drift out of step. */}
              <SubscriptionStatus
                language={language === 'ar' ? 'ar' : 'fr'}
                onBuyPostings={() =>
                  buyPostingsRef.current?.scrollIntoView({
                    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                      ? 'auto'
                      : 'smooth',
                    block: 'start',
                  })
                }
              />

              {/* The same cards as the home page and the login chooser, from
                  the same RECRUITER_PLANS data. This page used to hand-write
                  its own, listing different plan names and features, so what a
                  recruiter compared before signing up did not match what they
                  found once inside. */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-8 items-stretch">
                {RECRUITER_PLANS.map((plan) => {
                  const pricing = HOME_PLAN_PRICING[plan.tier];
                  const isCurrent = plan.tier === recruiterTier;

                  return (
                    <div key={plan.tier} className="relative flex">
                      {isCurrent && (
                        <span className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full bg-emerald-500 text-white text-[10px] font-black uppercase tracking-[0.2em] shadow-lg whitespace-nowrap">
                          {lt('Your plan', 'Votre plan', 'باقتك')}
                        </span>
                      )}
                      <RecruiterPlanCard
                        plan={plan}
                        language={language === 'ar' ? 'ar' : 'fr'}
                        size="lg"
                        price={pricing.price}
                        priceSuffix={pricing.suffix}
                        /* Only the paid tier, as on the home page. This was
                           passed unconditionally, so Gratuit and Corporate
                           both wore a "Meilleur choix" badge — and on the
                           plan they are already on it collided with the
                           "Votre plan" pill above it. */
                        featuredLabel={
                          plan.tier === 'paid' && !isCurrent
                            ? lt('Best choice', 'Meilleur choix', 'الخيار الأفضل')
                            : undefined
                        }
                        ctaLabel={
                          isCurrent
                            ? lt('Current plan', 'Plan actuel', 'الباقة الحالية')
                            : language === 'ar'
                              ? pricing.ctaAr
                              : pricing.cta
                        }
                        onSelect={() => {
                          // The free tier needs no checkout, and there is
                          // nothing to buy on the plan already held.
                          if (isCurrent || plan.tier === 'free') return;

                          // Corporate is priced per client, so it opens a
                          // conversation rather than a card form.
                          if (plan.tier === 'corporate') {
                            openCorporateEnquiry();
                            return;
                          }

                          // Premium is sold as packs, so let them pick one
                          // first. The pack card carries its own checkout.
                          buyPostingsRef.current?.scrollIntoView({
                            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
                              ? 'auto'
                              : 'smooth',
                            block: 'start',
                          });
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Receipts live beside the thing that produces them. */}
              <InvoiceList
                language={language === 'ar' ? 'ar' : 'fr'}
                refreshKey={invoicesVersion}
              />

              {/* Pay-per-posting. Sits under the plans because it is an
                  alternative to a subscription, not a fourth plan. */}
              <div
                ref={buyPostingsRef}
                className="bg-white rounded-[2.5rem] border border-gray-100 shadow-sm p-5 sm:p-8 md:p-10 scroll-mt-28"
              >
                <div className={`flex flex-wrap items-end justify-between gap-6 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className={isRTL ? 'text-right' : ''}>
                    <h3 className="text-2xl font-display font-black text-[#173E7D] tracking-tight">
                      {lt('Buy job postings', "Acheter des annonces", 'شراء إعلانات')}
                    </h3>
                    <p className="text-gray-500 font-medium mt-1 max-w-lg">
                      {lt(
                        'Pay per posting instead of subscribing. The more you buy, the less each one costs.',
                        "Payez à l'annonce plutôt que de vous abonner. Plus le pack est grand, moins l'annonce coûte cher.",
                        'ادفع لكل إعلان بدل الاشتراك. كلما زاد العدد انخفض السعر.'
                      )}
                    </p>
                  </div>

                  <div className={isRTL ? 'text-right' : 'text-right'}>
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em]">
                      {lt('Total', 'Total', 'المجموع')}
                    </p>
                    {/* Updates the moment a pack is chosen. */}
                    <p dir="ltr" className="text-3xl sm:text-4xl md:text-5xl font-display font-black text-[#173E7D] tracking-tighter leading-none mt-1">
                      {selectedPack.label}
                      <span className="text-lg font-bold text-gray-400 ml-2">DA</span>
                    </p>
                    <p dir="ltr" className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mt-1.5">
                      {lt(
                        `${packUnitPrice(selectedPack).toLocaleString('fr-FR')} DA per posting`,
                        `${packUnitPrice(selectedPack).toLocaleString('fr-FR')} DA l'annonce`,
                        `${packUnitPrice(selectedPack).toLocaleString('fr-FR')} دج للإعلان`
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-8">
                  {ANNONCE_PACKS.map((pack) => {
                    const active = selectedPack.id === pack.id;
                    const saving = packSavingPercent(pack);

                    return (
                      <button
                        key={pack.id}
                        onClick={() => setSelectedPack(pack)}
                        aria-pressed={active}
                        className={`relative text-left p-6 rounded-[1.75rem] border-2 transition-all ${
                          active
                            ? 'border-[#F68D58] bg-[#FFF6F1] shadow-lg shadow-orange-500/10'
                            : 'border-gray-100 hover:border-gray-200 bg-white'
                        }`}
                      >
                        {saving > 0 && (
                          <span className="absolute -top-3 right-4 px-3 py-1 rounded-full bg-emerald-500 text-white text-[10px] font-black uppercase tracking-widest shadow">
                            -{saving}%
                          </span>
                        )}

                        <p className={`text-[10px] font-black uppercase tracking-[0.2em] ${active ? 'text-[#F68D58]' : 'text-gray-400'}`}>
                          {lt(`Pack ${pack.jobs}`, `Pack ${pack.jobs}`, `باقة ${pack.jobs}`)}
                        </p>
                        <p className="text-2xl font-display font-black text-[#173E7D] tracking-tight mt-2">
                          {lt(
                            `${pack.jobs} ${pack.jobs > 1 ? 'postings' : 'posting'}`,
                            `${pack.jobs} ${pack.jobs > 1 ? 'annonces' : 'annonce'}`,
                            arabicAnnonces(pack.jobs)
                          )}
                        </p>
                        <p dir="ltr" className="text-sm font-bold text-gray-500 mt-1">
                          {pack.label} DA
                        </p>
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={() => {
                    handleBuyPack();
                  }}
                  disabled={startingCheckout}
                  className="w-full mt-8 py-4 sm:py-5 rounded-[1.5rem] bg-[#F68D58] text-white font-black text-[11px] sm:text-[12px] uppercase tracking-wide sm:tracking-[0.2em] hover:bg-[#173E7D] transition-all shadow-lg shadow-orange-500/20 disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {startingCheckout
                    ? lt('Redirecting…', 'Redirection…', 'جارٍ التحويل…')
                    : lt(
                        `Pay ${selectedPack.label} DA`,
                        `Payer ${selectedPack.label} DA`,
                        `ادفع ${selectedPack.label} دج`
                      )}
                </button>
              </div>
            </div>
          );

        case 'post-job':
          return (
            <div className="bg-white rounded-[2rem] shadow-sm border border-gray-100 p-6 sm:p-8 lg:p-12 space-y-12">
              <div className={`flex items-center gap-6 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <div className="w-16 h-16 bg-gray-50 rounded-2xl flex items-center justify-center text-gray-400">
                  <PlusCircle size={32} />
                </div>
                <div className={isRTL ? 'text-right' : ''}>
                  <h2 className="text-3xl font-display font-bold text-[#173E7D]">{t('postJob')}</h2>
                  <p className="text-gray-500 mt-1">{lt("Fill in the details to attract the best candidates", "Remplissez les détails pour attirer les meilleurs candidats", "املأ التفاصيل لجذب أفضل المترشحين")}</p>
                </div>
              </div>

              {/* What this plan may still publish, from the server's own
                  quota rather than a second opinion computed here. */}
              {postingQuota && (
                <div
                  className={`rounded-2xl border p-5 flex flex-wrap items-center gap-4 ${
                    postingQuota.canPublish
                      ? 'border-gray-100 bg-gray-50/60'
                      : 'border-amber-200 bg-amber-50'
                  } ${isRTL ? 'flex-row-reverse text-right' : ''}`}
                >
                  <div className="flex-1 min-w-[220px]">
                    <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400">
                      {lt('Your offers', 'Vos offres', 'عروضك')}
                    </p>
                    <p className="font-black text-[#173E7D] mt-1">
                      {postingQuota.remaining === null
                        ? lt('Unlimited postings', 'Publications illimitées', 'نشر غير محدود')
                        : lt(
                            `${postingQuota.remaining} posting(s) remaining`,
                            `${postingQuota.remaining} annonce(s) restante(s)`,
                            postingQuota.remaining === 0
                              ? 'لم يتبقَ لديك أي إعلان'
                              : `يتبقى لديك ${arabicAnnonces(postingQuota.remaining)}`

                          )}
                    </p>
                    {postingQuota.reason && (
                      <p className="text-sm text-amber-800 font-medium mt-1.5">{postingQuota.reason}</p>
                    )}
                  </div>

                  {!postingQuota.canPublish && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('subscription')}
                      className="px-6 py-3 rounded-full bg-[#F68D58] text-white font-black text-[10px] uppercase tracking-widest hover:bg-[#173E7D] transition-all"
                    >
                      {lt('Buy postings', 'Acheter des annonces', 'شراء إعلانات')}
                    </button>
                  )}
                </div>
              )}

              <form onSubmit={handlePostJob} className="space-y-10">
                <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                  <label className="text-sm font-bold text-gray-900">{t('position')} *</label>
                  <input 
                    type="text" 
                    required
                    placeholder="ex: Développeur Full Stack Senior" 
                    value={newJobData.title}
                    onChange={(e) => setNewJobData({...newJobData, title: e.target.value})}
                    className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`} 
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-bold text-gray-900">{t('sector')} *</label>
                    <select 
                      value={newJobData.sector}
                      onChange={(e) => setNewJobData({...newJobData, sector: e.target.value})}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                    >
                      {/* Value is the JobCategory id, which is what the API
                          stores. The old labels were display text that went
                          nowhere. */}
                      <option value="">
                        {lt("Choose a sector", "Choisir un secteur", "اختر قطاعًا")}
                      </option>
                      {sectors.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-bold text-gray-900">{lt("Wilaya *", "Wilaya *", "الولاية *")}</label>
                    <select 
                      value={newJobData.wilaya}
                      onChange={(e) => setNewJobData({...newJobData, wilaya: e.target.value})}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                    >
                      {/* Without this, a candidate who has never chosen one is
                      shown Adrar and looks like they picked it. */}
                  <option value="">
                    {lt('Select your wilaya', 'Sélectionnez votre wilaya', 'اختر ولايتك')}
                  </option>
                  {WILAYAS.map(w => <option key={w} value={w}>{w}</option>)}
                    </select>
                  </div>
                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-bold text-gray-900">{t('contractType')} *</label>
                    <select 
                      value={newJobData.type}
                      onChange={(e) => setNewJobData({...newJobData, type: e.target.value})}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                    >
                      <option value="Temps plein">{lt("Full time", "Temps plein", "دوام كامل")}</option>
                      <option value="Temps partiel">{lt("Part time", "Temps partiel", "دوام جزئي")}</option>
                      <option value="Freelance">{lt("Freelance", "Freelance", "عمل حر")}</option>
                      <option value="Stage">{lt("Internship", "Stage", "تربص")}</option>
                      <option value="CDI">{lt("Permanent (CDI)", "CDI", "عقد دائم")}</option>
                      <option value="CDD">{lt("Fixed term (CDD)", "CDD", "عقد محدد المدة")}</option>
                    </select>
                  </div>
                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-bold text-gray-900">{lt("Experience level *", "Niveau d'expérience *", "مستوى الخبرة *")}</label>
                    <select 
                      value={newJobData.experience}
                      onChange={(e) => setNewJobData({...newJobData, experience: e.target.value})}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                    >
                      <option value="Débutant (0-2 ans)">{lt("Junior (0-2 yrs)", "Débutant (0-2 ans)", "مبتدئ (0-2 سنوات)")}</option>
                      <option value="Confirmé (3-5 ans)">{lt("Mid-level (3-5 yrs)", "Confirmé (3-5 ans)", "متمرس (3-5 سنوات)")}</option>
                      <option value="Senior (5-10 ans)">{lt("Senior (5-10 yrs)", "Senior (5-10 ans)", "خبير (5-10 سنوات)")}</option>
                      <option value="Expert (10+ ans)">{lt("Expert (10+ yrs)", "Expert (10+ ans)", "خبير أول (أكثر من 10 سنوات)")}</option>
                    </select>
                  </div>
                </div>

                <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                  <label className="text-sm font-bold text-gray-900">{lt("Job description *", "Description du poste *", "وصف المنصب *")}</label>
                  <RichTextEditor
                    lt={lt}
                    isRTL={isRTL}
                    value={newJobData.descriptionDoc}
                    onChange={(descriptionDoc) => setNewJobData({ ...newJobData, descriptionDoc })}
                    placeholder={lt(
                      'Describe the role, the responsibilities and the working environment…',
                      "Décrivez le poste, les responsabilités et l'environnement de travail…",
                      'صف المنصب والمسؤوليات وبيئة العمل…'
                    )}
                  />
                </div>

                <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                  <label className="text-sm font-bold text-gray-900">{lt("Requirements (one per line)", "Exigences (une par ligne)", "المتطلبات (واحد في كل سطر)")}</label>
                  <textarea 
                    rows={4} 
                    placeholder="Maîtrise de React.js&#10;3+ ans d'expérience&#10;Français courant" 
                    value={newJobData.requirements}
                    onChange={(e) => setNewJobData({...newJobData, requirements: e.target.value})}
                    className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 resize-none ${isRTL ? 'text-right' : ''}`} 
                  />
                </div>

                <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                  <label className="text-sm font-bold text-gray-900">{lt("Benefits (one per line)", "Avantages (une par ligne)", "المزايا (واحدة في كل سطر)")}</label>
                  <textarea 
                    rows={4} 
                    placeholder="Assurance maladie&#10;Transport assuré&#10;Prime de performance" 
                    value={newJobData.benefits}
                    onChange={(e) => setNewJobData({...newJobData, benefits: e.target.value})}
                    className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 resize-none ${isRTL ? 'text-right' : ''}`} 
                  />
                </div>

                <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                  <label className="text-sm font-bold text-gray-900">{lt("Application deadline", "Date limite de candidature", "آخر أجل للترشح")}</label>
                  <input 
                    type="date" 
                    value={newJobData.deadline}
                    onChange={(e) => setNewJobData({...newJobData, deadline: e.target.value})}
                    className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`} 
                  />
                </div>

                <div className="pt-8 border-t border-gray-100 flex flex-col md:flex-row gap-4">
                  <button type="submit" className="flex-1 bg-[#0F172A] text-white px-12 py-5 rounded-full font-bold hover:bg-[#1e293b] transition-all shadow-xl shadow-slate-900/20 flex items-center justify-center gap-3">
                    {postingQuota && !postingQuota.canPublish
                      ? lt('No postings left', "Plus d'annonce disponible", 'لا يوجد إعلان متاح')
                      : "🚀 Publier l'offre"}
                  </button>
                  <button type="button" className="flex-1 bg-white text-gray-900 border border-gray-200 px-12 py-5 rounded-full font-bold hover:bg-gray-50 transition-all flex items-center justify-center gap-3">
                    Sauvegarder brouillon
                  </button>
                </div>
              </form>
            </div>
          );
        case 'profile': {
          // Only the owner edits. On a multi-account plan the other members
          // are recruiters working under the company, not administrators of
          // it — and the server enforces the same rule.
          const canEditCompany = companyRole === 'OWNER' || !companyRole;

          return (
            <div className="bg-white rounded-[3rem] shadow-sm border border-gray-100 p-6 sm:p-8 lg:p-12 space-y-12">
              <div className={isRTL ? 'text-right' : ''}>
                <h2 className="text-4xl font-display font-black text-[#173E7D] tracking-tight">{t('companyProfile')}</h2>
                <p className="text-gray-500 mt-1 font-medium">
                  {lt(
                    'Manage the company details candidates can see.',
                    "Gérez les informations de votre entreprise visibles par les candidats.",
                    'أدر معلومات شركتك الظاهرة للمترشحين.'
                  )}
                </p>
              </div>

              {loadingCompany ? (
                <div className="py-20 flex justify-center">
                  <span className="w-8 h-8 border-2 border-[#173E7D]/20 border-t-[#173E7D] rounded-full animate-spin" />
                </div>
              ) : (
                <>
                  {!canEditCompany && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-medium text-amber-800">
                      {lt(
                        'Only the company owner can edit this profile.',
                        "Seul le propriétaire de l'entreprise peut modifier ce profil.",
                        'يمكن لمالك الشركة فقط تعديل هذا الملف.'
                      )}
                    </div>
                  )}

                  <div className="flex flex-col md:flex-row gap-12">
                    <div className="flex flex-col items-center gap-4">
                      <div className="w-40 h-40 rounded-[2.5rem] overflow-hidden border-4 border-gray-50 shadow-lg group relative">
                        {/* The real stored logo. Initials when there is none —
                            never <img src="">, which makes the browser refetch
                            the page. */}
                        {company?.logo?.url ? (
                          <img src={company.logo.url} alt={`Logo ${company.name}`} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full bg-[#173E7D] text-white flex items-center justify-center font-black text-3xl">
                            {(companyForm.name || user?.email || '?').trim().charAt(0).toUpperCase()}
                          </div>
                        )}

                        {canEditCompany && (
                          <button
                            onClick={() => logoInputRef.current?.click()}
                            disabled={uploadingLogo}
                            className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white disabled:opacity-100 disabled:bg-black/60"
                          >
                            {uploadingLogo ? (
                              <span className="w-6 h-6 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            ) : (
                              <Camera size={24} />
                            )}
                          </button>
                        )}
                      </div>

                      <input
                        ref={logoInputRef}
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,.gif,image/*"
                        className="sr-only"
                        onChange={handleLogoChange}
                      />

                      <p className="text-xs font-black text-gray-400 uppercase tracking-widest">
                        {lt('Company logo', "Logo de l'entreprise", 'شعار الشركة')}
                      </p>
                      <p className="text-[11px] text-gray-400 font-medium">JPG, PNG, WEBP · 4 Mo max</p>
                    </div>

                    <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-black text-[#173E7D] uppercase tracking-widest">{t('company')}</label>
                    <input
                      type="text"
                      value={companyForm.name}
                      onChange={(e) => setCompanyForm({ ...companyForm, name: e.target.value })}
                      disabled={!canEditCompany}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold disabled:opacity-60 ${isRTL ? 'text-right' : ''}`}
                    />
                  </div>

                      <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                        <label className="text-sm font-black text-[#173E7D] uppercase tracking-widest">
                          {lt('Sector', 'Secteur', 'القطاع')}
                        </label>
                        {/* A fixed list, so companies stay comparable. This was
                            a free-text box pre-filled with "Technologie". */}
                        <select
                          value={companyForm.industry}
                          onChange={(e) => setCompanyForm({ ...companyForm, industry: e.target.value })}
                          disabled={!canEditCompany}
                          className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold disabled:opacity-60 ${isRTL ? 'text-right' : ''}`}
                        >
                          <option value="">{lt('Select a sector', 'Sélectionnez un secteur', 'اختر قطاعًا')}</option>
                          {COMPANY_SECTORS.map((sector) => (
                            <option key={sector} value={sector}>{sector}</option>
                          ))}
                        </select>
                      </div>

                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-black text-[#173E7D] uppercase tracking-widest">{lt('Website', 'Site Web', 'الموقع')}</label>
                    <input
                      type="url" placeholder="https://exemple.dz"
                      value={companyForm.website}
                      onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                      disabled={!canEditCompany}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold disabled:opacity-60 ${isRTL ? 'text-right' : ''}`}
                    />
                  </div>

                      <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                        <label className="text-sm font-black text-[#173E7D] uppercase tracking-widest">
                          {lt('Size', 'Taille', 'الحجم')}
                        </label>
                        <select
                          value={companyForm.size}
                          onChange={(e) => setCompanyForm({ ...companyForm, size: e.target.value })}
                          disabled={!canEditCompany}
                          className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold disabled:opacity-60 ${isRTL ? 'text-right' : ''}`}
                        >
                          <option value="">{lt('Not specified', 'Non précisée', 'غير محدد')}</option>
                          {COMPANY_SIZES.map((size) => (
                            <option key={size} value={size}>{size}</option>
                          ))}
                        </select>
                      </div>

                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-black text-[#173E7D] uppercase tracking-widest">{lt('City', 'Ville', 'المدينة')}</label>
                    <input
                      type="text"
                      value={companyForm.city}
                      onChange={(e) => setCompanyForm({ ...companyForm, city: e.target.value })}
                      disabled={!canEditCompany}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold disabled:opacity-60 ${isRTL ? 'text-right' : ''}`}
                    />
                  </div>

                      {/* The company's number, not the recruiter's. Always
                          left-to-right, even in Arabic: a phone number read
                          right-to-left is a different number. */}
                      <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                        <label className="text-sm font-black text-[#173E7D] uppercase tracking-widest">
                          {lt('Phone', 'Téléphone', 'الهاتف')}
                        </label>
                        <input
                          type="tel"
                          dir="ltr"
                          placeholder="0555 00 00 00"
                          value={companyForm.phone}
                          onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                          disabled={!canEditCompany}
                          className="w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold disabled:opacity-60"
                        />
                      </div>
                    </div>
                  </div>

                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-black text-[#173E7D] uppercase tracking-widest">
                      {lt('About the company', "À propos de l'entreprise", 'عن الشركة')}
                    </label>
                    <textarea
                      rows={4}
                      value={companyForm.description}
                      onChange={(e) => setCompanyForm({ ...companyForm, description: e.target.value })}
                      disabled={!canEditCompany}
                      placeholder={lt(
                        'What your company does, and what makes it a good place to work.',
                        "Ce que fait votre entreprise, et ce qui donne envie d'y travailler.",
                        'ما تقوم به شركتك وما يجعلها مكانًا جيدًا للعمل.'
                      )}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold resize-none disabled:opacity-60 ${isRTL ? 'text-right' : ''}`}
                    />
                  </div>

                  {canEditCompany && (
                    <div className="flex justify-stretch sm:justify-end pt-6 border-t border-gray-50">
                      <button
                        onClick={handleSaveCompany}
                        disabled={savingCompany}
                        className="w-full sm:w-auto bg-[#173E7D] text-white px-6 sm:px-12 py-3.5 sm:py-4 rounded-2xl font-black uppercase text-[11px] sm:text-sm tracking-wide sm:tracking-widest hover:bg-[#1e4fa1] transition-all shadow-lg shadow-blue-900/10 disabled:opacity-60"
                      >
                        {savingCompany
                          ? lt('Saving…', 'Enregistrement…', 'جارٍ الحفظ…')
                          : lt('Save changes', 'Sauvegarder les modifications', 'حفظ التعديلات')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        }

        case 'settings':
          return (
            <div className="space-y-8 pb-12">
              <div className={isRTL ? 'text-right' : ''}>
                <h2 className="text-4xl font-display font-bold text-[#173E7D] tracking-tight">{t('settings')}</h2>
                <p className="text-gray-500 mt-2">
                  {language === 'ar' 
                    ? 'إدارة تفضيلاتك وأمان حساب التوظيف الخاص بك.' 
                    : 'Gérez vos préférences et la sécurité de votre compte recruteur.'}
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                {/* Left Column - Navigation/Categories */}
                <div className="lg:col-span-1 space-y-4">
                  <div className="bg-white rounded-3xl border border-gray-100 p-4 shadow-sm sticky top-8">
                    <nav className="space-y-1">
                      {[
                        { id: 'general', icon: Globe, label: t('language') },
                        { id: 'security', icon: Lock, label: t('settings_new.accountSecurity') },
                        { id: 'notifications', icon: Bell, label: t('settings_new.notificationsPrefs') },
                        { id: 'privacy', icon: Shield, label: t('settings_new.privacy') },
                        { id: 'team', icon: UsersIcon, label: t('settings_new.team') },
                        { id: 'billing', icon: CreditCard, label: t('subscription') },
                        { id: 'history', icon: History, label: language === 'ar' ? 'سجل النشاط' : 'Historique' },
                        { id: 'help', icon: HelpCircle, label: t('settings_new.helpSupport') }
                      ].map((item) => (
                        <button
                          key={item.id}
                          onClick={() => setSettingsTab(item.id)}
                          className={`w-full flex items-center gap-4 px-6 py-4 rounded-2xl transition-all font-bold text-sm ${
                            isRTL ? 'flex-row-reverse text-right' : 'text-left'
                          } ${
                            settingsTab === item.id 
                              ? 'bg-[#173E7D] text-white shadow-lg shadow-blue-200/50' 
                              : 'hover:bg-gray-50 text-gray-500 hover:text-[#173E7D]'
                          }`}
                        >
                          <item.icon size={20} />
                          {item.label}
                        </button>
                      ))}
                    </nav>
                  </div>
                </div>

                {/* Right Column - Content */}
                <div className="lg:col-span-2 space-y-8">
                  {settingsTab === 'general' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                          <Globe size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{t('language')}</h3>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <button 
                          onClick={() => setLanguage('fr')}
                          className={`flex items-center justify-between p-6 rounded-2xl border-2 transition-all ${
                            language === 'fr' 
                              ? 'border-[#F68D58] bg-orange-50/50 shadow-lg shadow-orange-200/20' 
                              : 'border-gray-100 hover:border-gray-200 bg-white'
                          } ${isRTL ? 'flex-row-reverse' : ''}`}
                        >
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center shadow-sm text-2xl">🇫🇷</div>
                            <div className={isRTL ? 'text-right' : 'text-left'}>
                              <div className="font-bold text-[#173E7D] text-lg">{t('french')}</div>
                              <div className="text-xs text-gray-400">Français</div>
                            </div>
                          </div>
                          {language === 'fr' && (
                            <div className="w-6 h-6 bg-[#F68D58] rounded-full flex items-center justify-center text-white">
                              <CheckCircle2 size={14} />
                            </div>
                          )}
                        </button>

                        <button 
                          onClick={() => setLanguage('ar')}
                          className={`flex items-center justify-between p-6 rounded-2xl border-2 transition-all ${
                            language === 'ar' 
                              ? 'border-[#F68D58] bg-orange-50/50 shadow-lg shadow-orange-200/20' 
                              : 'border-gray-100 hover:border-gray-200 bg-white'
                          } ${isRTL ? 'flex-row-reverse' : ''}`}
                        >
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center shadow-sm text-2xl">🇩🇿</div>
                            <div className={isRTL ? 'text-right' : 'text-left'}>
                              <div className="font-bold text-[#173E7D] text-lg">{t('arabic')}</div>
                              <div className="text-xs text-gray-400">العربية</div>
                            </div>
                          </div>
                          {language === 'ar' && (
                            <div className="w-6 h-6 bg-[#F68D58] rounded-full flex items-center justify-center text-white">
                              <CheckCircle2 size={14} />
                            </div>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'team' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                            <UsersIcon size={24} />
                          </div>
                          <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.team')}</h3>
                        </div>
                        {/* Only an owner or an admin may invite. The button is
                            hidden rather than shown-and-refused, but the server
                            decides either way. */}
                        {!isInvitingMember && canManageTeam && (
                          <button
                            onClick={() => {
                              setIsInvitingMember(true);
                              setInviteError(null);
                              setInviteSent(null);
                            }}
                            className="px-6 py-3 bg-[#173E7D] text-white rounded-xl font-bold text-sm hover:bg-blue-800 transition-all flex items-center gap-2"
                          >
                            <Plus size={18} />
                            {t('settings_new.inviteMember')}
                          </button>
                        )}
                      </div>

                      {isInvitingMember && (
                        <motion.div 
                          initial={{ opacity: 0, y: -20 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-6 bg-blue-50/50 rounded-3xl border border-blue-100 space-y-4"
                        >
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-10 h-10 bg-white rounded-2xl flex items-center justify-center text-[#173E7D] shadow-sm">
                              <Mail size={20} />
                            </div>
                            <div className={`flex-1 ${isRTL ? 'text-right' : ''}`}>
                              <h4 className="font-bold text-[#173E7D]">{lt('Invite a new member', 'Inviter un nouveau membre', 'دعوة عضو جديد')}</h4>
                              <p className="text-xs text-gray-500">
                                {lt(
                                  'They receive a link by email, choose a password, and work on this account with you — the same offers, candidates and tools.',
                                  "La personne reçoit un lien par e-mail, choisit son mot de passe et travaille sur ce compte avec vous — mêmes offres, mêmes candidats, mêmes outils.",
                                  'سيصله رابط بالبريد، يختار كلمة مرور، ويعمل على هذا الحساب معك — نفس العروض والمرشحين والأدوات.'
                                )}
                              </p>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <input
                              type="email"
                              value={inviteEmail}
                              onChange={(e) => setInviteEmail(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') handleSendInvite(); }}
                              placeholder="email@exemple.com"
                              className={`px-6 py-3 rounded-xl border border-blue-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`}
                            />
                            {/* What the colleague may do. Recruteur is the
                                narrowest and the default, so an invitation sent
                                without a thought hands out the least. */}
                            <select
                              value={inviteRole}
                              onChange={(e) => setInviteRole(e.target.value as any)}
                              aria-label={lt('Access', 'Accès', 'الوصول')}
                              className={`px-6 py-3 rounded-xl border border-blue-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`}
                            >
                              {/* Full access first and selected by default: the
                                  point of inviting somebody is that they work
                                  on the account as an equal. The narrower two
                                  are there for an owner who wants to hand out
                                  less, not as the path of least resistance. */}
                              <option value="ADMIN">{lt('Full access — everything except owning the account', 'Accès complet — tout sauf la propriété du compte', 'وصول كامل — كل شيء ما عدا ملكية الحساب')}</option>
                              <option value="HR_MANAGER">{lt('HR manager — offers and candidates', 'Responsable RH — offres et candidats', 'مسؤول موارد بشرية — العروض والمرشحون')}</option>
                              <option value="RECRUITER">{lt('Recruiter — offers and candidates', 'Recruteur — offres et candidats', 'مسؤول توظيف — العروض والمرشحون')}</option>
                            </select>
                          </div>
                          <div className={`flex flex-wrap gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <button
                              onClick={handleSendInvite}
                              disabled={isSendingInvite || !inviteEmail.trim()}
                              className="px-8 py-3 bg-[#173E7D] text-white rounded-xl font-bold text-sm hover:bg-blue-800 transition-all disabled:opacity-50 flex items-center gap-2"
                            >
                              {isSendingInvite ? (
                                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                              ) : (
                                <Send size={18} />
                              )}
                              {isSendingInvite
                                ? lt('Sending…', 'Envoi…', 'جارٍ الإرسال…')
                                : lt('Send the invitation', "Envoyer l'invitation", 'إرسال الدعوة')}
                            </button>
                            <button
                              onClick={() => {
                                setIsInvitingMember(false);
                                setInviteEmail('');
                                setInviteError(null);
                              }}
                              className="px-6 py-3 bg-white text-gray-500 border border-gray-200 rounded-xl font-bold text-sm hover:bg-gray-50 transition-all"
                            >
                              {lt('Cancel', 'Annuler', 'إلغاء')}
                            </button>
                          </div>
                        </motion.div>
                      )}

                      {/* What actually happened, said plainly. The previous
                          version showed a mock-up of the email instead. */}
                      {inviteSent && (
                        <div className={`flex items-start gap-3 p-5 bg-emerald-50 border border-emerald-100 rounded-3xl ${isRTL ? 'flex-row-reverse text-right' : ''}`}>
                          <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                          <p className="text-sm font-bold text-emerald-800 min-w-0 break-words">
                            {lt(
                              `Invitation sent to ${inviteSent}. They have 7 days to accept it.`,
                              `Invitation envoyée à ${inviteSent}. La personne a 7 jours pour l'accepter.`,
                              `تم إرسال الدعوة إلى ${inviteSent}. أمامه 7 أيام لقبولها.`
                            )}
                          </p>
                        </div>
                      )}

                      {inviteError && (
                        <div className={`flex items-start gap-3 p-5 bg-red-50 border border-red-100 rounded-3xl ${isRTL ? 'flex-row-reverse text-right' : ''}`}>
                          <AlertCircle size={20} className="text-red-500 shrink-0 mt-0.5" />
                          <p className="text-sm font-bold text-red-700 min-w-0 break-words">{inviteError}</p>
                        </div>
                      )}

                      {/* Invitations still waiting.
                          This block used to read Firestore notifications and
                          offer "Donner accès", which recorded nothing at all.
                          These are the real rows, and cancelling one works. */}
                      {teamInvitations.length > 0 && (
                        <div className="space-y-4">
                          <h4 className={`text-sm font-black text-[#F68D58] uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                            {lt('Invitations pending', 'Invitations en attente', 'دعوات قيد الانتظار')}
                          </h4>
                          {teamInvitations.map((invitation) => (
                            <div key={invitation.id} className={`flex flex-wrap items-center justify-between gap-4 p-5 bg-orange-50 border border-orange-100 rounded-3xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className={`flex items-center gap-4 min-w-0 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-[#F68D58] shadow-sm shrink-0">
                                  <UserPlus size={24} />
                                </div>
                                <div className={`min-w-0 ${isRTL ? 'text-right' : ''}`}>
                                  <div className="font-bold text-[#173E7D] break-all">{invitation.email}</div>
                                  <div className="text-xs text-gray-500 font-medium">
                                    {COMPANY_ROLE_LABEL[invitation.role] ?? invitation.role}
                                    {' · '}
                                    {lt('expires', 'expire le', 'تنتهي في')}{' '}
                                    {new Date(invitation.expiresAt).toLocaleDateString('fr-FR')}
                                  </div>
                                </div>
                              </div>
                              {canManageTeam && (
                                <button
                                  onClick={() => handleRevokeInvitation(invitation.id)}
                                  disabled={teamBusyId === invitation.id}
                                  className="px-5 py-2.5 bg-white text-gray-600 border border-gray-200 rounded-xl font-bold text-sm hover:bg-gray-50 hover:text-red-600 transition-all disabled:opacity-50 shrink-0"
                                >
                                  {teamBusyId === invitation.id
                                    ? lt('Cancelling…', 'Annulation…', 'جارٍ الإلغاء…')
                                    : lt('Cancel', 'Annuler', 'إلغاء')}
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-4">
                        <h4 className={`text-sm font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                          {language === 'ar' ? 'أعضاء الفريق' : 'Membres de l\'équipe'}
                        </h4>
                        {/* The real members of this company.
                            This list was three invented colleagues — "Walid
                            Hadef", "Amine Ben", "Sara Dz" on @company.dz —
                            hardcoded in the dashboard and shown identically
                            to every account on the platform. */}
                        {loadingTeam && (
                          <p className="text-sm text-gray-400">{t('common.loading')}</p>
                        )}

                        {!loadingTeam && teamMembers.length === 0 && (
                          <p className="text-sm text-gray-400">
                            {lt(
                              'No member on this account yet.',
                              "Aucun membre sur ce compte pour le moment.",
                              'لا يوجد أعضاء في هذا الحساب بعد.'
                            )}
                          </p>
                        )}

                        {teamMembers.map((member) => (
                          <div key={member.id} className={`flex items-center justify-between p-4 bg-gray-50 rounded-2xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className="w-10 h-10 bg-white rounded-full flex items-center justify-center font-bold text-[#173E7D] shadow-sm shrink-0">
                                {member.name.charAt(0).toUpperCase()}
                              </div>
                              <div className={`min-w-0 ${isRTL ? 'text-right' : ''}`}>
                                <div className="font-bold text-[#173E7D] break-words">
                                  {member.name}
                                  {member.isYou && (
                                    <span className="ml-2 text-xs font-bold text-gray-400">
                                      ({lt('you', 'vous', 'أنت')})
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-gray-400 break-words">{member.email}</div>
                              </div>
                            </div>
                            <div className={`flex items-center gap-4 shrink-0 ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <span className="text-xs font-bold text-gray-500 bg-gray-200 px-3 py-1 rounded-full">
                                {COMPANY_ROLE_LABEL[member.role] ?? member.role}
                              </span>
                              <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-1 rounded-md ${member.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-600' : 'bg-orange-100 text-orange-600'}`}>
                                {member.status === 'ACTIVE'
                                  ? lt('Active', 'Actif', 'نشط')
                                  : lt('Pending', 'En attente', 'قيد الانتظار')}
                              </span>
                              {/* The owner cannot be removed — a company with
                                  no owner has nobody who can edit it or invite
                                  anybody back — and nobody removes themselves. */}
                              {canManageTeam && !member.isYou && member.role !== 'OWNER' && (
                                <button
                                  onClick={() => handleRemoveMember(member.id, member.name)}
                                  disabled={teamBusyId === member.id}
                                  title={lt('Remove from the account', 'Retirer du compte', 'إزالة من الحساب')}
                                  className="text-xs font-bold text-gray-400 hover:text-red-600 transition-colors disabled:opacity-50"
                                >
                                  {teamBusyId === member.id
                                    ? lt('Removing…', 'Retrait…', 'جارٍ الإزالة…')
                                    : lt('Remove', 'Retirer', 'إزالة')}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {settingsTab === 'help' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      {!helpAction ? (
                        <>
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                              <HelpCircle size={24} />
                            </div>
                            <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.helpSupport')}</h3>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {[
                              { id: 'help-center', title: t('settings_new.helpCenter'), desc: lt('Full guides and tutorials', 'Guides et tutoriels complets', 'أدلة ودروس كاملة'), icon: BookOpen },
                              { id: 'direct-support', title: t('settings_new.directSupport'), desc: lt('Contact our team 24/7', 'Contactez notre équipe 24/7', 'اتصل بفريقنا 24/7'), icon: MessageSquare },
                            ].map((item, i) => (
                              <button 
                                key={i} 
                                onClick={() => setHelpAction(item.id)}
                                className={`p-6 bg-gray-50 rounded-2xl hover:bg-gray-100 transition-all flex items-start gap-4 ${isRTL ? 'flex-row-reverse text-right' : 'text-left'}`}
                              >
                                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-[#173E7D] shadow-sm shrink-0">
                                  <item.icon size={20} />
                                </div>
                                <div>
                                  <div className="font-bold text-[#173E7D]">{item.title}</div>
                                  <div className="text-xs text-gray-400 mt-1">{item.desc}</div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </>
                      ) : helpAction === 'help-center' ? (
                        <div className="space-y-8">
                          <button onClick={() => setHelpAction(null)} className={`flex items-center gap-2 text-[#173E7D] font-bold hover:gap-3 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <ChevronLeft size={20} className={isRTL ? 'rotate-180' : ''} />
                            {language === 'ar' ? 'العودة' : 'Retour'}
                          </button>
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                              <BookOpen size={24} />
                            </div>
                            <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.helpCenter')}</h3>
                          </div>
                          <article className={`prose prose-blue max-w-none ${isRTL ? 'text-right' : ''}`}>
                            <h4 className="text-2xl font-bold text-[#173E7D]">{lt("How to use the Dar L'emploi platform", "Comment utiliser la plateforme Dar L'emploi", "كيفية استخدام منصة Dar L'emploi")}</h4>
                            <div className="mt-6 space-y-6 text-gray-600">
                              <p>
                                Bienvenue sur Dar L'emploi, la plateforme leader pour le recrutement en Algérie. 
                                Voici un guide rapide pour commencer :
                              </p>
                              <ul className="space-y-4 list-disc list-inside">
                                <li><strong>{lt("Post your offers:", "Publiez vos offres :", "انشر عروضك:")}</strong> Utilisez notre éditeur intuitif pour créer des offres d'emploi attrayantes.</li>
                                <li><strong>{lt("Manage applications:", "Gérez les candidatures :", "أدر الترشيحات:")}</strong> Suivez l'état de chaque candidat en temps réel dans votre tableau de bord.</li>
                                <li><strong>{lt("Use the AI:", "Utilisez l'IA :", "استخدم الذكاء الاصطناعي:")}</strong> Notre algorithme de filtrage intelligent vous aide à identifier les meilleurs profils en quelques secondes.</li>
                                <li><strong>{lt("Work as a team:", "Collaborez en équipe :", "اعمل ضمن فريق:")}</strong> Invitez vos collègues et gérez les accès pour un processus de recrutement fluide.</li>
                              </ul>
                            </div>
                          </article>
                        </div>
                      ) : (
                        <div className="space-y-8">
                          <button onClick={() => setHelpAction(null)} className={`flex items-center gap-2 text-[#173E7D] font-bold hover:gap-3 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <ChevronLeft size={20} className={isRTL ? 'rotate-180' : ''} />
                            {language === 'ar' ? 'العودة' : 'Retour'}
                          </button>
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                              <MessageSquare size={24} />
                            </div>
                            <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.directSupport')}</h3>
                          </div>
                          
                          <div className="space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                              <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                                <label className="text-xs font-black text-gray-400 uppercase tracking-widest">{lt("Email address", "Adresse Email", "البريد الإلكتروني")}</label>
                                <input 
                                  type="email" 
                                  value={contactEmail}
                                  onChange={(e) => setContactEmail(e.target.value)}
                                  placeholder="votre@email.com"
                                  className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`} 
                                />
                              </div>
                              <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                                <label className="text-xs font-black text-gray-400 uppercase tracking-widest">{lt("Subject", "Sujet", "الموضوع")}</label>
                                <input 
                                  type="text" 
                                  value={contactSubject}
                                  onChange={(e) => setContactSubject(e.target.value)}
                                  placeholder="Comment pouvons-nous vous aider ?"
                                  className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`} 
                                />
                              </div>
                            </div>
                            <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                              <label className="text-xs font-black text-gray-400 uppercase tracking-widest">
                                {lt('Message', 'Message', 'الرسالة')}
                              </label>
                              <textarea
                                rows={5}
                                value={contactMessage}
                                onChange={(e) => setContactMessage(e.target.value)}
                                maxLength={5000}
                                placeholder={lt(
                                  'Describe your problem…',
                                  'Décrivez votre problème…',
                                  'صف مشكلتك…'
                                )}
                                className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-gray-50/50 text-gray-700 font-medium resize-y ${isRTL ? 'text-right' : ''}`}
                              />
                            </div>

                            <button
                              onClick={handleSupportSubmit}
                              disabled={sendingSupport}
                              className="w-full py-5 bg-[#173E7D] text-white rounded-2xl font-black uppercase tracking-widest hover:bg-[#0A1118] transition-all shadow-xl shadow-blue-900/20 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              {sendingSupport
                                ? lt('Sending…', 'Envoi…', 'جارٍ الإرسال…')
                                : lt('Send message', 'Envoyer le message', 'إرسال الرسالة')}
                            </button>

                            <div className={`p-8 bg-blue-50 rounded-[2rem] text-[#173E7D] font-bold text-center ${isRTL ? 'text-right' : ''}`}>
                              <p className="text-2xl">{lt("Call us on:", "Contactez nous sur le :", "اتصل بنا على:")} <span dir="ltr" className="text-[#F68D58]">+213 542 98 23 46</span></p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {settingsTab === 'billing' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      {showBillingSuccess && (
                        <motion.div 
                          initial={{ opacity: 0, y: -20 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-6 bg-emerald-50 border border-emerald-100 rounded-3xl flex items-center gap-4 text-emerald-700 font-bold"
                        >
                          <CheckCircle2 className="shrink-0" />
                          <p>{billingSuccessMessage}</p>
                          <button onClick={() => setShowBillingSuccess(false)} className="ml-auto text-emerald-400 hover:text-emerald-600">
                            <X size={20} />
                          </button>
                        </motion.div>
                      )}
                      {billingView === 'current' ? (
                        <>
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-orange-50 text-[#F68D58] rounded-2xl flex items-center justify-center">
                              <CreditCard size={24} />
                            </div>
                            <h3 className="text-xl font-bold text-[#173E7D]">{t('subscription')}</h3>
                          </div>

                          {/* The real subscription, from the same component the
                              Abonnement page uses.

                              This panel used to be a mock-up: "Plan Pro" for
                              everyone whatever they had bought, a progress bar
                              at a fixed two thirds, "20 jours restants",
                              "Renouvellement le 15 Avril", and a Visa ending
                              4242 that belongs to nobody. Every recruiter and
                              every employee saw the same invented billing
                              details for their own account. It reads the
                              company's plan, its term and its usage, and says
                              so plainly where nothing is recorded. */}
                          <SubscriptionStatus
                            language={language === 'ar' ? 'ar' : 'fr'}
                            onBuyPostings={() => setBillingView('plans')}
                          />

                          <div className="pt-6 border-t border-gray-50">
                            <button
                              onClick={() => setBillingView('plans')}
                              className="w-full py-4 bg-[#173E7D] text-white rounded-2xl font-black uppercase tracking-widest hover:bg-blue-800 transition-all shadow-lg shadow-blue-900/10"
                            >
                              {lt('Change plan', 'Changer de formule', 'تغيير الخطة')}
                            </button>
                          </div>
                        </>
                      ) : billingView === 'plans' ? (
                        <div className="space-y-8">
                          <button onClick={() => setBillingView('current')} className={`flex items-center gap-2 text-[#173E7D] font-bold hover:gap-3 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <ChevronLeft size={20} className={isRTL ? 'rotate-180' : ''} />
                            {language === 'ar' ? 'العودة' : 'Retour'}
                          </button>
                          
                          <div className={isRTL ? 'text-right' : ''}>
                            <h3 className="text-2xl font-bold text-[#173E7D]">{lt('Choose your plan', 'Choisissez votre plan', 'اختر خطتك')}</h3>
                            <p className="text-gray-400">{lt('Select the package that fits your recruitment needs.', 'Sélectionnez le forfait qui correspond à vos besoins de recrutement.', 'اختر الباقة التي تناسب احتياجات توظيفك.')}</p>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                            {[
                              { id: 'Gratuit', name: 'Gratuit', price: '0', features: ["1 offre d'emploi gratuite"], icon: <Zap size={32} /> },
                              { id: 'Annonces', name: 'Annonces', price: '5 900', features: ["Publication d'offres payantes", 'Multi-comptes (Gestionnaire)'], popular: true, icon: <Briefcase size={32} /> },
                              { id: 'Corporate', name: 'Corporate', price: 'Sur mesure', features: ['Publication illimitée', 'Filtrage par IA Gemini', 'Répertoire CV & Support'], icon: <Building2 size={32} /> }
                            ].map((plan, i) => (
                              <motion.div 
                                key={plan.id}
                                initial={{ opacity: 0, y: 30 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: i * 0.1 }}
                                whileHover={{ y: -10 }}
                                className={`group relative bg-white p-6 sm:p-8 lg:p-10 rounded-[3.5rem] flex flex-col h-full border transition-all duration-500 overflow-hidden ${
                                  plan.popular 
                                    ? 'border-[#F68D58] shadow-[0_30px_60px_-15px_rgba(246,141,88,0.15)] z-10' 
                                    : 'border-gray-100 shadow-[0_30px_60px_-15px_rgba(0,0,0,0.03)] hover:shadow-[0_30px_60px_-15px_rgba(0,0,0,0.06)]'
                                }`}
                              >
                                {/* Decorative corner */}
                                <div className={`absolute top-0 right-0 w-24 h-24 rounded-bl-[3rem] -z-0 ${plan.popular ? 'bg-[#F68D58]/5' : 'bg-gray-50'}`} />

                                {plan.popular && (
                                  <div className="absolute top-6 right-6 bg-[#F68D58] text-white px-4 py-1.5 rounded-full text-[9px] font-black uppercase tracking-widest shadow-lg z-20">
                                    {lt('Most Popular', 'Populaire', 'الأكثر شعبية')}
                                  </div>
                                )}

                                <div className={`w-16 h-16 rounded-2xl flex items-center justify-center mb-8 shadow-inner group-hover:scale-110 transition-transform duration-500 relative z-10 ${
                                  plan.popular ? 'bg-orange-50 text-[#F68D58]' : 'bg-gray-50 text-gray-400'
                                }`}>
                                  {React.cloneElement(plan.icon as React.ReactElement, { size: 24 })}
                                </div>

                                <div className="relative z-10 mb-6">
                                  <h4 className="text-2xl font-black text-[#173E7D] mb-1 tracking-tight">{plan.name}</h4>
                                  <div dir="ltr" className="flex items-baseline gap-1">
                                    <span className={plan.price === 'Sur mesure' ? "text-2xl font-black text-[#173E7D] tracking-tighter uppercase" : "text-4xl font-black text-[#173E7D] tracking-tighter"}>{plan.price}</span>
                                    {plan.price !== 'Sur mesure' && <span className="text-gray-400 font-bold text-sm uppercase tracking-widest">DA</span>}
                                  </div>
                                  {plan.name === 'Annonces' && (
                                    <div className="mt-2 inline-flex px-3 py-1 bg-orange-100/50 text-[#F68D58] rounded-full text-[8px] font-black uppercase tracking-[0.2em] border border-orange-200/30">
                                      PAR OFFRE
                                    </div>
                                  )}
                                </div>

                                <ul className="relative z-10 space-y-4 mb-10 flex-1">
                                  {plan.features.map((f, i) => (
                                    <li key={i} className={`flex items-start gap-3 group/item ${isRTL ? 'flex-row-reverse' : ''}`}>
                                      <div className={`p-1 rounded-full shrink-0 mt-0.5 ${plan.popular ? 'bg-orange-50 text-[#F68D58]' : 'bg-emerald-50 text-emerald-500'}`}>
                                        <Check size={12} strokeWidth={4} />
                                      </div>
                                      <span className="text-xs font-bold text-gray-500">{f}</span>
                                    </li>
                                  ))}
                                </ul>

                                <button 
                                  onClick={() => {
                                    if (plan.id === 'Gratuit') {
                                      setBillingSuccessMessage(lt('Free plan activated successfully!', 'Plan Gratuit activé avec succès !', 'تم تفعيل الخطة المجانية بنجاح!'));
                                      setShowBillingSuccess(true);
                                      setBillingView('current');
                                    } else {
                                      setSelectedPlan(plan);
                                      setBillingView('payment');
                                    }
                                  }}
                                  className={`relative z-10 w-full py-5 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all duration-500 ${
                                    plan.popular 
                                      ? 'bg-[#F68D58] text-white shadow-lg shadow-orange-500/20 hover:bg-[#e57d47]' 
                                      : 'bg-white text-[#173E7D] border-2 border-[#173E7D] hover:bg-[#173E7D] hover:text-white'
                                  }`}
                                >
                                  {plan.id === 'Gratuit' ? lt('Activate', 'Activer', 'تفعيل') : lt('Choose', 'Choisir', 'اختيار')}
                                </button>
                              </motion.div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-8">
                          <button onClick={() => setBillingView('plans')} className={`flex items-center gap-2 text-[#173E7D] font-bold hover:gap-3 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <ChevronLeft size={20} className={isRTL ? 'rotate-180' : ''} />
                            {language === 'ar' ? 'العودة' : 'Retour'}
                          </button>

                          <div className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={isRTL ? 'text-right' : ''}>
                              <h3 className="text-2xl font-bold text-[#173E7D]">{lt('Secure Payment', 'Paiement Sécurisé', 'الدفع الآمن')}</h3>
                              <p className="text-gray-400">{lt('Complete your subscription to the plan', 'Complétez votre abonnement au plan', 'أكمل اشتراكك في باقة')} <span className="text-[#173E7D] font-bold">{selectedPlan?.name}</span></p>
                            </div>
                            <div className="text-right">
                              <div className="text-xs text-gray-400 uppercase font-black tracking-widest">{lt('Total to pay', 'Total à payer', 'إجمالي الدفع')}</div>
                              <div dir="ltr" className="text-3xl font-black text-[#F68D58]">{selectedPlan?.price} DA</div>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
                            {/* Payment Methods */}
                            <div className="space-y-6">
                              <h4 className={`font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>{lt('Choose a payment method', 'Choisir une méthode de paiement', 'اختر وسيلة الدفع')}</h4>
                              <div className="grid grid-cols-1 gap-4">
                                {[
                                  { id: 'EDAHABIA', name: 'EDAHABIA', icon: '💳' },
                                  { id: 'Baridimob', name: 'Baridimob', icon: '📱' },
                                  { id: 'CCP', name: 'CCP', icon: '🏦' }
                                ].map((method) => (
                                  <button 
                                    key={method.id}
                                    onClick={() => setPaymentMethod(method.id as any)}
                                    className={`p-6 rounded-2xl border-2 transition-all flex items-center justify-between ${paymentMethod === method.id ? 'border-[#F68D58] bg-orange-50/50' : 'border-gray-100 hover:border-gray-200 bg-white'} ${isRTL ? 'flex-row-reverse' : ''}`}
                                  >
                                    <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                      <div className="text-2xl">{method.icon}</div>
                                      <span className="font-bold text-[#173E7D]">{method.name}</span>
                                    </div>
                                    {paymentMethod === method.id && (
                                      <div className="w-6 h-6 bg-[#F68D58] rounded-full flex items-center justify-center text-white">
                                        <CheckCircle2 size={14} />
                                      </div>
                                    )}
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center justify-center gap-2 p-4 bg-gray-50 rounded-2xl border border-gray-100">
                                <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Powered by", "Propulsé par", "مدعوم بواسطة")}</span>
                                <span className="font-black text-[#173E7D] italic">Chargily Pay</span>
                              </div>
                            </div>

                            {/* Card Details */}
                            <div className="bg-gray-50 rounded-[2rem] p-8 border border-gray-100 space-y-6">
                              <h4 className={`font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>{language === 'ar' ? 'معلومات البطاقة' : 'Informations de la carte'}</h4>
                              
                              <div className="space-y-4">
                                <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{language === 'ar' ? 'رقم البطاقة' : 'Numéro de carte'}</label>
                                  <div className="relative">
                                    <input 
                                      type="text" 
                                      placeholder="0000 0000 0000 0000"
                                      value={cardInfo.number}
                                      onChange={(e) => setCardInfo({...cardInfo, number: e.target.value})}
                                      className={`w-full px-6 py-4 rounded-xl border border-gray-200 outline-none focus:border-[#F68D58] transition-all bg-white text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`}
                                    />
                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-300">
                                      <CreditCard size={20} />
                                    </div>
                                  </div>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                  <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{language === 'ar' ? 'تاريخ الانتهاء' : "Date d'expiration"}</label>
                                    <input 
                                      type="text" 
                                      placeholder="MM/YY"
                                      value={cardInfo.expiry}
                                      onChange={(e) => setCardInfo({...cardInfo, expiry: e.target.value})}
                                      className={`w-full px-6 py-4 rounded-xl border border-gray-200 outline-none focus:border-[#F68D58] transition-all bg-white text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`}
                                    />
                                  </div>
                                  <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                                    <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">CVC</label>
                                    <input 
                                      type="text" 
                                      placeholder="123"
                                      value={cardInfo.cvc}
                                      onChange={(e) => setCardInfo({...cardInfo, cvc: e.target.value})}
                                      className={`w-full px-6 py-4 rounded-xl border border-gray-200 outline-none focus:border-[#F68D58] transition-all bg-white text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`}
                                    />
                                  </div>
                                </div>

                                <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{language === 'ar' ? 'الاسم على البطاقة' : 'Nom sur la carte'}</label>
                                  <input 
                                    type="text" 
                                    placeholder="NOM PRENOM"
                                    value={cardInfo.name}
                                    onChange={(e) => setCardInfo({...cardInfo, name: e.target.value})}
                                    className={`w-full px-6 py-4 rounded-xl border border-gray-200 outline-none focus:border-[#F68D58] transition-all bg-white text-gray-700 font-bold ${isRTL ? 'text-right' : ''}`}
                                  />
                                </div>
                              </div>

                              <button 
                                onClick={() => {
                                  setBillingSuccessMessage(language === 'ar' ? 'تم الدفع بنجاح عبر Chargily Pay!' : 'Paiement effectué avec succès via Chargily Pay !');
                                  setShowBillingSuccess(true);
                                  setBillingView('current');
                                }}
                                disabled={!paymentMethod || !cardInfo.number}
                                className="w-full py-5 bg-[#F68D58] text-white rounded-2xl font-black uppercase tracking-widest hover:bg-[#e57d47] transition-all shadow-xl shadow-orange-900/20 disabled:opacity-50"
                              >
                                {language === 'ar' ? 'تأكيد الدفع' : 'Confirmer le paiement'}
                              </button>
                              
                              <div className="flex items-center justify-center gap-2 text-gray-400">
                                <Lock size={12} />
                                <span className="text-[10px] font-bold uppercase tracking-widest">{language === 'ar' ? 'دفع مشفر SSL 256 بت' : 'Paiement crypté SSL 256-bit'}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {settingsTab === 'security' && (
                    <div className="space-y-8">
                      <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                        <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                            <Lock size={24} />
                          </div>
                          <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.accountSecurity')}</h3>
                        </div>
                        
                        <div className="space-y-6">
                          {/* Changer le mot de passe */}
                          <div className="p-6 bg-gray-50 rounded-2xl space-y-4">
                            <div className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className={isRTL ? 'text-right' : ''}>
                                <div className="font-bold text-[#173E7D]">{t('settings_new.changePassword')}</div>
                                <div className="text-xs text-gray-400">
                                  {language === 'ar' ? 'آخر تغيير قبل 3 أشهر' : 'Dernière modification il y a 3 mois'}
                                </div>
                              </div>
                              <button 
                                onClick={() => setIsChangingPassword(!isChangingPassword)}
                                className="px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-[#173E7D] hover:bg-gray-100 transition-all"
                              >
                                {isChangingPassword ? (language === 'ar' ? 'إلغاء' : 'Annuler') : (language === 'ar' ? 'تغيير' : 'Modifier')}
                              </button>
                            </div>

                            {isChangingPassword && (
                              <div className="pt-4 border-t border-gray-200 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="space-y-2">
                                    <label className={`block text-xs font-bold text-gray-500 ${isRTL ? 'text-right' : ''}`}>
                                      {language === 'ar' ? 'كلمة المرور الجديدة' : 'Nouveau mot de passe'}
                                    </label>
                                    <input 
                                      type="password"
                                      value={newPassword}
                                      onChange={(e) => setNewPassword(e.target.value)}
                                      className={`w-full p-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#173E7D] outline-none text-sm ${isRTL ? 'text-right' : ''}`}
                                      placeholder="••••••••"
                                    />
                                  </div>
                                  <div className="space-y-2">
                                    <label className={`block text-xs font-bold text-gray-500 ${isRTL ? 'text-right' : ''}`}>
                                      {language === 'ar' ? 'تأكيد كلمة المرور' : 'Confirmation du mot de passe'}
                                    </label>
                                    <input 
                                      type="password"
                                      value={confirmPassword}
                                      onChange={(e) => setConfirmPassword(e.target.value)}
                                      className={`w-full p-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#173E7D] outline-none text-sm ${isRTL ? 'text-right' : ''}`}
                                      placeholder="••••••••"
                                    />
                                  </div>
                                </div>
                                <div className={`flex ${isRTL ? 'justify-start' : 'justify-end'}`}>
                                  <button 
                                    onClick={() => {
                                      if (!newPassword || !confirmPassword) {
                                        alert(language === 'ar' ? 'يرجى ملء جميع الحقول.' : 'Veuillez remplir tous les champs.');
                                        return;
                                      }
                                      if (newPassword !== confirmPassword) {
                                        alert(language === 'ar' ? 'كلمات المرور غير متطابقة.' : 'Les mots de passe ne correspondent pas.');
                                        return;
                                      }
                                      alert(language === 'ar' ? 'تم تحديث كلمة المرور بنجاح!' : 'Mot de passe mis à jour avec succès !');
                                      setIsChangingPassword(false);
                                      setNewPassword('');
                                      setConfirmPassword('');
                                    }}
                                    className="px-6 py-2 bg-[#173E7D] text-white rounded-xl text-sm font-bold hover:bg-blue-800 transition-all"
                                  >
                                    {language === 'ar' ? 'حفظ' : 'Enregistrer'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Authentification à deux facteurs */}
                          <div className={`p-6 bg-gray-50 rounded-2xl flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={isRTL ? 'text-right' : ''}>
                              <div className="font-bold text-[#173E7D]">{t('settings_new.twoFactor')}</div>
                              <div className="text-xs text-gray-400">
                                {language === 'ar' ? 'أضف طبقة أمان إضافية' : 'Ajoutez une couche de sécurité supplémentaire'}
                              </div>
                            </div>
                            <div className="w-12 h-6 bg-gray-200 rounded-full relative cursor-pointer">
                              <div className={`absolute ${isRTL ? 'right-1' : 'left-1'} top-1 w-4 h-4 bg-white rounded-full shadow-sm`} />
                            </div>
                          </div>

                          {/* Email de récupération */}
                          <div className={`p-6 bg-gray-50 rounded-2xl flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-gray-400 shadow-sm">
                                <Shield size={20} />
                              </div>
                              <div className={isRTL ? 'text-right' : 'text-left'}>
                                <div className="font-bold text-[#173E7D]">{lt("Recovery email", "Email de récupération", "بريد الاسترداد")}</div>
                                <div className="text-xs text-gray-400">walid***@gmail.com</div>
                              </div>
                            </div>
                            <button className="text-sm font-bold text-[#173E7D] hover:underline">{lt("Edit", "Modifier", "تعديل")}</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'notifications' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-orange-50 text-[#F68D58] rounded-2xl flex items-center justify-center">
                          <Bell size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.notificationsPrefs')}</h3>
                      </div>

                      <div className="space-y-8">
                        <div className="space-y-4">
                          <h4 className={`text-xs font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>{lt("Delivery channels", "Canaux de réception", "قنوات الاستقبال")}</h4>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {[
                              { label: "Email", icon: Mail, active: true },
                              { label: "Push", icon: Bell, active: true }
                            ].map((channel, i) => (
                              <button key={i} className={`flex items-center gap-3 p-4 rounded-2xl border-2 transition-all ${channel.active ? 'border-[#173E7D] bg-blue-50/30' : 'border-gray-100 hover:border-gray-200'} ${isRTL ? 'flex-row-reverse' : ''}`}>
                                <channel.icon size={18} className={channel.active ? 'text-[#173E7D]' : 'text-gray-400'} />
                                <span className={`font-bold text-sm ${channel.active ? 'text-[#173E7D]' : 'text-gray-400'}`}>{channel.label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-6">
                          <h4 className={`text-xs font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>{lt("Alert types", "Types d'alertes", "أنواع التنبيهات")}</h4>
                          {[
                            { label: "Nouvelles candidatures", desc: "Recevoir une alerte dès qu'un candidat postule", active: true }
                          ].map((pref, idx) => (
                            <div key={idx} className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className={isRTL ? 'text-right' : ''}>
                                <div className="font-bold text-[#173E7D]">{pref.label}</div>
                                <div className="text-xs text-gray-400">{pref.desc}</div>
                              </div>
                              <div className={`w-12 h-6 ${pref.active ? 'bg-emerald-500' : 'bg-gray-200'} rounded-full relative cursor-pointer transition-colors`}>
                                <div className={`absolute ${pref.active ? (isRTL ? 'left-1' : 'right-1') : (isRTL ? 'right-1' : 'left-1')} top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all`} />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'privacy' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-emerald-50 text-emerald-500 rounded-2xl flex items-center justify-center">
                          <Shield size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.privacy')}</h3>
                      </div>

                      <div className="space-y-6">
                        <div className={`flex items-center justify-between p-6 bg-gray-50 rounded-2xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className={isRTL ? 'text-right' : ''}>
                            <div className="font-bold text-[#173E7D]">{lt("Company visibility", "Visibilité de l'entreprise", "ظهور الشركة")}</div>
                            <div className="text-xs text-gray-400">{lt("Let candidates see your company profile", "Permettre aux candidats de voir votre profil entreprise", "السماح للمترشحين برؤية ملف شركتك")}</div>
                          </div>
                          <div className="w-12 h-6 bg-emerald-500 rounded-full relative cursor-pointer">
                            <div className={`absolute ${isRTL ? 'left-1' : 'right-1'} top-1 w-4 h-4 bg-white rounded-full shadow-sm`} />
                          </div>
                        </div>

                        <div className={`flex items-center justify-between p-6 bg-gray-50 rounded-2xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className={isRTL ? 'text-right' : ''}>
                            <div className="font-bold text-[#173E7D]">{lt("Anonymous data sharing", "Partage de données anonymes", "مشاركة بيانات مجهولة")}</div>
                            <div className="text-xs text-gray-400">{lt("Help us improve our services with anonymous statistics", "Aidez-nous à améliorer nos services avec des stats anonymes", "ساعدنا على تحسين خدماتنا بإحصائيات مجهولة")}</div>
                          </div>
                          <div className="w-12 h-6 bg-emerald-500 rounded-full relative cursor-pointer">
                            <div className={`absolute ${isRTL ? 'left-1' : 'right-1'} top-1 w-4 h-4 bg-white rounded-full shadow-sm`} />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'history' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-gray-50 text-gray-500 rounded-2xl flex items-center justify-center">
                          <History size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{lt("Activity history", "Historique d'activité", "سجل النشاط")}</h3>
                      </div>
                      
                      <div className="space-y-4">
                        {[
                          { action: "Nouvelle offre publiée", date: "Aujourd'hui, 14:30", device: "Chrome on macOS" },
                          { action: "Candidat filtré par IA", date: "Hier, 10:15", device: "Desktop App" },
                          { action: "Mise à jour du profil entreprise", date: "15 Mars, 16:45", device: "Safari on iPhone" }
                        ].map((item, idx) => (
                          <div key={idx} className={`p-4 border-b border-gray-50 flex justify-between items-center ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={isRTL ? 'text-right' : ''}>
                              <div className="font-bold text-[#173E7D]">{item.action}</div>
                              <div className="text-xs text-gray-400">{item.device}</div>
                            </div>
                            <div className="text-xs font-medium text-gray-400">{item.date}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}


                  {settingsTab === 'notifications' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-orange-50 text-[#F68D58] rounded-2xl flex items-center justify-center">
                          <Bell size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.notificationsPrefs')}</h3>
                      </div>

                      <div className="space-y-6">
                        {[
                          { label: "Nouvelles candidatures", desc: "Recevoir un email pour chaque nouveau candidat", active: true },
                          { label: "Alertes de sécurité", desc: "Notifications sur les connexions suspectes", active: true }
                        ].map((pref, idx) => (
                          <div key={idx} className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={isRTL ? 'text-right' : ''}>
                              <div className="font-bold text-[#173E7D]">{pref.label}</div>
                              <div className="text-xs text-gray-400">{pref.desc}</div>
                            </div>
                            <div className={`w-12 h-6 ${pref.active ? 'bg-emerald-500' : 'bg-gray-200'} rounded-full relative cursor-pointer transition-colors`}>
                              <div className={`absolute ${pref.active ? (isRTL ? 'left-1' : 'right-1') : (isRTL ? 'right-1' : 'left-1')} top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all`} />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {settingsTab === 'privacy' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-emerald-50 text-emerald-500 rounded-2xl flex items-center justify-center">
                          <Shield size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.privacy')}</h3>
                      </div>

                      <div className="space-y-6">
                        <div className={`flex items-center justify-between p-6 bg-gray-50 rounded-2xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className={isRTL ? 'text-right' : ''}>
                            <div className="font-bold text-[#173E7D]">{lt("Company visibility", "Visibilité de l'entreprise", "ظهور الشركة")}</div>
                            <div className="text-xs text-gray-400">{lt("Let candidates see your company profile", "Permettre aux candidats de voir votre profil entreprise", "السماح للمترشحين برؤية ملف شركتك")}</div>
                          </div>
                          <div className="w-12 h-6 bg-emerald-500 rounded-full relative cursor-pointer">
                            <div className={`absolute ${isRTL ? 'left-1' : 'right-1'} top-1 w-4 h-4 bg-white rounded-full shadow-sm`} />
                          </div>
                        </div>

                        <div className={`flex items-center justify-between p-6 bg-gray-50 rounded-2xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className={isRTL ? 'text-right' : ''}>
                            <div className="font-bold text-[#173E7D]">{lt("Analytics sharing", "Partage de données analytiques", "مشاركة بيانات التحليلات")}</div>
                            <div className="text-xs text-gray-400">{lt("Help us improve Dar L'emploi with anonymous data", "Aidez-nous à améliorer Dar L'emploi avec des données anonymes", "ساعدنا على تحسين Dar L'emploi ببيانات مجهولة")}</div>
                          </div>
                          <div className="w-12 h-6 bg-emerald-500 rounded-full relative cursor-pointer">
                            <div className={`absolute ${isRTL ? 'left-1' : 'right-1'} top-1 w-4 h-4 bg-white rounded-full shadow-sm`} />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'history' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-gray-50 text-gray-500 rounded-2xl flex items-center justify-center">
                          <History size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{language === 'ar' ? 'سجل النشاط' : 'Historique d\'activité'}</h3>
                      </div>
                      
                      <div className="space-y-4">
                        {[
                          { action: "Connexion réussie", date: "Aujourd'hui, 14:30", device: "Chrome on Windows" },
                          { action: "Offre publiée", date: "Hier, 10:15", device: "Web Dashboard" },
                          { action: "Mise à jour du profil", date: "15 Mars, 16:45", device: "Safari on Mac" },
                          { action: "Changement de mot de passe", date: "10 Mars, 09:00", device: "Web Dashboard" }
                        ].map((item, idx) => (
                          <div key={idx} className={`p-4 border-b border-gray-50 flex justify-between items-center ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={isRTL ? 'text-right' : ''}>
                              <div className="font-bold text-[#173E7D]">{item.action}</div>
                              <div className="text-xs text-gray-400">{item.device}</div>
                            </div>
                            <div className="text-xs font-medium text-gray-400">{item.date}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        default:
          return <div className="p-6 sm:p-8 lg:p-12 text-center text-gray-400">{lt("Page not found", "Page non trouvée", "الصفحة غير موجودة")}</div>;
      }
    }

    switch (activeTab) {
      case 'dashboard':
        return (
          <div className="space-y-8">
            <div className={`flex flex-col md:flex-row md:items-center justify-between gap-6 ${isRTL ? 'md:flex-row-reverse' : ''}`}>
              <div className={`min-w-0 ${isRTL ? 'text-right' : ''}`}>
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-display font-bold text-[#173E7D] tracking-tight break-words">
                  {t('welcome')}, {user?.displayName?.split(' ')[0] || (language === 'ar' ? 'باحث' : 'Chercheur')} ! 👋
                </h1>
                <p className="text-gray-500 mt-2 text-lg">{t('dashboardSubtitle')}</p>
              </div>
              <div className="flex items-center gap-4">
                <div className={`bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className="w-12 h-12 bg-orange-50 text-[#F68D58] rounded-xl flex items-center justify-center">
                    <TrendingUp size={24} />
                  </div>
                  <div className={isRTL ? 'text-right' : ''}>
                    {/* The real number of open offers. It said 12 regardless. */}
                    <div className="text-2xl font-bold text-[#173E7D]">{realJobs.length}</div>
                    <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">{t('availableOffers')}</div>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className={`bg-white p-8 rounded-3xl shadow-sm border border-gray-100 space-y-4 ${isRTL ? 'text-right' : ''}`}>
                <div className={`w-14 h-14 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center ${isRTL ? 'mr-0 ml-auto' : ''}`}>
                  <ClipboardList size={28} />
                </div>
                <h3 className="text-xl font-bold text-[#173E7D]">{t('applicationsTitle')}</h3>
                <p className="text-gray-400 text-sm">{t('applicationsCount', { count: myApplications.length })}</p>
                <button onClick={() => setActiveTab('applications')} className={`text-[#F68D58] font-bold text-sm flex items-center gap-2 hover:gap-3 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                  {t('viewAll')} <ChevronRight size={16} className={isRTL ? 'rotate-180' : ''} />
                </button>
              </div>
              <div className={`bg-white p-8 rounded-3xl shadow-sm border border-gray-100 space-y-4 ${isRTL ? 'text-right' : ''}`}>
                <div className={`w-14 h-14 bg-orange-50 text-[#F68D58] rounded-2xl flex items-center justify-center ${isRTL ? 'mr-0 ml-auto' : ''}`}>
                  <Bookmark size={28} />
                </div>
                <h3 className="text-xl font-bold text-[#173E7D]">{t('savedTitle')}</h3>
                <p className="text-gray-400 text-sm">{t('savedOffersCount', { count: savedJobs.length })}</p>
                <button onClick={() => setActiveTab('saved')} className={`text-[#F68D58] font-bold text-sm flex items-center gap-2 hover:gap-3 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                  {t('viewAll')} <ChevronRight size={16} className={isRTL ? 'rotate-180' : ''} />
                </button>
              </div>
              <div className={`bg-white p-8 rounded-3xl shadow-sm border border-gray-100 space-y-4 ${isRTL ? 'text-right' : ''}`}>
                <div className={`w-14 h-14 bg-green-50 text-green-600 rounded-2xl flex items-center justify-center ${isRTL ? 'mr-0 ml-auto' : ''}`}>
                  <Bell size={28} />
                </div>
                <h3 className="text-xl font-bold text-[#173E7D]">{t('alertsTitle')}</h3>
                <p className="text-gray-400 text-sm">{t('alertsCount', { count: notifications.filter((n) => !n.is_read).length })}</p>
                <button onClick={() => setActiveTab('notifications')} className={`text-[#F68D58] font-bold text-sm flex items-center gap-2 hover:gap-3 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}>
                  {t('viewAll')} <ChevronRight size={16} className={isRTL ? 'rotate-180' : ''} />
                </button>
              </div>
            </div>
          </div>
        );
      case 'jobs':
        /* The term, the wilaya and the contract type are applied by the
           server — see the effect above. What is left here is the sector,
           which this screen holds as a translated label while the API filters
           on a slug; matching it locally avoids inventing a mapping between
           the two. */
        const filteredJobs = realJobs.filter(
          (job) => !selectedSector || job.sector === selectedSector
        );

        const JOB_TYPES = language === 'ar' 
          ? ['دوام كامل', 'عقد محدد المدة', 'تدريب', 'عمل حر', 'تمهين']
          : ['CDI', 'CDD', 'Stage', 'Freelance', 'Apprentissage'];
        const SECTORS = language === 'ar'
          ? [
            'المعلوماتية / التكنولوجيا',
            'التصميم / الإبداع',
            'الإدارة / التسيير',
            'التسويق / الاتصال',
            'المالية / المحاسبة',
            'الصحة / الطب',
            'التعليم / التكوين',
            'البيع / التجارة'
          ]
          : [
            'Informatique / Technologie',
            'Design / Création',
            'Management / Gestion',
            'Marketing / Communication',
            'Finance / Comptabilité',
            'Santé / Médical',
            'Éducation / Formation',
            'Vente / Commerce'
          ];

        return (
          <div className="space-y-8">
            <div className={`flex justify-between items-end ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div>
                <h2 className="text-3xl font-display font-bold text-[#173E7D]">{t('jobs')}</h2>
                <p className="text-gray-500 mt-1">{t('jobsSubtitle')}</p>
              </div>
              <div className="text-sm font-bold text-[#F68D58] bg-orange-50 px-4 py-2 rounded-full">
                {/* The server's total, which counts every match rather than
                    only what is on this page. The sector filter still runs in
                    the browser, so while that one is narrowing the honest
                    number is the local one. */}
                {t('offersFound', {
                  count: selectedSector ? filteredJobs.length : jobsTotal,
                })}
              </div>
            </div>

            {/* A search that matched nothing was answered by similarity
                instead. Saying so is the difference between a helpful guess
                and results that look wrong for no reason. */}
            {jobsCorrected && searchQuery.trim() && (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
                {isRTL
                  ? `لا توجد نتيجة مطابقة لـ "${searchQuery.trim()}". هذه أقرب العروض.`
                  : `Aucun résultat exact pour « ${searchQuery.trim()} ». Voici les offres les plus proches.`}
              </p>
            )}

            {/* Main Search Bar */}
            <div className={`bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col md:flex-row items-center gap-4 ${isRTL ? 'md:flex-row-reverse' : ''}`}>
              <div className={`flex-1 flex items-center gap-4 w-full ${isRTL ? 'flex-row-reverse' : ''}`}>
                <Search className="text-gray-400 shrink-0" />
                <input 
                  type="text" 
                  placeholder={t('searchPlaceholder')} 
                  className={`w-full outline-none font-medium ${isRTL ? 'text-right' : ''}`}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <div className="hidden md:block h-8 w-px bg-gray-100" />
              <div className={`flex-1 flex items-center gap-4 w-full ${isRTL ? 'flex-row-reverse' : ''}`}>
                <MapPin className="text-gray-400 shrink-0" />
                <select 
                  className={`w-full outline-none font-medium bg-transparent appearance-none cursor-pointer ${isRTL ? 'text-right' : ''}`}
                  value={selectedWilaya}
                  onChange={(e) => setSelectedWilaya(e.target.value)}
                >
                  <option value="">{t('allWilayas')}</option>
                  {WILAYAS.map(w => <option key={w} value={w}>{w}</option>)}
                </select>
              </div>
              <button className="w-full md:w-auto bg-[#F68D58] text-white px-8 py-3 rounded-xl font-bold hover:bg-[#e57d47] transition-colors">
                {t('find')}
              </button>
            </div>

            {/* Filters Row */}
            <div className={`flex flex-wrap gap-4 items-center ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div className={`flex items-center gap-2 text-[#173E7D] font-bold ${isRTL ? 'ml-2' : 'mr-2'}`}>
                <Filter size={18} />
                <span className="text-sm uppercase tracking-wider">{t('filters')}:</span>
              </div>
              
              {/* Job Type Filter */}
              <select 
                className={`px-4 py-2 bg-white border border-gray-100 rounded-xl text-sm font-bold text-gray-600 outline-none focus:border-[#F68D58] transition-all cursor-pointer ${isRTL ? 'text-right' : ''}`}
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
              >
                <option value="">{t('contractType')}</option>
                {JOB_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>

              {/* Sector Filter */}
              <select 
                className={`px-4 py-2 bg-white border border-gray-100 rounded-xl text-sm font-bold text-gray-600 outline-none focus:border-[#F68D58] transition-all cursor-pointer ${isRTL ? 'text-right' : ''}`}
                value={selectedSector}
                onChange={(e) => setSelectedSector(e.target.value)}
              >
                <option value="">{t('sector')}</option>
                {SECTORS.map(s => <option key={s} value={s}>{s}</option>)}
              </select>

              {/* Clear Filters */}
              {(searchQuery || selectedWilaya || selectedType || selectedSector) && (
                <button 
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedWilaya('');
                    setSelectedType('');
                    setSelectedSector('');
                  }}
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-bold text-red-500 hover:bg-red-50 rounded-xl transition-all ${isRTL ? 'flex-row-reverse' : ''}`}
                >
                  <X size={16} />
                  {t('clear')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {filteredJobs.length > 0 ? (
                filteredJobs.map((job) => (
                  <JobCard 
                    key={job.id} 
                    job={job} 
                    isSaved={savedJobs.includes(job.id)} 
                    onToggleSave={toggleSaveJob} 
                  />
                ))
              ) : (
                <div className="bg-white p-20 rounded-[3rem] border border-dashed border-gray-200 flex flex-col items-center justify-center text-center space-y-4">
                  <div className="w-20 h-20 bg-gray-50 text-gray-300 rounded-full flex items-center justify-center">
                    <Search size={40} />
                  </div>
                  <h3 className="text-xl font-bold text-[#173E7D]">{t('noJobsFound')}</h3>
                  <p className="text-gray-400 max-w-xs">
                    {language === 'ar' 
                      ? 'حاول تعديل الفلاتر أو البحث للعثور على المزيد من الفرص.' 
                      : 'Essayez de modifier vos filtres ou votre recherche pour trouver plus d\'opportunités.'}
                  </p>
                  <button 
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedWilaya('');
                      setSelectedType('');
                      setSelectedSector('');
                    }}
                    className="px-8 py-3 bg-[#173E7D] text-white rounded-full font-bold hover:bg-[#0A1118] transition-all"
                  >
                    {t('resetFilters')}
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      case 'applications': {
        const dateFormat = isRTL ? 'ar' : 'fr-FR';

        return (
          <div className="space-y-8">
            <div className={`flex items-center justify-between gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div className={isRTL ? 'text-right' : ''}>
                <h2 className="text-3xl font-display font-bold text-[#173E7D]">{t('myApplications')}</h2>
                <p className="text-gray-500 mt-1 font-medium">
                  {loadingMyApplications
                    ? lt('Loading…', 'Chargement…', 'جارٍ التحميل…')
                    : lt(
                        `${myApplications.length} application(s)`,
                        `${myApplications.length} candidature(s)`,
                        `${myApplications.length} ترشيح`
                      )}
                </p>
              </div>
              <button
                onClick={loadMyApplications}
                disabled={loadingMyApplications}
                className="px-5 py-2.5 rounded-full border border-gray-200 text-gray-600 font-bold text-xs uppercase tracking-widest hover:bg-gray-50 transition-all disabled:opacity-50"
              >
                {lt('Refresh', 'Actualiser', 'تحديث')}
              </button>
            </div>

            {myApplicationsError && (
              <div role="alert" className={`flex gap-3 items-start rounded-2xl border border-red-200 bg-red-50 p-5 ${isRTL ? 'flex-row-reverse text-right' : ''}`}>
                <AlertCircle className="text-red-500 mt-0.5 shrink-0" size={20} />
                <p className="text-sm font-medium text-red-700">{myApplicationsError}</p>
              </div>
            )}

            {loadingMyApplications ? (
              <div className="bg-white rounded-3xl border border-gray-100 py-20 flex justify-center">
                <span className="w-8 h-8 border-2 border-[#173E7D]/20 border-t-[#173E7D] rounded-full animate-spin" />
              </div>
            ) : myApplications.length === 0 && !myApplicationsError ? (
              <div className="bg-white rounded-3xl border border-dashed border-gray-200 py-16 px-8 text-center">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-gray-50 text-gray-300 flex items-center justify-center">
                  <ClipboardList size={26} />
                </div>
                <h3 className="font-black text-[#173E7D] mt-5">
                  {lt('No applications yet', 'Aucune candidature', 'لا توجد ترشيحات')}
                </h3>
                <p className="text-gray-400 font-medium mt-2 max-w-sm mx-auto">
                  {lt(
                    'Applications you send will appear here so you can track their progress.',
                    'Les candidatures que vous envoyez apparaîtront ici pour que vous puissiez suivre leur avancement.',
                    'ستظهر ترشيحاتك هنا لتتمكن من متابعتها.'
                  )}
                </p>
                <button
                  onClick={() => setActiveTab('jobs')}
                  className="mt-7 px-8 py-3.5 rounded-full bg-[#173E7D] text-white font-black text-[11px] uppercase tracking-widest hover:bg-[#F68D58] transition-all"
                >
                  {lt('Browse jobs', 'Explorer les offres', 'تصفح العروض')}
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className={`w-full ${isRTL ? 'text-right' : 'text-left'}`}>
                    <thead className="bg-gray-50 border-b border-gray-100">
                      <tr>
                        <th className="px-8 py-4 text-[11px] font-black text-gray-400 uppercase tracking-widest">{t('company')}</th>
                        <th className="px-8 py-4 text-[11px] font-black text-gray-400 uppercase tracking-widest">{t('position')}</th>
                        <th className="px-8 py-4 text-[11px] font-black text-gray-400 uppercase tracking-widest">{lt('Location', 'Localisation', 'الموقع')}</th>
                        <th className="px-8 py-4 text-[11px] font-black text-gray-400 uppercase tracking-widest">{t('date')}</th>
                        <th className="px-8 py-4 text-[11px] font-black text-gray-400 uppercase tracking-widest">{lt('Status', 'Statut', 'الحالة')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {myApplications.map((application) => {
                        const status = candidateStatusLabel(application.status);
                        const job = application.job;

                        return (
                          <tr key={application.id} className="hover:bg-gray-50/50 transition-colors">
                            <td className="px-8 py-6 font-bold text-[#173E7D]">
                              {job?.company?.name ?? lt('Company', 'Entreprise', 'شركة')}
                            </td>
                            <td className="px-8 py-6 text-gray-600 font-medium">
                              {job?.title ?? '—'}
                            </td>
                            <td className="px-8 py-6 text-gray-500 text-sm">
                              {job?.location || job?.wilaya || '—'}
                            </td>
                            <td className="px-8 py-6 text-gray-400 text-sm whitespace-nowrap">
                              {new Date(application.appliedAt).toLocaleDateString(dateFormat, {
                                day: '2-digit',
                                month: 'long',
                                year: 'numeric',
                              })}
                            </td>
                            <td className="px-8 py-6">
                              <span className={`inline-block px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-wider border ${status.className}`}>
                                {status.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      }
      case 'profile':
        return (
          <div className="bg-white rounded-[2rem] shadow-sm border border-gray-100 p-6 sm:p-8 lg:p-12 space-y-12">
            <div className={`flex flex-col md:flex-row justify-between items-start gap-8 ${isRTL ? 'md:flex-row-reverse' : ''}`}>
              <div className={`space-y-4 min-w-0 ${isRTL ? 'text-right' : ''}`}>
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-display font-bold text-[#173E7D] tracking-tight break-words">{profileData.name}</h2>
                <p className="text-gray-400 font-medium break-words">{profileData.email}</p>
                {/* Rendered only when set — an empty chip is worse than none,
                    and these used to show a job title and city the candidate
                    had never entered. */}
                {(profileData.jobTitle || profileData.location) && (
                  <div className={`flex gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                    {profileData.jobTitle && (
                      <span className="px-4 py-1.5 bg-blue-50 text-[#173E7D] text-xs font-bold rounded-full">{profileData.jobTitle}</span>
                    )}
                    {profileData.location && (
                      <span className="px-4 py-1.5 bg-gray-50 text-gray-500 text-xs font-bold rounded-full">{profileData.location}</span>
                    )}
                  </div>
                )}
              </div>
              <button
                onClick={handleChangePhotoClick}
                disabled={uploadingAvatar}
                className="px-8 py-3.5 rounded-full border border-gray-200 text-gray-700 font-bold hover:bg-gray-50 transition-all disabled:opacity-60"
              >
                {uploadingAvatar
                  ? (language === 'ar' ? 'جارٍ الرفع...' : 'Envoi en cours...')
                  : (language === 'ar' ? 'تغيير الصورة' : 'Modifier la photo')}
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={handleAvatarFileChange}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
              <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                <label className="text-sm font-bold text-gray-900">{t('fullName')}</label>
                <input 
                  type="text" 
                  value={profileData.name}
                  onChange={(e) => setProfileData({...profileData, name: e.target.value})}
                  className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                />
              </div>
              <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                <label className="text-sm font-bold text-gray-900">{lt("Email", "Email", "البريد الإلكتروني")}</label>
                <input 
                  type="email" 
                  value={profileData.email}
                  onChange={(e) => setProfileData({...profileData, email: e.target.value})}
                  className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                />
              </div>
              <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                <label className="text-sm font-bold text-gray-900">{t('phone')}</label>
                <input 
                  type="tel" 
                  value={profileData.phone}
                  onChange={(e) => setProfileData({...profileData, phone: e.target.value})}
                  className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                />
              </div>
              <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                <label className="text-sm font-bold text-gray-900">{lt("Wilaya", "Wilaya", "الولاية")}</label>
                <select 
                  value={profileData.wilaya}
                  onChange={(e) => setProfileData({...profileData, wilaya: e.target.value})}
                  className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 appearance-none ${isRTL ? 'text-right' : ''}`}
                >
                  {WILAYAS.map(w => <option key={w} value={w}>{w}</option>)}
                </select>
              </div>
              <div className={`md:col-span-2 space-y-3 ${isRTL ? 'text-right' : ''}`}>
                <label className="text-sm font-bold text-gray-900">{t('bio')}</label>
                <textarea 
                  rows={5}
                  value={profileData.bio}
                  onChange={(e) => setProfileData({...profileData, bio: e.target.value})}
                  placeholder={t('bioPlaceholder')}
                  className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 resize-none ${isRTL ? 'text-right' : ''}`}
                />
              </div>
            </div>

            <div className={`flex flex-col sm:flex-row ${isRTL ? 'justify-start' : 'justify-end'} gap-4 items-center`}>
              {/* The uploaded CV. Driven by cvAsset rather than a URL, because
                  the download link is signed and short-lived — its absence
                  means the link expired, not that the CV is gone. */}
              {cvAsset ? (
                <div className={`w-full flex items-center gap-4 p-5 bg-emerald-50 border border-emerald-100 rounded-[1.5rem] ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className="w-12 h-12 shrink-0 rounded-2xl bg-white border border-emerald-100 flex items-center justify-center text-emerald-600">
                    <FileText size={22} />
                  </div>

                  <div className={`flex-1 min-w-0 ${isRTL ? 'text-right' : ''}`}>
                    <p className="font-black text-[#173E7D] text-sm truncate">
                      {cvAsset.fileName || lt('Your CV', 'Votre CV', 'سيرتك الذاتية')}
                    </p>
                    <p className={`flex flex-wrap items-center gap-2 text-[11px] font-bold text-emerald-700/70 uppercase tracking-widest mt-1 ${isRTL ? 'flex-row-reverse' : ''}`}>
                      {/* Not colour alone: the icon and the word both say it worked. */}
                      <CheckCircle2 size={13} />
                      {lt('Uploaded', 'Téléversé', 'تم الرفع')}
                      {cvAsset.extension && <span>· {cvAsset.extension.toUpperCase()}</span>}
                      {cvAsset.size ? <span>· {(cvAsset.size / 1024 / 1024).toFixed(2)} MB</span> : null}
                      {cvAsset.uploadedAt && (
                        <span>· {new Date(cvAsset.uploadedAt).toLocaleDateString(isRTL ? 'ar' : 'fr-FR')}</span>
                      )}
                    </p>
                  </div>

                  {/* A button, not a link: the URL has to be minted per click. */}
                  <button
                    type="button"
                    onClick={handleOpenMyCV}
                    className="shrink-0 px-5 py-2.5 bg-white text-emerald-700 border border-emerald-200 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-emerald-100 transition-all"
                  >
                    {lt('View', 'Voir', 'عرض')}
                  </button>
                </div>
              ) : (
                <div className={`w-full flex items-center gap-4 p-5 bg-gray-50 border border-dashed border-gray-200 rounded-[1.5rem] ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className="w-12 h-12 shrink-0 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-gray-300">
                    <FileText size={22} />
                  </div>
                  <div className={`flex-1 min-w-0 ${isRTL ? 'text-right' : ''}`}>
                    <p className="font-black text-gray-500 text-sm">
                      {lt('No CV added yet', 'Aucun CV ajouté', 'لم تتم إضافة سيرة ذاتية')}
                    </p>
                    <p className="text-[12px] text-gray-400 font-medium mt-0.5">
                      {lt(
                        'Add your CV as a PDF, DOC or DOCX file.',
                        'Ajoutez votre CV au format PDF, DOC ou DOCX.',
                        'أضف سيرتك الذاتية بصيغة PDF أو DOC أو DOCX.'
                      )}
                    </p>
                  </div>
                </div>
              )}

              <div className="relative">
                <input
                  type="file"
                  id="cv-upload"
                  className="sr-only"
                  accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={handleFileUpload}
                  disabled={isUploading}
                />
                <label
                  htmlFor="cv-upload"
                  className={`px-8 py-4 bg-gray-100 text-[#173E7D] rounded-full font-bold hover:bg-gray-200 transition-all cursor-pointer flex items-center gap-2 focus-within:ring-2 focus-within:ring-[#173E7D] ${isUploading ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''}`}
                >
                  {isUploading ? (
                    <>
                      <span className="w-4 h-4 border-2 border-[#173E7D]/25 border-t-[#173E7D] rounded-full animate-spin" />
                      {lt('Uploading…', 'Téléversement…', 'جارٍ الرفع…')}
                    </>
                  ) : (
                    <>
                      {/* Upload, not Download — the icon pointed the wrong way. */}
                      <Upload size={20} />
                      {cvAsset
                        ? lt('Replace CV', 'Remplacer le CV', 'استبدال السيرة')
                        : lt('Upload CV', 'Téléverser un CV', 'رفع السيرة الذاتية')}
                    </>
                  )}
                </label>
                <p className={`text-[11px] text-gray-400 font-medium mt-2 ${isRTL ? 'text-right' : ''}`}>
                  {lt('PDF, DOC or DOCX · max 10 MB', 'PDF, DOC ou DOCX · 10 Mo max', 'PDF أو DOC أو DOCX · 10 ميغابايت كحد أقصى')}
                </p>
              </div>

              <OralPresentationCard isDemo={isDemo}/>
              <button 
                onClick={handleSaveProfile}
                className="px-12 py-4 bg-[#0A1118] text-white rounded-full font-bold hover:bg-[#173E7D] transition-all shadow-xl"
              >
                {t('saveChanges')}
              </button>
            </div>
          </div>
        );
      case 'cv-maker':
        return (
          <div className="space-y-12">
            {/* Editor Side - Full Width */}
            <div className="w-full space-y-8">
              <div className="bg-white p-8 md:p-12 rounded-[3rem] border border-gray-100 shadow-sm space-y-10">
                <div className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div>
                    <h3 className="text-3xl font-display font-black text-[#173E7D] tracking-tight">{t('cvEditor')}</h3>
                    <p className="text-gray-500 mt-1 font-medium">{lt("Fill in your details to generate your professional CV.", "Remplissez vos informations pour générer votre CV professionnel.", "املأ معلوماتك لإنشاء سيرتك الذاتية المهنية.")}</p>
                  </div>
                  {/* <div className={`flex gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                    {['moderne', 'classique', 'creatif'].map((m) => (
                      <button 
                        key={m}
                        onClick={() => setCvModel(m)}
                        className={`px-6 py-3 rounded-2xl text-[10px] font-black uppercase tracking-widest transition-all ${cvModel === m ? 'bg-[#173E7D] text-white shadow-lg shadow-blue-900/20' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'}`}
                      >
                        {m}
                      </button>
                    ))}
                  </div> */}
                </div>

                {/* The four steps.
                    On a phone only one and a half tabs fit, the row scrolls,
                    and `no-scrollbar` hid the only hint that it did — so
                    people filled in the first step and left, never learning
                    the other three existed. Three things say otherwise now:
                    the count above, a fade at the edge where the row
                    continues, and Précédent/Suivant under the fields, which
                    is what actually carries somebody through. */}
                <div className="space-y-3">
                  <div className={`flex items-center justify-between gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                    <span className="text-[11px] font-black uppercase tracking-[0.2em] text-[#173E7D]">
                      {lt(
                        `Step ${cvStepIndex + 1} of ${CV_STEPS.length}`,
                        `Étape ${cvStepIndex + 1} sur ${CV_STEPS.length}`,
                        `الخطوة ${cvStepIndex + 1} من ${CV_STEPS.length}`
                      )}
                    </span>
                    <span className="text-[11px] font-bold text-gray-400">
                      {lt('Fill in all four', 'Remplissez les quatre', 'املأ الأربعة')}
                    </span>
                  </div>

                  {/* How far along, at a glance. */}
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                    <div
                      className="h-full rounded-full bg-[#F68D58] transition-all duration-300"
                      style={{ width: `${((cvStepIndex + 1) / CV_STEPS.length) * 100}%` }}
                    />
                  </div>

                  <div className="relative">
                    <div
                      ref={cvTabsRef}
                      className={`flex overflow-x-auto pb-4 gap-3 no-scrollbar ${isRTL ? 'flex-row-reverse' : ''}`}
                    >
                      {CV_STEPS.map((s, i) => {
                        const Icon = s.icon;
                        const current = cvSection === s.id;
                        return (
                          <button
                            key={s.id}
                            data-cv-step={s.id}
                            onClick={() => setCvSection(s.id)}
                            className={`px-5 sm:px-8 py-3.5 sm:py-4 rounded-[2rem] flex items-center gap-2.5 sm:gap-4 font-black text-xs sm:text-sm transition-all shrink-0 uppercase tracking-wider sm:tracking-widest ${current ? 'bg-[#F68D58] text-white shadow-xl shadow-orange-500/20' : 'bg-gray-50 text-gray-400 hover:bg-gray-100'} ${isRTL ? 'flex-row-reverse' : ''}`}
                          >
                            {/* The step's number, so four tabs read as a
                                sequence rather than as four loose filters. */}
                            <span
                              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] ${current ? 'bg-white/25 text-white' : 'bg-white text-gray-400'}`}
                            >
                              {i + 1}
                            </span>
                            <Icon size={18} className="shrink-0" />
                            <span className="whitespace-nowrap">{s.label}</span>
                            {/* A tick once the step has something in it, so
                                an empty one is visibly still waiting. */}
                            {cvStepFilled(s.id) && (
                              <CheckCircle2
                                size={15}
                                className={`shrink-0 ${current ? 'text-white' : 'text-emerald-500'}`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* The row runs past the edge of a phone. This fade says
                        so; `pointer-events-none` keeps it from eating taps on
                        the tab underneath. */}
                    <div
                      className={`pointer-events-none absolute inset-y-0 w-12 bg-gradient-to-l from-white to-transparent sm:hidden ${isRTL ? 'left-0 bg-gradient-to-r' : 'right-0'}`}
                    />
                  </div>
                </div>

                <div className="pt-6">
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={cvSection}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="space-y-8"
                    >
                      {cvSection === 'info' && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                          <div className={`md:col-span-2 space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">{t('fullName')}</label>
                            <input 
                              type="text" 
                              value={cvData.name}
                              onChange={(e) => setCvData({...cvData, name: e.target.value})}
                              className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold ${isRTL ? 'text-right' : ''}`}
                            />
                          </div>
                          <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">{lt("Email", "Email", "البريد الإلكتروني")}</label>
                            <input type="email" value={cvData.email} onChange={(e) => setCvData({...cvData, email: e.target.value})} className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold ${isRTL ? 'text-right' : ''}`} />
                          </div>
                          <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">{t('phone')}</label>
                            <input type="tel" value={cvData.phone} onChange={(e) => setCvData({...cvData, phone: e.target.value})} className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold ${isRTL ? 'text-right' : ''}`} />
                          </div>
                          <div className={`md:col-span-2 space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">
                              {language === 'ar' ? 'المسمى المهني' : 'Titre professionnel'}
                            </label>
                            <input
                              type="text"
                              value={cvData.title}
                              onChange={(e) => setCvData({ ...cvData, title: e.target.value })}
                              placeholder={language === 'ar' ? 'مثال: مهندس برمجيات' : 'ex : Ingénieur Logiciel'}
                              className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold ${isRTL ? 'text-right' : ''}`}
                            />
                          </div>
                          <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">
                              {language === 'ar' ? 'العنوان' : 'Localisation'}
                            </label>
                            <input
                              type="text"
                              value={cvData.address}
                              onChange={(e) => setCvData({ ...cvData, address: e.target.value })}
                              placeholder={language === 'ar' ? 'الجزائر، الجزائر' : 'Alger, Algérie'}
                              className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold ${isRTL ? 'text-right' : ''}`}
                            />
                          </div>
                          <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">LinkedIn</label>
                            <input
                              type="text"
                              value={cvData.linkedin}
                              onChange={(e) => setCvData({ ...cvData, linkedin: e.target.value })}
                              placeholder="linkedin.com/in/…"
                              className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold ${isRTL ? 'text-right' : ''}`}
                            />
                          </div>
                          <div className={`md:col-span-2 space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">
                              {language === 'ar' ? 'المحفظة / GitHub' : 'Portfolio / GitHub'}
                            </label>
                            <input
                              type="text"
                              value={cvData.portfolio}
                              onChange={(e) => setCvData({ ...cvData, portfolio: e.target.value })}
                              placeholder="github.com/…"
                              className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold ${isRTL ? 'text-right' : ''}`}
                            />
                          </div>
                          <div className={`md:col-span-2 space-y-3 ${isRTL ? 'text-right' : ''}`}>
                            <label className="text-xs font-black text-[#173E7D] uppercase tracking-[0.2em]">{t('professionalSummary')}</label>
                            <textarea rows={5} value={cvData.summary} onChange={(e) => setCvData({...cvData, summary: e.target.value})} className={`w-full px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none focus:ring-4 focus:ring-blue-100 transition-all bg-white text-lg font-bold resize-none ${isRTL ? 'text-right' : ''}`} />
                          </div>
                        </div>
                      )}

                      {cvSection === 'exp' && (
                        <div className="space-y-8">
                          {cvData.experiences.map((exp, i) => (
                            <div key={i} className="p-8 bg-gray-50/50 rounded-[2.5rem] border border-gray-200/50 space-y-6 relative group">
                              <button 
                                onClick={() => {
                                  const newExp = [...cvData.experiences];
                                  newExp.splice(i, 1);
                                  setCvData({...cvData, experiences: newExp});
                                }}
                                className={`absolute top-6 ${isRTL ? 'left-6' : 'right-6'} w-10 h-10 bg-white text-red-400 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all hover:text-red-600 shadow-sm`}
                              >
                                <X size={20} />
                              </button>
                              <div className={`grid grid-cols-1 md:grid-cols-2 gap-6 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{t('company')}</label>
                                  <input 
                                    placeholder={t('companyPlaceholder')} 
                                    value={exp.company} 
                                    onChange={(e) => {
                                      const newExp = [...cvData.experiences];
                                      newExp[i].company = e.target.value;
                                      setCvData({...cvData, experiences: newExp});
                                    }}
                                    className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Job title", "Poste", "المنصب")}</label>
                                  <input 
                                    placeholder={t('rolePlaceholder')} 
                                    value={exp.role} 
                                    onChange={(e) => {
                                      const newExp = [...cvData.experiences];
                                      newExp[i].role = e.target.value;
                                      setCvData({...cvData, experiences: newExp});
                                    }}
                                    className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                  />
                                </div>
                              </div>
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Period", "Période", "الفترة")}</label>
                                <input 
                                  placeholder={t('period')} 
                                  value={exp.period} 
                                  onChange={(e) => {
                                    const newExp = [...cvData.experiences];
                                    newExp[i].period = e.target.value;
                                    setCvData({...cvData, experiences: newExp});
                                  }}
                                  className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                />
                              </div>
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Responsibilities", "Missions", "المهام")}</label>
                                <textarea 
                                  placeholder={language === 'ar' ? 'المهمات والمسؤوليات' : 'Missions et responsabilités'} 
                                  value={exp.missions}
                                  onChange={(e) => {
                                    const newExp = [...cvData.experiences];
                                    newExp[i].missions = e.target.value;
                                    setCvData({...cvData, experiences: newExp});
                                  }}
                                  className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white resize-none focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                  rows={3} 
                                />
                              </div>
                              <div className="space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Description", "Description", "الوصف")}</label>
                                <textarea 
                                  placeholder={t('descriptionPlaceholder')} 
                                  value={exp.desc}
                                  onChange={(e) => {
                                    const newExp = [...cvData.experiences];
                                    newExp[i].desc = e.target.value;
                                    setCvData({...cvData, experiences: newExp});
                                  }}
                                  className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white resize-none focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                  rows={2} 
                                />
                              </div>
                            </div>
                          ))}
                          <button 
                            onClick={() => setCvData({
                              ...cvData, 
                              experiences: [...cvData.experiences, { company: '', role: '', period: '', desc: '', missions: '' }]
                            })}
                            className="w-full py-6 border-2 border-dashed border-gray-200 rounded-[2rem] text-gray-400 font-black uppercase tracking-widest hover:border-[#F68D58] hover:text-[#F68D58] transition-all bg-gray-50/30"
                          >
                            {t('addExperience')}
                          </button>
                        </div>
                      )}

                      {cvSection === 'edu' && (
                        <div className="space-y-8">
                          {cvData.education.map((edu, i) => (
                            <div key={i} className="p-8 bg-gray-50/50 rounded-[2.5rem] border border-gray-200/50 space-y-6 relative group">
                              <button 
                                onClick={() => {
                                  const newEdu = [...cvData.education];
                                  newEdu.splice(i, 1);
                                  setCvData({...cvData, education: newEdu});
                                }}
                                className={`absolute top-6 ${isRTL ? 'left-6' : 'right-6'} w-10 h-10 bg-white text-red-400 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all hover:text-red-600 shadow-sm`}
                              >
                                <X size={20} />
                              </button>
                              <div className={`grid grid-cols-1 md:grid-cols-3 gap-6 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("School / University", "École / Université", "المدرسة / الجامعة")}</label>
                                  <input 
                                    placeholder={language === 'ar' ? 'المدرسة / الجامعة' : 'École / Université'} 
                                    value={edu.school} 
                                    onChange={(e) => {
                                      const newEdu = [...cvData.education];
                                      newEdu[i].school = e.target.value;
                                      setCvData({...cvData, education: newEdu});
                                    }}
                                    className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Degree", "Diplôme", "الشهادة")}</label>
                                  <input 
                                    placeholder={language === 'ar' ? 'الدبلوم' : 'Diplôme'} 
                                    value={edu.degree} 
                                    onChange={(e) => {
                                      const newEdu = [...cvData.education];
                                      newEdu[i].degree = e.target.value;
                                      setCvData({...cvData, education: newEdu});
                                    }}
                                    className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Year", "Année", "السنة")}</label>
                                  <input 
                                    placeholder={language === 'ar' ? 'السنة' : 'Année'} 
                                    value={edu.year} 
                                    onChange={(e) => {
                                      const newEdu = [...cvData.education];
                                      newEdu[i].year = e.target.value;
                                      setCvData({...cvData, education: newEdu});
                                    }}
                                    className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                  />
                                </div>
                              </div>
                            </div>
                          ))}
                          <button 
                            onClick={() => setCvData({
                              ...cvData, 
                              education: [...cvData.education, { school: '', degree: '', year: '' }]
                            })}
                            className="w-full py-6 border-2 border-dashed border-gray-200 rounded-[2rem] text-gray-400 font-black uppercase tracking-widest hover:border-[#F68D58] hover:text-[#F68D58] transition-all bg-gray-50/30"
                          >
                            {language === 'ar' ? '+ إضافة تكوين' : '+ Ajouter une formation'}
                          </button>
                        </div>
                      )}

                      {cvSection === 'skills' && (
                        <div className="space-y-8">
                          <h4 className={`text-[11px] font-black text-gray-400 uppercase tracking-[0.28em] ${isRTL ? 'text-right' : ''}`}>
                            {language === 'ar' ? 'المهارات' : 'Compétences'}
                          </h4>
                          <div className={`flex flex-wrap gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            {cvData.skills.map((skill, i) => (
                              <div key={i} className={`px-6 py-3 bg-emerald-50 text-emerald-600 rounded-2xl font-black text-sm flex items-center gap-3 border border-emerald-100 ${isRTL ? 'flex-row-reverse' : ''}`}>
                                {skill} 
                                <X 
                                  size={16} 
                                  className="cursor-pointer hover:text-red-500 transition-colors" 
                                  onClick={() => {
                                    const newSkills = cvData.skills.filter((_, idx) => idx !== i);
                                    setCvData({...cvData, skills: newSkills});
                                  }}
                                />
                              </div>
                            ))}
                          </div>
                          <form 
                            className={`flex gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}
                            onSubmit={(e) => {
                              e.preventDefault();
                              const input = e.currentTarget.elements.namedItem('skill') as HTMLInputElement;
                              if (input.value.trim()) {
                                setCvData({...cvData, skills: [...cvData.skills, input.value.trim()]});
                                input.value = '';
                              }
                            }}
                          >
                            <input 
                              name="skill"
                              placeholder={language === 'ar' ? 'أضف مهارة (مثال: React)' : 'Ajouter une compétence (ex: React)'} 
                              className={`flex-1 px-8 py-5 rounded-3xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold text-lg ${isRTL ? 'text-right' : ''}`} 
                            />
                            <button type="submit" className="px-10 bg-[#F68D58] text-white rounded-3xl font-black uppercase tracking-widest shadow-lg shadow-orange-500/20">
                              {language === 'ar' ? 'إضافة' : 'Ajouter'}
                            </button>
                          </form>

                          {/* Languages live in this same section so the candidate
                              fills in everything "skills-like" in one place. */}
                          <div className="pt-4 border-t border-gray-100 space-y-2">
                            <h4 className={`text-[11px] font-black text-gray-400 uppercase tracking-[0.28em] ${isRTL ? 'text-right' : ''}`}>
                              {language === 'ar' ? 'اللغات ومستوياتها' : 'Langues & niveaux'}
                            </h4>
                            <p className={`text-sm text-gray-400 font-medium ${isRTL ? 'text-right' : ''}`}>
                              {language === 'ar'
                                ? 'اختر لغاتك ومستواك في كل لغة.'
                                : 'Choisissez vos langues et votre niveau dans chacune.'}
                            </p>
                          </div>
                        </div>
                      )}

                      {(cvSection === 'skills' || cvSection === 'lang') && (
                        <div className="space-y-8">
                          {cvData.languages.map((lang, i) => (
                            <div key={i} className={`flex flex-col md:flex-row items-center gap-6 bg-gray-50/50 p-6 rounded-[2rem] border border-gray-200/50 relative group ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className="flex-1 w-full space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Language", "Langue", "اللغة")}</label>
                                <input 
                                  value={lang.name} 
                                  onChange={(e) => {
                                    const newLang = [...cvData.languages];
                                    newLang[i].name = e.target.value;
                                    setCvData({...cvData, languages: newLang});
                                  }}
                                  className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`} 
                                />
                              </div>
                              <div className="w-full md:w-64 space-y-2">
                                <label className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{lt("Level", "Niveau", "المستوى")}</label>
                                <select 
                                  value={lang.level} 
                                  onChange={(e) => {
                                    const newLang = [...cvData.languages];
                                    newLang[i].level = e.target.value;
                                    setCvData({...cvData, languages: newLang});
                                  }}
                                  className={`w-full px-6 py-4 rounded-2xl border-2 border-[#173E7D] outline-none bg-white focus:ring-4 focus:ring-blue-100 font-bold ${isRTL ? 'text-right' : ''}`}
                                >
                                  {language === 'ar' ? (
                                    <>
                                      <option>أصلي</option>
                                      <option>بطلاقة</option>
                                      <option>متوسط</option>
                                      <option>مبتدئ</option>
                                    </>
                                  ) : (
                                    <>
                                      <option>Natif</option>
                                      <option>Courant</option>
                                      <option>Intermédiaire</option>
                                      <option>Débutant</option>
                                    </>
                                  )}
                                </select>
                              </div>
                              <button 
                                onClick={() => {
                                  const newLang = [...cvData.languages];
                                  newLang.splice(i, 1);
                                  setCvData({...cvData, languages: newLang});
                                }}
                                className="w-12 h-12 bg-white text-red-400 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all hover:text-red-600 shadow-sm"
                              >
                                <X size={20} />
                              </button>
                            </div>
                          ))}
                          <button 
                            onClick={() => setCvData({
                              ...cvData, 
                              languages: [...cvData.languages, { name: '', level: language === 'ar' ? 'متوسط' : 'Intermédiaire' }]
                            })}
                            className="w-full py-6 border-2 border-dashed border-gray-200 rounded-[2rem] text-gray-400 font-black uppercase tracking-widest hover:border-[#F68D58] hover:text-[#F68D58] transition-all bg-gray-50/30"
                          >
                            {language === 'ar' ? '+ إضافة لغة' : '+ Ajouter une langue'}
                          </button>
                        </div>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </div>

                {/* What carries somebody to step 4.
                    The tabs tell you the other steps exist; this takes you
                    there when you have finished typing, which is the moment
                    people were otherwise stopping. */}
                <div
                  className={`flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-6 ${isRTL ? 'flex-row-reverse' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => goToCvStep(cvStepIndex - 1)}
                    disabled={cvStepIndex === 0}
                    className={`inline-flex items-center gap-2 rounded-2xl border-2 border-gray-200 px-5 py-3 text-xs font-black uppercase tracking-widest text-[#173E7D] transition-all hover:border-[#173E7D] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-gray-200 ${isRTL ? 'flex-row-reverse' : ''}`}
                  >
                    <ChevronLeft size={16} className={isRTL ? 'rotate-180' : ''} />
                    {lt('Previous', 'Précédent', 'السابق')}
                  </button>

                  {cvStepIndex < CV_STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => goToCvStep(cvStepIndex + 1)}
                      className={`inline-flex items-center gap-2 rounded-2xl bg-[#F68D58] px-6 py-3.5 text-xs font-black uppercase tracking-widest text-white shadow-lg shadow-orange-500/20 transition-all hover:brightness-95 ${isRTL ? 'flex-row-reverse' : ''}`}
                    >
                      {/* Names the step being moved to, so the button says
                          what is still left rather than only "next". */}
                      {lt('Next', 'Suivant', 'التالي')} :{' '}
                      {CV_STEPS[cvStepIndex + 1].label}
                      <ChevronRight size={16} className={isRTL ? 'rotate-180' : ''} />
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-emerald-600">
                      <CheckCircle2 size={16} />
                      {lt('Last step', 'Dernière étape', 'الخطوة الأخيرة')}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {/* Preview Side - Below Editor */}
            <div className="w-full space-y-8">
              <div className={`flex justify-between items-center ${isRTL ? 'flex-row-reverse' : ''}`}>
                <div>
                  <h3 className="text-3xl font-display font-black text-[#173E7D] tracking-tight">
                    {language === 'ar' ? 'المعاينة النهائية' : 'Aperçu final'}
                  </h3>
                  <p className="text-gray-500 mt-1 font-medium">{lt("This is how recruiters will see your CV.", "Voici à quoi ressemblera votre CV pour les recruteurs.", "هكذا سيرى الموظِّفون سيرتك الذاتية.")}</p>
                </div>
                <div className={`flex flex-wrap items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  {isLoadingCV && (
                    <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">
                      {lt('Loading your CV…', 'Chargement de votre CV…', 'جار تحميل سيرتك…')}
                    </span>
                  )}
                  {cvLastSavedAt && !isSavingCV && (
                    <span className={`flex items-center gap-2 text-[10px] font-black text-emerald-500 uppercase tracking-widest ${isRTL ? 'flex-row-reverse' : ''}`}>
                      <CheckCircle2 size={14} />
                      {lt('Saved', 'Sauvegardé', 'تم الحفظ')}
                    </span>
                  )}
                  <button
                    onClick={handleSaveCV}
                    disabled={isSavingCV}
                    className={`bg-emerald-500 text-white px-10 py-4 rounded-2xl font-black uppercase tracking-widest shadow-xl shadow-emerald-900/20 hover:bg-emerald-600 transition-all flex items-center gap-3 ${isSavingCV ? 'opacity-70 cursor-not-allowed' : ''}`}
                  >
                    {isSavingCV ? (
                      <>
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        {lt('Saving…', 'Sauvegarde…', 'جار الحفظ…')}
                      </>
                    ) : (
                      <>
                        <Save size={20} /> {language === 'ar' ? 'حفظ السيرة الذاتية' : 'Sauvegarder CV'}
                      </>
                    )}
                  </button>
                  <button
                    onClick={handleDownloadPDF}
                    disabled={isGeneratingPDF}
                    className={`bg-[#173E7D] text-white px-10 py-4 rounded-2xl font-black uppercase tracking-widest shadow-xl shadow-blue-900/20 hover:bg-[#0A1118] transition-all flex items-center gap-3 ${isGeneratingPDF ? 'opacity-70 cursor-not-allowed' : ''}`}
                  >
                    <Download size={20} />{' '}
                    {isGeneratingPDF 
                      ? (language === 'ar' ? 'جاري التحميل...' : 'Téléchargement...') 
                      : (language === 'ar' ? 'تحميل PDF' : 'Télécharger PDF')}
                  </button>
                </div>
              </div>

              {/* One shared CV design. The recruiter's candidate viewer renders
                  the same component from the same normalised shape, so demo
                  and real data differ only in values — never in markup. */}
              <CVDocument
                id="cv-preview-container"
                data={cvData}
                language={language}
                photoUrl={displayPhotoURL}
              />
            </div>
          </div>
        );
      case 'ai-quiz':
        return <AIQuiz />;  
      case 'saved':
        const savedJobsList = realJobs.filter(job => savedJobs.includes(job.id));
        return (
          <div className="space-y-8">
            <h2 className={`text-3xl font-display font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
              {language === 'ar' ? 'الوظائف المحفوظة' : 'Offres sauvegardées'}
            </h2>
            {savedJobsList.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                {savedJobsList.map((job) => (
                  <JobCard 
                    key={job.id} 
                    job={job} 
                    isSaved={true} 
                    onToggleSave={toggleSaveJob} 
                  />
                ))}
              </div>
            ) : (
              <div className="bg-white p-6 sm:p-8 lg:p-12 rounded-[2rem] border border-gray-100 flex flex-col items-center justify-center text-center space-y-4">
                <div className="w-20 h-20 bg-orange-50 text-[#F68D58] rounded-full flex items-center justify-center">
                  <Bookmark size={40} />
                </div>
                <h3 className="text-xl font-bold text-[#173E7D]">
                  {language === 'ar' ? 'لا توجد وظائف محفوظة' : 'Aucune offre sauvegardée'}
                </h3>
                <p className="text-gray-400 max-w-xs">
                  {language === 'ar' ? 'تصفح الوظائف واحفظ تلك التي تهمك لتجدها هنا.' : "Parcourez les offres d'emploi et sauvegardez celles qui vous intéressent pour les retrouver ici."}
                </p>
                <button onClick={() => setActiveTab('jobs')} className="px-8 py-3 bg-[#F68D58] text-white rounded-full font-bold hover:bg-[#e57d47] transition-all">
                  {language === 'ar' ? 'تصفح الوظائف' : 'Parcourir les offres'}
                </button>
              </div>
            )}
          </div>
        );
      case 'notifications':
        return (
          <div className="space-y-8">
            <div className={`flex justify-between items-center ${isRTL ? 'flex-row-reverse' : ''}`}>
              <h2 className={`text-3xl font-display font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                {language === 'ar' ? 'الإشعارات' : 'Notifications'}
              </h2>
              {notifications.length > 0 && (
                <button 
                  onClick={async () => {
                    await markAllNotificationsRead();
                    setNotifications(notifications.map(n => ({ ...n, is_read: true })));
                  }}
                  className="text-sm font-bold text-[#F68D58] hover:underline"
                >
                  {language === 'ar' ? 'تحديد الكل كمقروء' : 'Tout marquer comme lu'}
                </button>
              )}
            </div>
            <div className="bg-white rounded-[2rem] border border-gray-100 overflow-hidden divide-y divide-gray-50">
              {notifications.length > 0 ? (
                notifications.map((n) => (
                  <div 
                    key={n.id} 
                    onClick={async () => {
                      if (!n.is_read) {
                        await markNotificationRead(n.id);
                        setNotifications(notifications.map(notif => notif.id === n.id ? { ...notif, is_read: true } : notif));
                      }
                    }}
                    className={`p-6 hover:bg-gray-50 transition-colors cursor-pointer flex gap-4 ${isRTL ? 'flex-row-reverse' : ''} ${!n.is_read ? 'bg-blue-50/30' : ''}`}
                  >
                    <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${!n.is_read ? 'bg-blue-100 text-[#173E7D]' : 'bg-gray-50 text-gray-400'}`}>
                      <Bell size={24} />
                    </div>
                    <div className={`flex-1 ${isRTL ? 'text-right' : ''}`}>
                      <div className={`flex justify-between items-start ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <h4 className={`font-bold ${!n.is_read ? 'text-[#173E7D]' : 'text-gray-600'}`}>{n.title}</h4>
                        <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                          {new Date(n.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-sm text-gray-500 mt-1">{n.message}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-6 sm:p-8 lg:p-12 text-center text-gray-400 font-medium">
                  {language === 'ar' ? 'لا توجد إشعارات حالياً' : 'Aucune notification pour le moment'}
                </div>
              )}
            </div>
          </div>
        );
      case 'settings':
        return (
          <div className="space-y-8 pb-12">
            <div className={isRTL ? 'text-right' : ''}>
              <h2 className="text-4xl font-display font-bold text-[#173E7D] tracking-tight">{t('settings')}</h2>
              <p className="text-gray-500 mt-2">{lt("Manage your search preferences and profile visibility.", "Gérez vos préférences de recherche et la visibilité de votre profil.", "أدر تفضيلات البحث وظهور ملفك.")}</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Left Column - Navigation/Categories */}
              <div className="lg:col-span-1 space-y-4">
                <div className="bg-white rounded-3xl border border-gray-100 p-4 shadow-sm sticky top-8">
                  <nav className="space-y-1">
                    {[
                      { id: 'general', icon: Globe, label: t('language') },
                      { id: 'security', icon: Lock, label: t('settings_new.accountSecurity') },
                      { id: 'notifications', icon: Bell, label: t('settings_new.notificationsPrefs') },
                      { id: 'privacy', icon: Shield, label: t('settings_new.privacy') },
                      { id: 'preferences', icon: Search, label: t('settings_new.jobPreferences') },
                      { id: 'history', icon: History, label: "Historique" },
                      { id: 'help', icon: HelpCircle, label: t('settings_new.helpSupport') }
                    ].map((item) => (
                      <button
                        key={item.id}
                        onClick={() => setSettingsTab(item.id)}
                        className={`w-full flex items-center gap-4 px-6 py-4 rounded-2xl transition-all font-bold text-sm ${
                          isRTL ? 'flex-row-reverse text-right' : 'text-left'
                        } ${
                          settingsTab === item.id 
                            ? 'bg-[#173E7D] text-white shadow-lg shadow-blue-200/50' 
                            : 'hover:bg-gray-50 text-gray-500 hover:text-[#173E7D]'
                        }`}
                      >
                        <item.icon size={20} />
                        {item.label}
                      </button>
                    ))}
                  </nav>
                </div>
              </div>

                {/* Right Column - Content */}
                <div className="lg:col-span-2 space-y-8">
                  {settingsTab === 'preferences' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                          <Search size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.jobPreferences')}</h3>
                      </div>

                      <div className="space-y-6">
                        <div className="space-y-4">
                          <label className={`block text-sm font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                            {language === 'ar' ? 'المناصب المفضلة' : 'Postes préférés'}
                          </label>
                          <div className={`flex flex-wrap gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            {preferredRoles.map((role, i) => (
                              <span key={i} className="px-4 py-2 bg-blue-50 text-[#173E7D] rounded-full text-sm font-bold flex items-center gap-2">
                                {role} <X size={14} className="cursor-pointer" onClick={() => setPreferredRoles(prev => prev.filter(r => r !== role))} />
                              </span>
                            ))}
                            <button 
                              onClick={() => {
                                const newRole = prompt(language === 'ar' ? 'أدخل المنصب الجديد:' : 'Entrez le nouveau poste :');
                                if (newRole) setPreferredRoles(prev => [...prev, newRole]);
                              }}
                              className="px-4 py-2 border-2 border-dashed border-gray-200 text-gray-400 rounded-full text-sm font-bold hover:border-[#173E7D] hover:text-[#173E7D] transition-all"
                            >
                              + {language === 'ar' ? 'إضافة' : 'Ajouter'}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-4">
                          <label className={`block text-sm font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                            {language === 'ar' ? 'المواقع المفضلة' : 'Localisations préférées'}
                          </label>
                          <div className={`flex flex-wrap gap-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            {preferredLocations.map((loc, i) => (
                              <span key={i} className="px-4 py-2 bg-orange-50 text-[#F68D58] rounded-full text-sm font-bold flex items-center gap-2">
                                {loc} <X size={14} className="cursor-pointer" onClick={() => setPreferredLocations(prev => prev.filter(l => l !== loc))} />
                              </span>
                            ))}
                            <button 
                              onClick={() => {
                                const newLoc = prompt(language === 'ar' ? 'أدخل الموقع الجديد:' : 'Entrez la nouvelle localisation :');
                                if (newLoc) setPreferredLocations(prev => [...prev, newLoc]);
                              }}
                              className="px-4 py-2 border-2 border-dashed border-gray-200 text-gray-400 rounded-full text-sm font-bold hover:border-[#F68D58] hover:text-[#F68D58] transition-all"
                            >
                              + {language === 'ar' ? 'إضافة' : 'Ajouter'}
                            </button>
                          </div>
                        </div>

                        <div className="space-y-4">
                          <label className={`block text-sm font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                            {language === 'ar' ? 'الراتب المتوقع (شهرياً)' : 'Salaire souhaité (mensuel)'}
                          </label>
                          <input 
                            type="range" 
                            min="30000" 
                            max="300000" 
                            step="5000"
                            value={salaryRange}
                            onChange={(e) => setSalaryRange(parseInt(e.target.value))}
                            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#F68D58]"
                          />
                          <div dir="ltr" className="flex justify-between text-xs font-bold text-gray-400">
                            <span>30,000 DA</span>
                            <span className="text-[#F68D58]">{salaryRange.toLocaleString()} DA</span>
                            <span>300,000 DA</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'help' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      {helpAction ? (
                        <div className="space-y-6">
                          <button 
                            onClick={() => setHelpAction(null)}
                            className={`flex items-center gap-2 text-gray-400 hover:text-[#173E7D] transition-all font-bold ${isRTL ? 'flex-row-reverse' : ''}`}
                          >
                            <ChevronLeft size={20} className={isRTL ? 'rotate-180' : ''} />
                            {language === 'ar' ? 'العودة' : 'Retour'}
                          </button>
                          
                          {helpAction === 'helpCenter' && (
                            <div className="space-y-6">
                              <h3 className={`text-2xl font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>{t('settings_new.helpCenter')}</h3>
                              <div className="grid grid-cols-1 gap-4">
                                {[
                                  { id: 'article-cv', title: language === 'ar' ? 'كيف تحسن سيرتك الذاتية؟' : "Comment optimiser son CV ?", desc: language === 'ar' ? 'اكتشف نصائحنا لجذب انتباه أصحاب العمل.' : "Découvrez nos astuces pour attirer l'œil des recruteurs." },
                                  { id: 'article-interview', title: language === 'ar' ? 'النجاح في مقابلة العمل' : "Réussir son entretien d'embauche", desc: language === 'ar' ? 'الأسئلة الكلاسيكية وكيفية الإجابة عليها.' : "Les questions classiques et comment y répondre." },
                                  { id: 'contact-advice', title: language === 'ar' ? 'هل تحتاج إلى نصيحة؟' : "Besoin d'un conseil ?", desc: language === 'ar' ? 'اتصل بنا للحصول على مساعدة شخصية.' : "Contactez-nous pour une aide personnalisée." }
                                ].map((article, i) => (
                                  <div 
                                    key={i} 
                                    onClick={() => setHelpAction(article.id)}
                                    className={`p-6 bg-gray-50 rounded-2xl border border-gray-100 hover:bg-white hover:shadow-md transition-all cursor-pointer ${isRTL ? 'text-right' : ''}`}
                                  >
                                    <div className="font-bold text-[#173E7D] mb-1">{article.title}</div>
                                    <div className="text-sm text-gray-500">{article.desc}</div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {helpAction === 'article-cv' && (
                            <div className="space-y-6">
                              <h3 className={`text-2xl font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                                {language === 'ar' ? 'كيف تحسن سيرتك الذاتية؟' : "Comment optimiser son CV ?"}
                              </h3>
                              <div className={`prose max-w-none text-gray-600 space-y-6 ${isRTL ? 'text-right' : ''}`}>
                                <section className="space-y-3">
                                  <h4 className="font-bold text-[#173E7D] text-lg">
                                    {language === 'ar' ? 'استخدام صانع السيرة الذاتية بفعالية' : "1. Utilisation efficace de notre CV Maker"}
                                  </h4>
                                  <p>
                                    {language === 'ar' 
                                      ? 'صانع السيرة الذاتية لدينا مصمم لمساعدتك في إنشاء ملف احترافي في دقائق. تأكد من ملء جميع الأقسام، خاصة المهارات والخبرات. اختر قالباً يتناسب مع قطاع نشاطك.' 
                                      : "Notre CV Maker est un outil puissant conçu pour structurer vos informations de manière professionnelle. Pour un résultat optimal, remplissez chaque section avec soin. Choisissez un modèle qui correspond à votre secteur d'activité (moderne pour la tech, classique pour la finance, créatif pour le design)."}
                                  </p>
                                </section>
                                <section className="space-y-3">
                                  <h4 className="font-bold text-[#173E7D] text-lg">
                                    {language === 'ar' ? 'نصائح ذهبية لبناء سيرة ذاتية احترافية' : "2. Conseils d'experts pour un CV percutant"}
                                  </h4>
                                  <ul className="list-disc list-inside space-y-2">
                                    <li>
                                      <span className="font-bold text-[#173E7D]">{language === 'ar' ? 'التخصيص:' : "Personnalisation :"}</span> 
                                      {language === 'ar' ? ' قم بتعديل سيرتك الذاتية لكل عرض عمل بناءً على الكلمات المفتاحية الموجودة في الإعلان.' : " Adaptez votre CV à chaque offre en utilisant les mots-clés présents dans l'annonce."}
                                    </li>
                                    <li>
                                      <span className="font-bold text-[#173E7D]">{language === 'ar' ? 'الوضوح والإيجاز:' : "Clarté et Concision :"}</span> 
                                      {language === 'ar' ? ' اجعل سيرتك الذاتية سهلة القراءة. استخدم نقاطاً واضحة (bullet points) وتجنب الفقرات الطويلة.' : " Utilisez des listes à puces et évitez les longs paragraphes. Un recruteur passe en moyenne 6 secondes sur un CV."}
                                    </li>
                                    <li>
                                      <span className="font-bold text-[#173E7D]">{language === 'ar' ? 'الأرقام والإنجازات:' : "Chiffres et Réalisations :"}</span> 
                                      {language === 'ar' ? ' لا تكتفِ بذكر مهامك، بل ركز على النتائج التي حققتها (مثال: زيادة المبيعات بنسبة 20%).' : " Ne listez pas seulement vos tâches, montrez vos résultats (ex: 'Augmentation du CA de 15%' ou 'Gestion d'une équipe de 10 personnes')."}
                                    </li>
                                    <li>
                                      <span className="font-bold text-[#173E7D]">{language === 'ar' ? 'التدقيق اللغوي:' : "Orthographe irréprochable :"}</span> 
                                      {language === 'ar' ? ' الأخطاء الإملائية قد تضيع عليك الفرصة. راجع سيرتك الذاتية عدة مرات.' : " Une seule faute peut être éliminatoire. Relisez-vous ou faites-vous relire par un proche."}
                                    </li>
                                  </ul>
                                </section>
                              </div>
                            </div>
                          )}

                          {helpAction === 'article-interview' && (
                            <div className="space-y-6">
                              <h3 className={`text-2xl font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                                {language === 'ar' ? 'النجاح في مقابلة العمل' : "Réussir son entretien d'embauche"}
                              </h3>
                              <div className={`prose max-w-none text-gray-600 space-y-6 ${isRTL ? 'text-right' : ''}`}>
                                <p className="italic">
                                  {language === 'ar' 
                                    ? 'المقابلة هي الخطوة الحاسمة. التحضير الجيد يقلل من التوتر ويزيد من فرصك في القبول.' 
                                    : "L'entretien est le moment de transformer l'essai. Une bonne préparation est la clé pour gérer son stress et convaincre le recruteur."}
                                </p>
                                <section className="space-y-3">
                                  <h4 className="font-bold text-[#173E7D] text-lg">
                                    {language === 'ar' ? 'المرحلة الأولى: قبل المقابلة' : "Étape 1 : La préparation (Avant)"}
                                  </h4>
                                  <ul className="list-disc list-inside space-y-2">
                                    <li>{language === 'ar' ? 'ابحث عن الشركة: افهم قيمها، مشاريعها، ومنافسيها.' : "Renseignez-vous sur l'entreprise : ses valeurs, ses actualités et ses concurrents."}</li>
                                    <li>{language === 'ar' ? 'جهز عرضك التقديمي: تدرب على الإجابة عن سؤال "حدثنا عن نفسك" في دقيقتين.' : "Préparez votre 'Pitch' : sachez répondre à la question 'Présentez-vous' en 2 minutes de façon structurée."}</li>
                                    <li>{language === 'ar' ? 'استخدم طريقة STAR: للإجابة على الأسئلة السلوكية (الموقف، المهمة، الإجراء، النتيجة).' : "Utilisez la méthode STAR (Situation, Tâche, Action, Résultat) pour illustrer vos compétences par des exemples concrets."}</li>
                                  </ul>
                                </section>
                                <section className="space-y-3">
                                  <h4 className="font-bold text-[#173E7D] text-lg">
                                    {language === 'ar' ? 'المرحلة الثانية: خلال المقابلة' : "Étape 2 : L'attitude (Pendant)"}
                                  </h4>
                                  <ul className="list-disc list-inside space-y-2">
                                    <li>{language === 'ar' ? 'لغة الجسد: حافظ على وضعية مستقيمة، تواصل بصري، وابتسامة واثقة.' : "Communication non-verbale : tenez-vous droit, maintenez un contact visuel et souriez."}</li>
                                    <li>{language === 'ar' ? 'الاستماع النشط: تأكد من فهم السؤال قبل الإجابة. لا تتردد في طلب توضيح.' : "Écoute active : assurez-vous d'avoir bien compris la question avant de répondre."}</li>
                                    <li>{language === 'ar' ? 'اطرح أسئلة: أظهر اهتمامك عبر طرح أسئلة حول الفريق أو تحديات المنصب.' : "Posez des questions : cela montre votre curiosité et votre motivation pour le poste."}</li>
                                  </ul>
                                </section>
                                <section className="space-y-3">
                                  <h4 className="font-bold text-[#173E7D] text-lg">
                                    {language === 'ar' ? 'المرحلة الثالثة: بعد المقابلة' : "Étape 3 : Le suivi (Après)"}
                                  </h4>
                                  <p>
                                    {language === 'ar' 
                                      ? 'أرسل بريداً إلكترونياً للشكر في غضون 24 ساعة، مؤكداً على حماسك للمنصب.' 
                                      : "Envoyez un mail de remerciement dans les 24h. C'est l'occasion de réitérer votre intérêt et de clarifier un point si nécessaire."}
                                  </p>
                                </section>
                              </div>
                            </div>
                          )}

                          {helpAction === 'contact-advice' && (
                            <div className="space-y-6">
                              <h3 className={`text-2xl font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                                {language === 'ar' ? 'هل تحتاج إلى نصيحة؟' : "Besoin d'un conseil ?"}
                              </h3>
                              <div className="space-y-4">
                                <div className="space-y-2">
                                  <label className={`block text-sm font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                                    {language === 'ar' ? 'البريد الإلكتروني' : "Adresse mail"}
                                  </label>
                                  <input 
                                    type="email" 
                                    value={contactEmail}
                                    onChange={(e) => setContactEmail(e.target.value)}
                                    className={`w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#173E7D] outline-none ${isRTL ? 'text-right' : ''}`}
                                    placeholder="exemple@mail.com"
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className={`block text-sm font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                                    {language === 'ar' ? 'الموضوع' : "Sujet"}
                                  </label>
                                  <input 
                                    type="text" 
                                    value={contactSubject}
                                    onChange={(e) => setContactSubject(e.target.value)}
                                    className={`w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#173E7D] outline-none ${isRTL ? 'text-right' : ''}`}
                                    placeholder={language === 'ar' ? 'كيف يمكننا مساعدتك؟' : "Comment pouvons-nous vous aider ?"}
                                  />
                                </div>
                                <div className="space-y-2">
                                  <label className={`block text-sm font-bold text-[#173E7D] ${isRTL ? 'text-right' : ''}`}>
                                    {lt('Message', 'Message', 'الرسالة')}
                                  </label>
                                  <textarea
                                    rows={5}
                                    value={contactMessage}
                                    onChange={(e) => setContactMessage(e.target.value)}
                                    maxLength={5000}
                                    placeholder={lt(
                                      'Describe your problem…',
                                      'Décrivez votre problème…',
                                      'صف مشكلتك…'
                                    )}
                                    className={`w-full p-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#173E7D] outline-none resize-y ${isRTL ? 'text-right' : ''}`}
                                  />
                                </div>
                                <button
                                  onClick={handleSupportSubmit}
                                  disabled={sendingSupport}
                                  className="w-full py-3 bg-[#173E7D] text-white rounded-xl font-bold hover:bg-blue-800 transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                                >
                                  {sendingSupport
                                    ? lt('Sending…', 'Envoi…', 'جارٍ الإرسال…')
                                    : lt('Send', 'Envoyer', 'إرسال')}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                              <HelpCircle size={24} />
                            </div>
                            <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.helpSupport')}</h3>
                          </div>

                          <div className="grid grid-cols-1 gap-4">
                            {[
                              { id: 'article-cv', title: language === 'ar' ? 'كيف تحسن سيرتك الذاتية؟' : "Comment optimiser son CV ?", desc: language === 'ar' ? 'اكتشف نصائحنا لجذب انتباه أصحاب العمل.' : "Découvrez nos astuces pour attirer l'œil des recruteurs.", icon: BookOpen },
                              { id: 'article-interview', title: language === 'ar' ? 'النجاح في مقابلة العمل' : "Réussir son entretien d'embauche", desc: language === 'ar' ? 'الأسئلة الكلاسيكية وكيفية الإجابة عليها.' : "Les questions classiques et comment y répondre.", icon: Sparkles },
                              { id: 'contact-advice', title: language === 'ar' ? 'هل تحتاج إلى نصيحة؟' : "Besoin d'un conseil ?", desc: language === 'ar' ? 'اتصل بنا للحصول على مساعدة شخصية.' : "Contactez-nous pour une aide personnalisée.", icon: MessageSquare }
                            ].map((item, i) => (
                              <button 
                                key={i} 
                                onClick={() => setHelpAction(item.id)}
                                className={`p-6 bg-gray-50 rounded-2xl hover:bg-gray-100 transition-all flex items-start gap-4 ${isRTL ? 'flex-row-reverse text-right' : 'text-left'}`}
                              >
                                <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-[#173E7D] shadow-sm shrink-0">
                                  <item.icon size={20} />
                                </div>
                                <div>
                                  <div className="font-bold text-[#173E7D]">{item.title}</div>
                                  <div className="text-xs text-gray-400 mt-1">{item.desc}</div>
                                </div>
                              </button>
                            ))}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {settingsTab === 'general' && (
                    <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                      <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                          <Globe size={24} />
                        </div>
                        <h3 className="text-xl font-bold text-[#173E7D]">{t('language')}</h3>
                      </div>
                      
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <button 
                          onClick={() => setLanguage('fr')}
                          className={`flex items-center justify-between p-6 rounded-2xl border-2 transition-all ${
                            language === 'fr' 
                              ? 'border-[#F68D58] bg-orange-50/50 shadow-lg shadow-orange-200/20' 
                              : 'border-gray-100 hover:border-gray-200 bg-white'
                          } ${isRTL ? 'flex-row-reverse' : ''}`}
                        >
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center shadow-sm text-2xl">🇫🇷</div>
                            <div className={isRTL ? 'text-right' : 'text-left'}>
                              <div className="font-bold text-[#173E7D] text-lg">{t('french')}</div>
                              <div className="text-xs text-gray-400">Français</div>
                            </div>
                          </div>
                          {language === 'fr' && (
                            <div className="w-6 h-6 bg-[#F68D58] rounded-full flex items-center justify-center text-white">
                              <CheckCircle2 size={14} />
                            </div>
                          )}
                        </button>

                        <button 
                          onClick={() => setLanguage('ar')}
                          className={`flex items-center justify-between p-6 rounded-2xl border-2 transition-all ${
                            language === 'ar' 
                              ? 'border-[#F68D58] bg-orange-50/50 shadow-lg shadow-orange-200/20' 
                              : 'border-gray-100 hover:border-gray-200 bg-white'
                          } ${isRTL ? 'flex-row-reverse' : ''}`}
                        >
                          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center shadow-sm text-2xl">🇩🇿</div>
                            <div className={isRTL ? 'text-right' : 'text-left'}>
                              <div className="font-bold text-[#173E7D] text-lg">{t('arabic')}</div>
                              <div className="text-xs text-gray-400">العربية</div>
                            </div>
                          </div>
                          {language === 'ar' && (
                            <div className="w-6 h-6 bg-[#F68D58] rounded-full flex items-center justify-center text-white">
                              <CheckCircle2 size={14} />
                            </div>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'security' && (
                    <div className="space-y-8">
                      <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                        <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                          <div className="w-12 h-12 bg-blue-50 text-[#173E7D] rounded-2xl flex items-center justify-center">
                            <Lock size={24} />
                          </div>
                          <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.accountSecurity')}</h3>
                        </div>
                        
                        <div className="space-y-6">
                          {/* Changer le mot de passe */}
                          <div className="p-6 bg-gray-50 rounded-2xl space-y-4">
                            <div className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className={isRTL ? 'text-right' : ''}>
                                <div className="font-bold text-[#173E7D]">{t('settings_new.changePassword')}</div>
                                <div className="text-xs text-gray-400">
                                  {language === 'ar' ? 'آخر تغيير قبل 3 أشهر' : 'Dernière modification il y a 3 mois'}
                                </div>
                              </div>
                              <button 
                                onClick={() => setIsChangingPassword(!isChangingPassword)}
                                className="px-4 py-2 bg-white border border-gray-200 rounded-xl text-sm font-bold text-[#173E7D] hover:bg-gray-100 transition-all"
                              >
                                {isChangingPassword ? (language === 'ar' ? 'إلغاء' : 'Annuler') : (language === 'ar' ? 'تغيير' : 'Modifier')}
                              </button>
                            </div>

                            {isChangingPassword && (
                              <div className="pt-4 border-t border-gray-200 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                  <div className="space-y-2">
                                    <label className={`block text-xs font-bold text-gray-500 ${isRTL ? 'text-right' : ''}`}>
                                      {language === 'ar' ? 'كلمة المرور الجديدة' : 'Nouveau mot de passe'}
                                    </label>
                                    <input 
                                      type="password"
                                      value={newPassword}
                                      onChange={(e) => setNewPassword(e.target.value)}
                                      className={`w-full p-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#173E7D] outline-none text-sm ${isRTL ? 'text-right' : ''}`}
                                      placeholder="••••••••"
                                    />
                                  </div>
                                  <div className="space-y-2">
                                    <label className={`block text-xs font-bold text-gray-500 ${isRTL ? 'text-right' : ''}`}>
                                      {language === 'ar' ? 'تأكيد كلمة المرور' : 'Confirmation du mot de passe'}
                                    </label>
                                    <input 
                                      type="password"
                                      value={confirmPassword}
                                      onChange={(e) => setConfirmPassword(e.target.value)}
                                      className={`w-full p-3 bg-white border border-gray-200 rounded-xl focus:ring-2 focus:ring-[#173E7D] outline-none text-sm ${isRTL ? 'text-right' : ''}`}
                                      placeholder="••••••••"
                                    />
                                  </div>
                                </div>
                                <div className={`flex ${isRTL ? 'justify-start' : 'justify-end'}`}>
                                  <button 
                                    onClick={() => {
                                      if (!newPassword || !confirmPassword) {
                                        alert(language === 'ar' ? 'يرجى ملء جميع الحقول.' : 'Veuillez remplir tous les champs.');
                                        return;
                                      }
                                      if (newPassword !== confirmPassword) {
                                        alert(language === 'ar' ? 'كلمات المرور غير متطابقة.' : 'Les mots de passe ne correspondent pas.');
                                        return;
                                      }
                                      alert(language === 'ar' ? 'تم تحديث كلمة المرور بنجاح!' : 'Mot de passe mis à jour avec succès !');
                                      setIsChangingPassword(false);
                                      setNewPassword('');
                                      setConfirmPassword('');
                                    }}
                                    className="px-6 py-2 bg-[#173E7D] text-white rounded-xl text-sm font-bold hover:bg-blue-800 transition-all"
                                  >
                                    {language === 'ar' ? 'حفظ' : 'Enregistrer'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Authentification à deux facteurs */}
                          <div className={`p-6 bg-gray-50 rounded-2xl flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={isRTL ? 'text-right' : ''}>
                              <div className="font-bold text-[#173E7D]">{t('settings_new.twoFactor')}</div>
                              <div className="text-xs text-gray-400">
                                {language === 'ar' ? 'أضف طبقة أمان إضافية' : 'Ajoutez une couche de sécurité supplémentaire'}
                              </div>
                            </div>
                            <div className="w-12 h-6 bg-gray-200 rounded-full relative cursor-pointer">
                              <div className={`absolute ${isRTL ? 'right-1' : 'left-1'} top-1 w-4 h-4 bg-white rounded-full shadow-sm`} />
                            </div>
                          </div>

                          {/* Email de récupération */}
                          <div className={`p-6 bg-gray-50 rounded-2xl flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                            <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center text-gray-400 shadow-sm">
                                <Shield size={20} />
                              </div>
                              <div className={isRTL ? 'text-right' : 'text-left'}>
                                <div className="font-bold text-[#173E7D]">{lt("Recovery email", "Email de récupération", "بريد الاسترداد")}</div>
                                <div className="text-xs text-gray-400">walid***@gmail.com</div>
                              </div>
                            </div>
                            <button className="text-sm font-bold text-[#173E7D] hover:underline">{lt("Edit", "Modifier", "تعديل")}</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {settingsTab === 'notifications' && (
                  <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                    <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                      <div className="w-12 h-12 bg-orange-50 text-[#F68D58] rounded-2xl flex items-center justify-center">
                        <Bell size={24} />
                      </div>
                      <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.notificationsPrefs')}</h3>
                    </div>

                    <div className="space-y-8">
                      <div className="space-y-4">
                        <h4 className={`text-xs font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>{lt("Delivery channels", "Canaux de réception", "قنوات الاستقبال")}</h4>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {[
                            { id: 'email', label: "Email", icon: Mail },
                            { id: 'push', label: "Push", icon: Bell },
                            { id: 'sms', label: "SMS", icon: Smartphone }
                          ].map((channel, i) => {
                            const isActive = notificationChannels[channel.id as keyof typeof notificationChannels];
                            return (
                              <button 
                                key={i} 
                                onClick={() => setNotificationChannels(prev => ({ ...prev, [channel.id]: !isActive }))}
                                className={`flex items-center gap-3 p-4 rounded-2xl border-2 transition-all ${isActive ? 'border-[#173E7D] bg-blue-50/30' : 'border-gray-100 hover:border-gray-200'} ${isRTL ? 'flex-row-reverse' : ''}`}
                              >
                                <channel.icon size={18} className={isActive ? 'text-[#173E7D]' : 'text-gray-400'} />
                                <span className={`font-bold text-sm ${isActive ? 'text-[#173E7D]' : 'text-gray-400'}`}>{channel.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-6">
                        <h4 className={`text-xs font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>{lt("Alert types", "Types d'alertes", "أنواع التنبيهات")}</h4>
                        {[
                          { id: 'jobAlerts', label: "Alertes emploi", desc: "Nouveaux postes correspondant à votre profil" },
                          { id: 'applications', label: "Mises à jour de candidature", desc: "Changements de statut de vos candidatures" },
                          { id: 'newsletter', label: "Newsletter carrière", desc: "Conseils et actualités du marché" }
                        ].map((pref, idx) => {
                          const isActive = notificationTypes[pref.id as keyof typeof notificationTypes];
                          return (
                            <div key={idx} className={`flex items-center justify-between ${isRTL ? 'flex-row-reverse' : ''}`}>
                              <div className={isRTL ? 'text-right' : ''}>
                                <div className="font-bold text-[#173E7D]">{pref.label}</div>
                                <div className="text-xs text-gray-400">{pref.desc}</div>
                              </div>
                              <div 
                                onClick={() => setNotificationTypes(prev => ({ ...prev, [pref.id]: !isActive }))}
                                className={`w-12 h-6 ${isActive ? 'bg-emerald-500' : 'bg-gray-200'} rounded-full relative cursor-pointer transition-colors`}
                              >
                                <div className={`absolute ${isActive ? (isRTL ? 'left-1' : 'right-1') : (isRTL ? 'right-1' : 'left-1')} top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all`} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {settingsTab === 'privacy' && (
                  <div className="bg-white rounded-[2.5rem] border border-gray-100 p-6 sm:p-8 lg:p-10 shadow-sm space-y-8">
                    <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
                      <div className="w-12 h-12 bg-emerald-50 text-emerald-500 rounded-2xl flex items-center justify-center">
                        <Shield size={24} />
                      </div>
                      <h3 className="text-xl font-bold text-[#173E7D]">{t('settings_new.privacy')}</h3>
                    </div>

                    <div className="space-y-6">
                      <div className={`flex items-center justify-between p-6 bg-gray-50 rounded-2xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className={isRTL ? 'text-right' : ''}>
                          <div className="font-bold text-[#173E7D]">{t('settings_new.profileVisibility')}</div>
                          <div className="text-xs text-gray-400">{lt("Let recruiters find your profile", "Permettre aux recruteurs de trouver votre profil", "السماح للموظِّفين بالعثور على ملفك")}</div>
                        </div>
                        <div 
                          onClick={() => setProfileVisible(!profileVisible)}
                          className={`w-12 h-6 ${profileVisible ? 'bg-emerald-500' : 'bg-gray-200'} rounded-full relative cursor-pointer transition-all`}
                        >
                          <div className={`absolute ${profileVisible ? (isRTL ? 'left-1' : 'right-1') : (isRTL ? 'right-1' : 'left-1')} top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all`} />
                        </div>
                      </div>

                      <div className={`flex items-center justify-between p-6 bg-gray-50 rounded-2xl ${isRTL ? 'flex-row-reverse' : ''}`}>
                        <div className={isRTL ? 'text-right' : ''}>
                          <div className="font-bold text-[#173E7D]">{lt("Hide me from my current employer", "Masquer mon profil actuel", "إخفاء ملفي عن صاحب العمل الحالي")}</div>
                          <div className="text-xs text-gray-400">{lt("Your current company will not be able to see your profile", "Votre entreprise actuelle ne pourra pas voir votre profil", "لن تتمكن شركتك الحالية من رؤية ملفك")}</div>
                        </div>
                        <div 
                          onClick={() => setHideCurrentEmployer(!hideCurrentEmployer)}
                          className={`w-12 h-6 ${hideCurrentEmployer ? 'bg-[#173E7D]' : 'bg-gray-200'} rounded-full relative cursor-pointer transition-all`}
                        >
                          <div className={`absolute ${hideCurrentEmployer ? (isRTL ? 'left-1' : 'right-1') : (isRTL ? 'right-1' : 'left-1')} top-1 w-4 h-4 bg-white rounded-full shadow-sm transition-all`} />
                        </div>
                      </div>
                    </div>
                  </div>
                )}


                {/* Danger Zone - Always visible at bottom of General or dedicated tab */}
              </div>
            </div>
          </div>
        );
      default:
        return (
          <div className="flex flex-col items-center justify-center h-[60vh] text-center space-y-4">
            <div className="w-20 h-20 bg-gray-100 text-gray-300 rounded-full flex items-center justify-center">
              <FileText size={40} />
            </div>
            <h2 className="text-2xl font-bold text-[#173E7D]">
              {language === 'ar' ? 'الصفحة قيد الإنشاء' : 'Page en construction'}
            </h2>
            <p className="text-gray-400 max-w-xs">
              {language === 'ar' 
                ? `الصفحة "${activeTab}" ستكون متاحة قريباً مع جميع ميزاتها.`
                : `La page "${activeTab}" sera bientôt disponible avec toutes ses fonctionnalités.`}
            </p>
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFB] flex" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* In-app toast (see showToast) */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-3rem)] max-w-md"
            role="status"
            aria-live="polite"
          >
            <div
              className={`flex items-center gap-4 rounded-[1.5rem] px-6 py-5 shadow-2xl border backdrop-blur-sm ${
                toast.type === 'success'
                  ? 'bg-white border-emerald-100 shadow-emerald-900/10'
                  : 'bg-white border-red-100 shadow-red-900/10'
              } ${isRTL ? 'flex-row-reverse text-right' : ''}`}
            >
              <div
                className={`shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center ${
                  toast.type === 'success' ? 'bg-emerald-50 text-emerald-500' : 'bg-red-50 text-red-500'
                }`}
              >
                {toast.type === 'success' ? <CheckCircle2 size={22} /> : <X size={22} />}
              </div>
              <p className="flex-1 font-bold text-[#173E7D] leading-snug">{toast.message}</p>
              <button
                onClick={() => setToast(null)}
                className="shrink-0 text-gray-300 hover:text-gray-500 transition-colors"
                aria-label={lt('Close', 'Fermer', 'إغلاق')}
              >
                <X size={18} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit job offer modal (opened from the Manage Jobs cards) */}
      <AnimatePresence>
        {editingJobId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-black/40 backdrop-blur-sm flex items-start md:items-center justify-center p-4 md:p-8 overflow-y-auto"
            onClick={() => !isSavingJob && setEditingJobId(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 280, damping: 26 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-[2rem] shadow-2xl border border-gray-100 w-full max-w-3xl my-auto overflow-hidden"
              dir={isRTL ? 'rtl' : 'ltr'}
            >
              <div className={`flex items-center justify-between gap-6 p-8 border-b border-gray-100 ${isRTL ? 'flex-row-reverse' : ''}`}>
                <div className={`flex items-center gap-5 ${isRTL ? 'flex-row-reverse' : ''}`}>
                  <div className="w-14 h-14 bg-blue-50 rounded-2xl flex items-center justify-center text-[#173E7D]">
                    <Pencil size={26} />
                  </div>
                  <div className={isRTL ? 'text-right' : ''}>
                    <h2 className="text-2xl font-display font-black text-[#173E7D] tracking-tight">
                      {lt('Edit job offer', "Modifier l'offre", 'تعديل العرض')}
                    </h2>
                    <p className="text-gray-500 text-sm font-medium mt-0.5">
                      {lt(
                        'Your changes are visible to candidates immediately.',
                        'Vos modifications sont visibles immédiatement par les candidats.',
                        'تظهر تعديلاتك للمرشحين فورًا.'
                      )}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setEditingJobId(null)}
                  disabled={isSavingJob}
                  className="shrink-0 w-11 h-11 rounded-2xl bg-gray-50 text-gray-400 hover:text-[#173E7D] hover:bg-gray-100 transition-all flex items-center justify-center disabled:opacity-40"
                  aria-label={lt('Close', 'Fermer', 'إغلاق')}
                >
                  <X size={20} />
                </button>
              </div>

              {isLoadingEditJob ? (
                <div className="p-20 flex flex-col items-center justify-center gap-4 text-gray-400">
                  <div className="w-10 h-10 border-4 border-gray-100 border-t-[#F68D58] rounded-full animate-spin" />
                  <p className="font-bold text-sm uppercase tracking-widest">
                    {lt('Loading…', 'Chargement…', 'جار التحميل…')}
                  </p>
                </div>
              ) : (
                <form onSubmit={handleUpdateJob} className="p-8 space-y-8 max-h-[65vh] overflow-y-auto">
                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-bold text-gray-900">{t('position')} *</label>
                    <input
                      type="text"
                      required
                      value={editJobData.title}
                      onChange={(e) => setEditJobData({ ...editJobData, title: e.target.value })}
                      className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                      <label className="text-sm font-bold text-gray-900">{lt("Wilaya *", "Wilaya *", "الولاية *")}</label>
                      <select
                        value={editJobData.wilaya}
                        onChange={(e) => setEditJobData({ ...editJobData, wilaya: e.target.value })}
                        className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                      >
                        {WILAYAS.map((w) => <option key={w} value={w}>{w}</option>)}
                      </select>
                    </div>
                    <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                      <label className="text-sm font-bold text-gray-900">{t('contractType')} *</label>
                      <select
                        value={editJobData.type}
                        onChange={(e) => setEditJobData({ ...editJobData, type: e.target.value })}
                        className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                      >
                        <option value="Temps plein">{lt("Full time", "Temps plein", "دوام كامل")}</option>
                        <option value="Temps partiel">{lt("Part time", "Temps partiel", "دوام جزئي")}</option>
                        <option value="Freelance">{lt("Freelance", "Freelance", "عمل حر")}</option>
                        <option value="Stage">{lt("Internship", "Stage", "تربص")}</option>
                        <option value="CDI">{lt("Permanent (CDI)", "CDI", "عقد دائم")}</option>
                        <option value="CDD">{lt("Fixed term (CDD)", "CDD", "عقد محدد المدة")}</option>
                      </select>
                    </div>
                    <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                      <label className="text-sm font-bold text-gray-900">{lt("Experience level *", "Niveau d'expérience *", "مستوى الخبرة *")}</label>
                      <select
                        value={editJobData.experience}
                        onChange={(e) => setEditJobData({ ...editJobData, experience: e.target.value })}
                        className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                      >
                        <option value="Débutant (0-2 ans)">{lt("Junior (0-2 yrs)", "Débutant (0-2 ans)", "مبتدئ (0-2 سنوات)")}</option>
                        <option value="Confirmé (3-5 ans)">{lt("Mid-level (3-5 yrs)", "Confirmé (3-5 ans)", "متمرس (3-5 سنوات)")}</option>
                        <option value="Senior (5-10 ans)">{lt("Senior (5-10 yrs)", "Senior (5-10 ans)", "خبير (5-10 سنوات)")}</option>
                        <option value="Expert (10+ ans)">{lt("Expert (10+ yrs)", "Expert (10+ ans)", "خبير أول (أكثر من 10 سنوات)")}</option>
                      </select>
                    </div>
                    <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                      <label className="text-sm font-bold text-gray-900">{lt('Status', 'Statut', 'الحالة')}</label>
                      <select
                        value={editJobData.status}
                        onChange={(e) => setEditJobData({ ...editJobData, status: e.target.value })}
                        className={`w-full px-6 py-4 rounded-2xl border border-gray-100 outline-none focus:border-[#173E7D] transition-all bg-white text-gray-700 ${isRTL ? 'text-right' : ''}`}
                      >
                        <option value="PUBLISHED">{lt('Active', 'Active', 'نشط')}</option>
                        <option value="CLOSED">{lt('Closed', 'Fermée', 'مغلقة')}</option>
                      </select>
                    </div>
                  </div>

                  <div className={`space-y-3 ${isRTL ? 'text-right' : ''}`}>
                    <label className="text-sm font-bold text-gray-900">{t('description')} *</label>
                    <RichTextEditor
                      lt={lt}
                      isRTL={isRTL}
                      value={editJobData.descriptionDoc}
                      onChange={(descriptionDoc) => setEditJobData({ ...editJobData, descriptionDoc })}
                    />
                  </div>

                  <div className={`flex items-center gap-4 pt-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                    <button
                      type="submit"
                      disabled={isSavingJob}
                      className="flex-1 bg-[#173E7D] text-white py-3.5 sm:py-5 rounded-[1.5rem] font-black text-[11px] uppercase tracking-[0.2em] hover:bg-blue-800 transition-all shadow-xl shadow-blue-900/10 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-3"
                    >
                      {isSavingJob ? (
                        <>
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          {lt('Saving…', 'Enregistrement…', 'جار الحفظ…')}
                        </>
                      ) : (
                        <>
                          <Save size={18} />
                          {lt('Save changes', 'Enregistrer', 'حفظ التعديلات')}
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingJobId(null)}
                      disabled={isSavingJob}
                      className="px-5 sm:px-8 py-3.5 sm:py-5 rounded-[1.5rem] bg-gray-50 text-gray-500 font-black text-[11px] uppercase tracking-[0.2em] hover:bg-gray-100 transition-all disabled:opacity-40"
                    >
                      {lt('Cancel', 'Annuler', 'إلغاء')}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile sidebar backdrop.
          Both conditions here were inverted: it rendered while the drawer was
          CLOSED, so arriving on mobile blurred the page with nothing open, and
          tapping the blur OPENED the menu instead of dismissing it. */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/20 backdrop-blur-sm z-40 lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* Mobile Sidebar */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.aside 
            initial={{ x: isRTL ? 260 : -260 }}
            animate={{ x: 0 }}
            exit={{ x: isRTL ? 260 : -260 }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className={`fixed inset-y-0 w-[260px] max-w-[85vw] bg-[#DEE6E2] border-gray-200 z-50 flex flex-col lg:hidden shadow-2xl ${
              isRTL ? 'right-0 border-l' : 'left-0 border-r'
            }`}
          >
            <div className="p-8 flex items-center justify-between">
              <Logo size="md" onClick={onGoHome} />
              <button onClick={() => setIsSidebarOpen(false)} className="p-2 hover:bg-white/50 rounded-lg transition-colors">
                <X size={20} className="text-[#173E7D]" />
              </button>
            </div>

            <nav className="flex-1 px-4 space-y-1 overflow-y-auto no-scrollbar">
              {user?.role === 'employer' ? (
                <>
                  <SidebarItem 
                    icon={BarChart3} 
                    label={t('dashboard')} 
                    active={activeTab === 'employer-dashboard'} 
                    onClick={() => { setActiveTab('employer-dashboard'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={Briefcase} 
                    label={t('manageJobs')} 
                    active={activeTab === 'manage-jobs'} 
                    onClick={() => { setActiveTab('manage-jobs'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={UsersIcon} 
                    label={t('candidates')} 
                    active={activeTab === 'candidates'} 
                    onClick={() => { setActiveTab('candidates'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem
                    icon={CalendarDays}
                    label={lt('Interviews', 'Entretiens', 'المقابلات')}
                    active={activeTab === 'interviews'}
                    onClick={() => { setActiveTab('interviews'); setIsSidebarOpen(false); }}
                  />
                  {/* Shown to every plan, locked below Annonces — the same
                      treatment the Corporate entries below already had.
                      Hiding it meant a free account could not see that AI
                      screening was something the platform does. */}
                  <SidebarItem
                    icon={Cpu}
                    label={lt('AI filter', 'Filtre IA', 'فلتر الذكاء الاصطناعي')}
                    active={activeTab === 'ai-filter'}
                    onClick={() => { setActiveTab('ai-filter'); setIsSidebarOpen(false); }}
                    locked={!access.aiFilter}
                    lockedHint={premiumLockHint}
                  />

                  <SectionLabel>{t('tools')}</SectionLabel>
                  <SidebarItem 
                    icon={PlusCircle} 
                    label={t('postJob')} 
                    active={activeTab === 'post-job'} 
                    onClick={() => { setActiveTab('post-job'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={Gem} 
                    label={t('subscription')} 
                    active={activeTab === 'subscription'} 
                    onClick={() => { setActiveTab('subscription'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={Building2} 
                    label={t('companyProfile')} 
                    active={activeTab === 'profile'} 
                    onClick={() => { setActiveTab('profile'); setIsSidebarOpen(false); }} 
                  />
                  {/* Corporate. Shown to every plan, reachable only with
                      Corporate: the entries say what the plan adds, which
                      hiding them cannot. */}
                  <SectionLabel>Corporate</SectionLabel>
                  <SidebarItem
                    icon={BookOpen}
                    label={lt('CV directory', 'Répertoire CV', 'دليل السير الذاتية')}
                    active={activeTab === 'repertoire-cv'}
                    onClick={() => { setActiveTab('repertoire-cv'); setIsSidebarOpen(false); }}
                    locked={!isCorporate}
                    lockedHint={corporateLockHint}
                  />
                  <SidebarItem
                    icon={BookOpen}
                    label={lt('CV database', 'Base de CV', 'قاعدة السير الذاتية')}
                    active={activeTab === 'sourcing-ia'}
                    onClick={() => { setActiveTab('sourcing-ia'); setIsSidebarOpen(false); }}
                    locked={!isCorporate}
                    lockedHint={corporateLockHint}
                  />
                  <SidebarItem
                    icon={Volume2}
                    label={lt('Oral presentations', 'Présentations orales', 'العروض الشفهية')}
                    active={activeTab === 'oral-results'}
                    onClick={() => { setActiveTab('oral-results'); setIsSidebarOpen(false); }}
                    locked={!isCorporate}
                    lockedHint={corporateLockHint}
                  />
                  <SidebarItem
                    icon={Award}
                    label={lt('Quiz results', 'Résultats Quiz', 'نتائج الاختبارات')}
                    active={activeTab === 'quiz-results'}
                    onClick={() => { setActiveTab('quiz-results'); setIsSidebarOpen(false); }}
                    locked={!isCorporate}
                    lockedHint={corporateLockHint}
                  />
                  <SidebarItem
                    icon={Star}
                    label={lt('Shortlist', 'Préselection', 'الانتقاء المسبق')}
                    active={activeTab === 'preselected'}
                    onClick={() => { setActiveTab('preselected'); setIsSidebarOpen(false); }}
                    locked={!isCorporate}
                    lockedHint={corporateLockHint}
                  />
                </>
              ) : (
                <>
                  <SidebarItem 
                    icon={BarChart3} 
                    label={t('dashboard')} 
                    active={activeTab === 'dashboard'} 
                    onClick={() => { setActiveTab('dashboard'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={Briefcase} 
                    label={t('jobs')} 
                    active={activeTab === 'jobs'} 
                    onClick={() => { setActiveTab('jobs'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={ClipboardList} 
                    label={t('myApplications')} 
                    active={activeTab === 'applications'} 
                    onClick={() => { setActiveTab('applications'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={Bookmark} 
                    label={t('saved')} 
                    active={activeTab === 'saved'} 
                    onClick={() => { setActiveTab('saved'); setIsSidebarOpen(false); }} 
                  />

                  <SectionLabel>{t('tools')}</SectionLabel>
                  <SidebarItem 
                    icon={FileText} 
                    label={t('cvMaker')} 
                    active={activeTab === 'cv-maker'} 
                    onClick={() => { setActiveTab('cv-maker'); setIsSidebarOpen(false); }} 
                  />
                  <SidebarItem 
                    icon={Brain} 
                    label="Quiz IA" 
                    active={activeTab === 'ai-quiz'} 
                    onClick={() => { 
                      setActiveTab('ai-quiz'); 
                      setIsSidebarOpen(false); 
                    }} 
                  />
                  <SidebarItem 
                    icon={User} 
                    label={t('myProfile')} 
                    active={activeTab === 'profile'} 
                    onClick={() => { setActiveTab('profile'); setIsSidebarOpen(false); }} 
                  />
                </>
              )}

              <SectionLabel>{t('account')}</SectionLabel>
              <SidebarItem 
                icon={Bell} 
                label={t('notifications')} 
                active={activeTab === 'notifications'} 
                onClick={() => { setActiveTab('notifications'); setIsSidebarOpen(false); }} 
              />
              <SidebarItem 
                icon={Settings} 
                label={t('settings')} 
                active={activeTab === 'settings'} 
                onClick={() => { setActiveTab('settings'); setIsSidebarOpen(false); }} 
              />
            </nav>

            <div className="p-4 mt-auto">
              <button 
                onClick={handleLogout}
                className={`w-full flex items-center gap-4 px-6 py-4 rounded-2xl text-red-500 hover:bg-red-50 transition-all font-bold ${isRTL ? 'flex-row-reverse' : ''}`}
              >
                <LogOut size={22} />
                <span>{t('logout')}</span>
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Desktop Sidebar */}
      <motion.aside 
        initial={false}
        animate={{ width: isSidebarOpen ? 260 : 0, opacity: isSidebarOpen ? 1 : 0 }}
        className={`bg-[#DEE6E2] border-r border-gray-200 overflow-hidden hidden lg:flex flex-col sticky top-0 h-screen ${isRTL ? 'border-l border-r-0' : 'border-r'}`}
      >
        <div className="p-8 flex items-center gap-3">
          <Logo size="md" onClick={onGoHome} />
        </div>

        <nav className="flex-1 px-4 space-y-1 overflow-y-auto no-scrollbar">
          {user?.role === 'employer' ? (
            <>
              <SidebarItem 
                icon={BarChart3} 
                label={t('dashboard')} 
                active={activeTab === 'employer-dashboard'} 
                onClick={() => setActiveTab('employer-dashboard')} 
              />
              <SidebarItem 
                icon={Briefcase} 
                label={t('manageJobs')} 
                active={activeTab === 'manage-jobs'} 
                onClick={() => setActiveTab('manage-jobs')} 
              />
              <SidebarItem 
                icon={UsersIcon} 
                label={t('candidates')} 
                active={activeTab === 'candidates'} 
                onClick={() => setActiveTab('candidates')} 
              />
              <SidebarItem
                icon={CalendarDays}
                label={lt('Interviews', 'Entretiens', 'المقابلات')}
                active={activeTab === 'interviews'}
                onClick={() => setActiveTab('interviews')}
              />
              {/* Shown to every plan, locked below Annonces. */}
              <SidebarItem
                icon={Cpu}
                label={lt('AI filter', 'Filtre IA', 'فلتر الذكاء الاصطناعي')}
                active={activeTab === 'ai-filter'}
                onClick={() => setActiveTab('ai-filter')}
                locked={!access.aiFilter}
                lockedHint={premiumLockHint}
              />

              {/* Corporate. Shown to every plan and padlocked without it,
                  the way the mobile drawer already did it. Hidden entirely,
                  this menu told a Free or Annonces customer on a laptop that
                  these five pages did not exist — which is a strange way to
                  sell them. The pages themselves refuse the plan too, and so
                  does the server behind each one. */}
              <SectionLabel>Corporate</SectionLabel>
              <SidebarItem
                icon={BookOpen}
                label={lt('CV directory', 'Répertoire CV', 'دليل السير الذاتية')}
                active={activeTab === 'repertoire-cv'}
                onClick={() => setActiveTab('repertoire-cv')}
                locked={!access.repertoireCv}
                lockedHint={corporateLockHint}
              />
              <SidebarItem
                icon={BookOpen}
                label={lt('CV database', 'Base de CV', 'قاعدة السير الذاتية')}
                active={activeTab === 'sourcing-ia'}
                onClick={() => setActiveTab('sourcing-ia')}
                locked={!access.sourcingIA}
                lockedHint={corporateLockHint}
              />
              <SidebarItem
                icon={Volume2}
                label={lt('Oral presentations', 'Présentations orales', 'العروض الشفهية')}
                active={activeTab === 'oral-results'}
                onClick={() => setActiveTab('oral-results')}
                locked={!access.oralPresentation}
                lockedHint={corporateLockHint}
              />
              <SidebarItem
                icon={Award}
                label={lt('Quiz results', 'Résultats Quiz', 'نتائج الاختبارات')}
                active={activeTab === 'quiz-results'}
                onClick={() => setActiveTab('quiz-results')}
                locked={!access.preselection}
                lockedHint={corporateLockHint}
              />
              <SidebarItem
                icon={Star}
                label={lt('Shortlist', 'Préselection', 'الانتقاء المسبق')}
                active={activeTab === 'preselected'}
                onClick={() => setActiveTab('preselected')}
                locked={!access.preselection}
                lockedHint={corporateLockHint}
              />
              <SectionLabel>{t('tools')}</SectionLabel>
              <SidebarItem 
                icon={PlusCircle} 
                label={t('postJob')} 
                active={activeTab === 'post-job'} 
                onClick={() => setActiveTab('post-job')} 
              />
              <SidebarItem 
                icon={Gem} 
                label={t('subscription')} 
                active={activeTab === 'subscription'} 
                onClick={() => setActiveTab('subscription')} 
              />
              <SidebarItem 
                icon={Building2} 
                label={t('companyProfile')} 
                active={activeTab === 'profile'} 
                onClick={() => setActiveTab('profile')} 
              />
            </>
          ) : (
            <>
              <SidebarItem 
                icon={LayoutDashboard} 
                label={t('dashboard')} 
                active={activeTab === 'dashboard'} 
                onClick={() => setActiveTab('dashboard')} 
              />
              <SidebarItem 
                icon={Briefcase} 
                label={t('jobs')} 
                active={activeTab === 'jobs'} 
                onClick={() => setActiveTab('jobs')} 
              />
              <SidebarItem 
                icon={ClipboardList} 
                label={t('myApplications')} 
                active={activeTab === 'applications'} 
                onClick={() => setActiveTab('applications')} 
              />
              <SidebarItem 
                icon={Bookmark} 
                label={t('saved')} 
                active={activeTab === 'saved'} 
                onClick={() => setActiveTab('saved')} 
              />

              <SectionLabel>{t('tools')}</SectionLabel>
              <SidebarItem 
                icon={FileText} 
                label={t('cvMaker')} 
                active={activeTab === 'cv-maker'} 
                onClick={() => setActiveTab('cv-maker')} 
              />
              <SidebarItem 
                icon={Brain} 
                label="Quiz IA" 
                active={activeTab === 'ai-quiz'} 
                onClick={() => setActiveTab('ai-quiz')} 
              />
              <SidebarItem 
                icon={User} 
                label={t('myProfile')} 
                active={activeTab === 'profile'} 
                onClick={() => setActiveTab('profile')} 
              />
            </>
          )}

          <SectionLabel>{t('account')}</SectionLabel>
          <SidebarItem 
            icon={Bell} 
            label={t('notifications')} 
            active={activeTab === 'notifications'} 
            onClick={() => setActiveTab('notifications')} 
          />
          <SidebarItem 
            icon={Settings} 
            label={t('settings')} 
            active={activeTab === 'settings'} 
            onClick={() => setActiveTab('settings')} 
          />
        </nav>

        <div className="p-4 mt-auto">
          <button 
            onClick={handleLogout}
            className={`w-full flex items-center gap-4 px-6 py-4 rounded-2xl text-red-500 hover:bg-red-50 transition-all font-bold ${isRTL ? 'flex-row-reverse' : ''}`}
          >
            <LogOut size={22} />
            <span>{t('logout')}</span>
          </button>
        </div>
      </motion.aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="h-20 bg-white border-b border-gray-100 flex items-center justify-between px-4 sm:px-6 lg:px-8 sticky top-0 z-30">
        <div className={`flex items-center gap-6 ${isRTL ? 'flex-row-reverse' : ''}`}>
          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 hover:bg-gray-100 rounded-xl transition-colors lg:hidden"
            >
              <Menu size={24} className="text-[#173E7D]" />
            </button>
            <div className={`hidden md:flex items-center gap-2 text-sm font-bold text-gray-400 uppercase tracking-widest ${isRTL ? 'flex-row-reverse' : ''}`}>
              <span>{language === 'ar' ? 'مساحة' : 'Espace'}</span>
              <ChevronRight size={14} className={isRTL ? 'rotate-180' : ''} />
              <span className="text-[#173E7D]">{t(activeTab)}</span>
            </div>
          </div>

          <div className={`flex items-center gap-6 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <button className="relative p-2 text-gray-400 hover:text-[#173E7D] transition-colors">
              <Bell size={22} />
              <span className="absolute top-2 right-2 w-2 h-2 bg-[#F68D58] rounded-full border-2 border-white"></span>
            </button>
            <div className="h-8 w-px bg-gray-100" />
            <div className={`flex items-center gap-3 ${isRTL ? 'flex-row-reverse' : ''}`}>
              <div className={`hidden sm:block ${isRTL ? 'text-left' : 'text-right'}`}>
                <div className="text-sm font-bold text-[#173E7D] leading-none">{displayIdentityName}</div>
                <div className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mt-1">
                  {user?.role === 'employer' 
                    ? (language === 'ar' ? 'صاحب عمل' : 'Employeur')
                    : (language === 'ar' ? 'باحث عن عمل' : 'Chercheur d\'emploi')}
                </div>
              </div>
              <div className="w-10 h-10 rounded-xl overflow-hidden border-2 border-gray-100">
                {displayIdentityPhoto ? (
                  <img src={displayIdentityPhoto} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-[#173E7D] text-white flex items-center justify-center font-black">
                    {(displayIdentityName || '?').trim().charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        </header>

        {/* Content Area */}
        <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto w-full overflow-x-hidden">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              {/* Promotes the next paid tier, above whatever page the
                  recruiter is on. Hidden on the subscription page itself,
                  where the full plans are already displayed. */}
              {user?.role === 'employer' && (
                <SubscriptionBanner
                  tier={recruiterTier}
                  language={language}
                  hidden={activeTab === 'subscription'}
                  onUpgrade={() => setActiveTab('subscription')}
                />
              )}

              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      {/* Candidate CV Modal */}
      <AnimatePresence>
        {/* Corporate is priced per client, so the plan card opens a
            conversation rather than a card form. */}
        <AnimatePresence>
          {corporateOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setCorporateOpen(false)}
              className="fixed inset-0 z-[120] bg-[#0A1118]/60 backdrop-blur-sm flex items-start md:items-center justify-center p-4 md:p-8 overflow-y-auto"
              role="dialog"
              aria-modal="true"
            >
              <motion.div
                initial={{ opacity: 0, y: 24, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 16, scale: 0.98 }}
                transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                onClick={(e) => e.stopPropagation()}
                dir={isRTL ? 'rtl' : 'ltr'}
                className="bg-white w-full max-w-2xl my-auto rounded-[2.5rem] shadow-2xl overflow-hidden"
              >
                <div className="bg-gradient-to-br from-[#0B1E3D] to-[#173E7D] px-8 md:px-12 py-10 text-white relative">
                  <button
                    onClick={() => setCorporateOpen(false)}
                    aria-label={lt('Close', 'Fermer', 'إغلاق')}
                    className={`absolute top-6 w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center ${isRTL ? 'left-6' : 'right-6'}`}
                  >
                    <X size={20} />
                  </button>

                  <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#D4AF37]">
                    {lt('Corporate', 'Corporate', 'كوربوريت')}
                  </p>
                  <h2 className="text-3xl md:text-4xl font-display font-black tracking-tight mt-2">
                    {lt('Talk to our team', 'Parlons de vos besoins', 'لنتحدث عن احتياجاتك')}
                  </h2>
                  <p className="text-blue-100/80 mt-3 max-w-lg font-medium leading-relaxed">
                    {lt(
                      'Corporate is priced around your hiring volume. Tell us what you need and we will come back with an offer.',
                      "Le plan Corporate est construit autour de votre volume de recrutement. Dites-nous ce qu'il vous faut et nous revenons vers vous avec une offre.",
                      'يُبنى عرض كوربوريت حسب حجم توظيفك. أخبرنا باحتياجك وسنعود إليك بعرض.'
                    )}
                  </p>
                </div>

                {corporateSent ? (
                  <div className="p-6 sm:p-8 lg:p-10 md:p-14 text-center">
                    <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                      <CheckCircle2 size={30} />
                    </div>
                    <h3 className="text-2xl font-display font-black text-[#173E7D] mt-6">
                      {lt('Request sent', 'Demande envoyée', 'تم إرسال الطلب')}
                    </h3>
                    <p className="text-gray-500 font-medium mt-3 max-w-md mx-auto">
                      {lt(
                        'Our team will contact you shortly. A confirmation is on its way to your inbox.',
                        "Notre équipe vous recontactera très prochainement. Une confirmation vient de vous être envoyée.",
                        'سيتصل بك فريقنا قريبًا. تم إرسال تأكيد إلى بريدك.'
                      )}
                    </p>
                    <button
                      onClick={() => setCorporateOpen(false)}
                      className="mt-8 px-5 sm:px-10 py-4 rounded-full bg-[#173E7D] text-white font-black text-[11px] uppercase tracking-widest hover:bg-[#F68D58] transition-all"
                    >
                      {lt('Close', 'Fermer', 'إغلاق')}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={submitCorporateEnquiry} className="p-8 md:p-12 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {([
                        ['companyName', lt('Company *', 'Entreprise *', 'الشركة *'), 'text'],
                        ['contactName', lt('Contact *', 'Contact *', 'جهة الاتصال *'), 'text'],
                        ['email', lt('Email *', 'Email *', 'البريد *'), 'email'],
                        ['phone', lt('Phone', 'Téléphone', 'الهاتف'), 'tel'],
                      ] as const).map(([key, label, type]) => (
                        <div key={key} className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                          <label className="text-[11px] font-black text-[#173E7D] uppercase tracking-widest">{label}</label>
                          <input
                            type={type}
                            value={(corporateForm as any)[key]}
                            onChange={(e) => setCorporateForm({ ...corporateForm, [key]: e.target.value })}
                            className={`w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 outline-none focus:border-[#173E7D] transition-all font-bold text-gray-700 ${isRTL ? 'text-right' : ''}`}
                          />
                        </div>
                      ))}

                      <div className={`space-y-2 md:col-span-2 ${isRTL ? 'text-right' : ''}`}>
                        <label className="text-[11px] font-black text-[#173E7D] uppercase tracking-widest">
                          {lt('Team size', "Taille de l'entreprise", 'حجم الشركة')}
                        </label>
                        <select
                          value={corporateForm.teamSize}
                          onChange={(e) => setCorporateForm({ ...corporateForm, teamSize: e.target.value })}
                          className={`w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 outline-none focus:border-[#173E7D] transition-all font-bold text-gray-700 ${isRTL ? 'text-right' : ''}`}
                        >
                          <option value="">{lt('Not specified', 'Non précisée', 'غير محدد')}</option>
                          {COMPANY_SIZES.map((size) => (
                            <option key={size} value={size}>{size}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className={`space-y-2 ${isRTL ? 'text-right' : ''}`}>
                      <label className="text-[11px] font-black text-[#173E7D] uppercase tracking-widest">
                        {lt('Your needs', 'Vos besoins', 'احتياجاتك')}
                      </label>
                      <textarea
                        rows={4}
                        value={corporateForm.message}
                        onChange={(e) => setCorporateForm({ ...corporateForm, message: e.target.value })}
                        placeholder={lt(
                          'How many roles are you hiring for, and in which fields?',
                          'Combien de postes recrutez-vous, et dans quels domaines ?',
                          'كم منصبًا توظف، وفي أي مجالات؟'
                        )}
                        className={`w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 outline-none focus:border-[#173E7D] transition-all font-bold text-gray-700 resize-none ${isRTL ? 'text-right' : ''}`}
                      />
                    </div>

                    <div className={`flex gap-3 pt-2 ${isRTL ? 'flex-row-reverse' : ''}`}>
                      <button
                        type="submit"
                        disabled={corporateSending}
                        className="flex-1 py-4 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#F0D989] text-[#0B1E3D] font-black text-[12px] uppercase tracking-[0.2em] hover:brightness-105 transition-all shadow-lg disabled:opacity-60"
                      >
                        {corporateSending
                          ? lt('Sending…', 'Envoi…', 'جارٍ الإرسال…')
                          : lt('Send my request', 'Envoyer ma demande', 'إرسال طلبي')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCorporateOpen(false)}
                        className="px-5 sm:px-8 py-4 rounded-2xl border border-gray-200 text-gray-500 font-black text-[12px] uppercase tracking-widest hover:bg-gray-50 transition-all"
                      >
                        {lt('Cancel', 'Annuler', 'إلغاء')}
                      </button>
                    </div>
                  </form>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {selectedCandidateCV && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setSelectedCandidateCV(null);
                setShowContactOptions(false);
              }}
              className="absolute inset-0 bg-black/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-4xl max-h-[90vh] rounded-[3rem] shadow-2xl relative z-10 overflow-hidden flex flex-col"
            >
              {/* Close control sits outside the document so the CV itself is
                  identical to what the candidate sees and what is exported. */}
              <button
                onClick={() => {
                  setSelectedCandidateCV(null);
                  setShowContactOptions(false);
                }}
                className="absolute top-8 right-8 z-20 text-white/70 hover:text-white transition-colors"
                aria-label="Fermer"
              >
                <X size={28} />
              </button>

              <div className="flex-1 overflow-y-auto no-scrollbar">
                {candidateCvLoading ? (
                  <div className="py-24 flex flex-col items-center gap-4 text-gray-400">
                    <div className="w-10 h-10 border-4 border-gray-100 border-t-[#F68D58] rounded-full animate-spin" />
                    <p className="font-bold text-xs uppercase tracking-widest">{lt("Loading CV…", "Chargement du CV…", "جارٍ تحميل السيرة الذاتية…")}</p>
                  </div>
                ) : candidateCvError ? (
                  <div className="py-24 px-5 sm:px-10 text-center">
                    <p className="text-xl font-black text-[#173E7D] mb-2">CV indisponible</p>
                    <p className="text-gray-400 font-medium">{candidateCvError}</p>
                  </div>
                ) : (
                  <>
                    {candidateCvDoc && !candidateCvHasBuilt && (
                      <div className="px-5 sm:px-10 pt-8">
                        <p className="text-[11px] font-black text-amber-700 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-3 uppercase tracking-widest">
                          Ce candidat n'a pas encore complété son CV en ligne
                        </p>
                      </div>
                    )}
                    {/* Same component, same design as the candidate's own CV. */}
                    <CVDocument
                      id="employer-cv-view-container"
                      data={candidateCvDoc ?? emptyCvDocument}
                      language={language}
                      photoUrl={candidateCvPhoto ?? selectedCandidateCV.avatar}
                      showFooter={false}
                      className="shadow-none border-0 rounded-none max-w-none"
                    />
                  </>
                )}
              </div>

              {/* CV Footer / Actions */}
              <div className="p-5 sm:p-8 lg:p-10 bg-gray-50 border-t border-gray-100 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
                  {/* Both of these had no onClick at all. */}
                  <button
                    onClick={handleDownloadCandidateCv}
                    disabled={downloadingCandidateCv || isGeneratingEmployerPDF}
                    className="w-full sm:w-auto px-5 sm:px-8 py-3.5 sm:py-4 bg-[#173E7D] text-white rounded-2xl font-black uppercase text-[11px] sm:text-sm tracking-wide sm:tracking-widest hover:bg-[#0A1118] transition-all shadow-xl shadow-blue-900/20 flex items-center justify-center gap-3 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {downloadingCandidateCv ? (
                      <>
                        <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        {lt('Downloading…', 'Téléchargement…', 'جارٍ التنزيل…')}
                      </>
                    ) : (
                      <>
                        <FileText size={20} /> {lt('Download CV', 'Télécharger le CV', 'تنزيل السيرة')}
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="w-full sm:w-auto px-5 sm:px-8 py-3.5 sm:py-4 bg-white text-[#173E7D] border border-gray-200 rounded-2xl font-black uppercase text-[11px] sm:text-sm tracking-wide sm:tracking-widest hover:bg-gray-50 transition-all"
                  >
                    {lt('Print', 'Imprimer', 'طباعة')}
                  </button>
                </div>
                <div className="relative w-full sm:w-auto">
                  <AnimatePresence>
                    {showContactOptions && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        className="absolute bottom-full right-0 mb-4 bg-white rounded-2xl shadow-2xl border border-gray-100 p-2 min-w-[200px] z-50"
                      >
                        <a 
                          href={`tel:${selectedCandidateCV.phone || ''}`}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-orange-50 rounded-xl transition-colors text-gray-700 font-bold text-sm"
                        >
                          <div className="w-8 h-8 bg-orange-100 text-[#F68D58] rounded-lg flex items-center justify-center">
                            <Phone size={16} />
                          </div>
                          Appeler au téléphone
                        </a>
                        <a 
                          href={`mailto:${selectedCandidateCV.email || ''}`}
                          className="flex items-center gap-3 px-4 py-3 hover:bg-blue-50 rounded-xl transition-colors text-gray-700 font-bold text-sm"
                        >
                          <div className="w-8 h-8 bg-blue-100 text-[#173E7D] rounded-lg flex items-center justify-center">
                            <Mail size={16} />
                          </div>
                          Contacter par mail
                        </a>
                      </motion.div>
                    )}
                  </AnimatePresence>
                  <button 
                    onClick={() => setShowContactOptions(!showContactOptions)}
                    className="w-full sm:w-auto px-5 sm:px-10 py-3.5 sm:py-4 bg-[#F68D58] text-white rounded-2xl font-black uppercase text-[11px] sm:text-sm tracking-wide sm:tracking-widest hover:bg-[#e57d47] transition-all shadow-xl shadow-orange-500/20"
                  >
                    Contacter le candidat
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Job Details Modal */}
      <AnimatePresence>
        {selectedJob && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 md:p-8">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedJob(null)}
              className="absolute inset-0 bg-black/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-4xl max-h-[90vh] rounded-[3rem] shadow-2xl relative z-10 overflow-hidden flex flex-col"
            >
              {/* Header */}
              <div className="bg-[#173E7D] p-5 sm:p-8 lg:p-10 text-white relative overflow-hidden">
                <button
                  onClick={() => setSelectedJob(null)}
                  aria-label={lt('Close', 'Fermer', 'إغلاق')}
                  className="absolute top-5 right-5 sm:top-8 sm:right-8 z-10 text-white/60 hover:text-white transition-colors"
                >
                  <X size={28} />
                </button>
                <div className="flex items-center gap-4 sm:gap-8">
                  <div className="w-16 h-16 sm:w-24 sm:h-24 bg-white/10 rounded-[2rem] flex items-center justify-center border border-white/20 shadow-2xl shrink-0">
                    <Building2 size={48} className="w-8 h-8 sm:w-12 sm:h-12" />
                  </div>
                  {/* pr-10 keeps a long title from running under the close
                      button, which sits over this block. */}
                  <div className="space-y-2 min-w-0 pr-10 sm:pr-12">
                    <h3 className="text-xl sm:text-3xl lg:text-4xl font-display font-black tracking-tight break-words">{selectedJob.title}</h3>
                    <p className="text-blue-200 text-sm sm:text-xl font-medium tracking-wide uppercase break-words">{selectedJob.company}</p>
                    <div className="flex flex-wrap gap-2 sm:gap-4 mt-4">
                      <span className="px-4 py-1.5 bg-white/10 rounded-full text-xs font-bold border border-white/10 flex items-center gap-2 max-w-full min-w-0">
                        <MapPin size={14} className="shrink-0" />
                        <span className="truncate">{selectedJob.location}</span>
                      </span>
                      <span className="px-4 py-1.5 bg-emerald-500/20 text-emerald-400 rounded-full text-xs font-bold border border-emerald-500/20 max-w-full break-words">
                        {selectedJob.type}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Content */}
              {/* overflow-x-hidden with the vertical scroll: a description is
                  whatever the recruiter pasted, and one long word — a URL, an
                  email, an unspaced line — used to widen the whole dialog and
                  leave the reader dragging sideways through it. Nothing here
                  is meant to scroll horizontally, so the axis is closed and
                  the text is made to wrap instead. */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden p-5 sm:p-8 lg:p-12 space-y-10 no-scrollbar">
                {/* min-w-0 on both columns: a grid track sizes to its widest
                    item by default, so without it the unbreakable word wins
                    and stretches the row regardless of the wrapping below. */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-12">
                  <div className="md:col-span-2 min-w-0 space-y-10">
                    <section className="space-y-5">
                      <h4 className="text-xs font-black text-gray-400 uppercase tracking-[0.3em] flex items-center gap-3">
                        <FileText size={16} className="text-[#F68D58] shrink-0" />
                        {lt('Job description', 'Description du poste', 'وصف المنصب')}
                      </h4>
                      {/* Formatted when the offer has a document, and the
                          recruiter's own line breaks when it does not —
                          RichTextView picks, so an offer from before the
                          editor reads exactly as it always did. */}
                      <RichTextView
                        rich={selectedJob.descriptionRich}
                        plain={selectedJob.description}
                        isRTL={isRTL}
                        className="text-gray-600 text-base sm:text-lg font-medium break-words"
                      />
                    </section>

                    {selectedJob.requirements?.length > 0 && (
                      <section className="space-y-5">
                        <h4 className="text-xs font-black text-gray-400 uppercase tracking-[0.3em] flex items-center gap-3">
                          <CheckCircle2 size={16} className="text-[#F68D58] shrink-0" />
                          {lt('Responsibilities', 'Missions & responsabilités', 'المهام والمسؤوليات')}
                        </h4>
                        <ul className="space-y-4">
                          {selectedJob.requirements.map((req, i) => (
                            <li key={i} className="flex items-start gap-4 text-gray-600 font-medium">
                              <div className="w-2 h-2 bg-[#F68D58] rounded-full mt-2 shrink-0" />
                              <span className="min-w-0 break-words">{req}</span>
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </div>

                  <div className="min-w-0 space-y-8">
                    {selectedJob.benefits?.length > 0 && (
                      <section className="space-y-5">
                        <h4 className="text-xs font-black text-gray-400 uppercase tracking-[0.3em]">{lt("Benefits", "Avantages", "المزايا")}</h4>
                        <div className="flex flex-wrap gap-2">
                          {selectedJob.benefits.map((ben, i) => (
                            <span key={i} className="px-4 py-2 bg-gray-50 text-[#173E7D] text-xs font-black rounded-xl border border-gray-100 max-w-full break-words">
                              {ben}
                            </span>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* The offer's own facts.
                        This panel used to hold the publication date alone,
                        while the salary, the seniority, the sector and
                        whether the job is remote were all loaded and then
                        never shown — so the dialog told a candidate less
                        about the offer than the card they clicked to open
                        it. Each row is omitted when the offer does not
                        state it, rather than printed as "Non précisé". */}
                    <section className="p-5 sm:p-8 bg-blue-50 rounded-[2.5rem] border border-blue-100 space-y-6">
                      <JobFact
                        label={lt('Salary', 'Rémunération', 'الأجر')}
                        value={selectedJob.salaryMin ? selectedJob.salary : null}
                      />
                      <JobFact
                        label={lt('Experience', 'Expérience', 'الخبرة')}
                        value={
                          selectedJob.experienceLevel
                            ? EXPERIENCE_LABEL[selectedJob.experienceLevel] ?? null
                            : null
                        }
                      />
                      <JobFact
                        label={lt('Contract', 'Contrat', 'العقد')}
                        value={selectedJob.type || null}
                      />
                      <JobFact
                        label={lt('Work mode', 'Mode de travail', 'نمط العمل')}
                        value={selectedJob.remote || null}
                      />
                      <JobFact
                        label={lt('Sector', 'Secteur', 'القطاع')}
                        value={selectedJob.sector || null}
                      />
                      <JobFact
                        label={lt('Location', 'Lieu', 'المكان')}
                        value={selectedJob.location || null}
                      />
                      <JobFact
                        label={lt('Published on', 'Date de publication', 'تاريخ النشر')}
                        /* Was a fixed "Il y a 2 jours" on every offer. */
                        value={
                          selectedJob.publishedAt
                            ? timeAgo(selectedJob.publishedAt)
                            : null
                        }
                      />
                    </section>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <div className="p-5 sm:p-8 lg:p-10 bg-gray-50 border-t border-gray-100 flex flex-col-reverse sm:flex-row sm:justify-between sm:items-center gap-3">
                <button
                  onClick={() => setSelectedJob(null)}
                  className="w-full sm:w-auto px-5 sm:px-8 py-3.5 sm:py-4 bg-white text-gray-400 border border-gray-200 rounded-2xl font-black uppercase text-[11px] sm:text-sm tracking-wide sm:tracking-widest hover:bg-gray-50 transition-all"
                >
                  {lt('Close', 'Fermer', 'إغلاق')}
                </button>
                <button
                  onClick={() => setShowApplyConfirmation(true)}
                  className="w-full sm:w-auto px-6 sm:px-12 py-3.5 sm:py-4 bg-[#173E7D] text-white rounded-2xl font-black uppercase text-[11px] sm:text-sm tracking-wide sm:tracking-widest hover:bg-[#0A1118] transition-all shadow-xl shadow-blue-900/20"
                >
                  {lt('Apply now', 'Postuler maintenant', 'قدّم الآن')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* What the candidate still owes their profile, asked once their
          application has gone rather than before they had an account. */}
      {profileGap && (
        <CompleteProfilePrompt
          language={language}
          jobTitle={profileGap.jobTitle}
          initial={profileGap.initial}
          onDone={(saved, values) => {
            setProfileGap(null);
            // Folded into the profile page's own state, so it shows what was
            // just saved rather than the empty fields it loaded with.
            if (saved && values) {
              setProfileData((prev) => ({
                ...prev,
                phone: values.phone || prev.phone,
                wilaya: normaliseWilaya(values.wilaya) || prev.wilaya,
                location: values.city || prev.location,
                jobTitle: values.currentJobTitle || prev.jobTitle,
              }));
            }
          }}
        />
      )}

      {/* Apply Confirmation Modal */}
      <AnimatePresence>
        {showApplyConfirmation && selectedJob && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowApplyConfirmation(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white w-full max-w-md rounded-[2.5rem] shadow-2xl relative z-10 overflow-hidden border border-white/20 p-6 sm:p-8 lg:p-10 text-center"
            >
              <div className="w-20 h-20 bg-blue-50 text-[#173E7D] rounded-3xl flex items-center justify-center mx-auto mb-8 shadow-inner">
                <Briefcase size={40} strokeWidth={1.5} />
              </div>
              <h3 className="text-2xl font-display font-black text-[#173E7D] mb-4 tracking-tighter">
                {language === 'ar' ? 'هل أنت متأكد من رغبتك في التقديم؟' : 'Êtes-vous sûr de vouloir postuler à cette offre ?'}
              </h3>
              <p className="text-sm text-gray-400 mb-10 font-medium leading-relaxed">
                {language === 'ar' ? 'سيتم إرسال ملفك الشخصي وسيرتك الذاتية إلى صاحب العمل.' : 'Votre profil et votre CV seront envoyés à l\'employeur.'}
              </p>
              
              <div className="flex flex-col gap-4">
                <button 
                  onClick={() => {
                    handleApplyToJob(selectedJob.id);
                    setShowApplyConfirmation(false);
                    setSelectedJob(null);
                  }}
                  className="w-full py-3.5 sm:py-5 bg-[#173E7D] text-white rounded-2xl font-black uppercase tracking-widest hover:bg-[#0A1118] transition-all shadow-xl shadow-blue-900/20"
                >
                  {language === 'ar' ? 'نعم، قدم الآن' : 'Oui, postuler'}
                </button>
                <button 
                  onClick={() => setShowApplyConfirmation(false)}
                  className="w-full py-3.5 sm:py-5 bg-white text-gray-400 border border-gray-200 rounded-2xl font-black uppercase tracking-widest hover:bg-gray-50 transition-all"
                >
                  {language === 'ar' ? 'إلغاء' : 'Annuler'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* Accept / refuse a candidature.
          Both send an e-mail the candidate cannot un-read, so neither is a
          one-click action. The refusal also offers a reason, which is stored
          on the application for the company and is deliberately not in the
          message that goes out. */}
      <AnimatePresence>
        {decision && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[#0B1E3D]/60 backdrop-blur-sm"
              onClick={() => !decisionSaving && setDecision(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 20 }}
              role="dialog"
              aria-modal="true"
              className={`bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl relative z-10 overflow-hidden border border-white/20 p-6 sm:p-9 ${isRTL ? 'text-right' : ''}`}
            >
              <div
                className={`w-16 h-16 rounded-3xl flex items-center justify-center mb-6 shadow-inner ${
                  decision.kind === 'ACCEPTED'
                    ? 'bg-emerald-50 text-emerald-500'
                    : 'bg-red-50 text-red-500'
                } ${isRTL ? 'ml-auto' : ''}`}
              >
                {decision.kind === 'ACCEPTED' ? <CheckCircle2 size={32} strokeWidth={1.75} /> : <XCircle size={32} strokeWidth={1.75} />}
              </div>

              <h3 className="text-2xl font-display font-black text-[#173E7D] mb-3 tracking-tighter">
                {decision.kind === 'ACCEPTED'
                  ? lt('Accept this candidate?', 'Retenir cette candidature ?', 'قبول هذا الترشح؟')
                  : lt('Reject this candidate?', 'Refuser cette candidature ?', 'رفض هذا الترشح؟')}
              </h3>

              <p className="text-sm text-gray-500 font-medium leading-relaxed mb-2">
                {decision.kind === 'ACCEPTED'
                  ? lt(
                      `${decision.candidate?.name} will be e-mailed the interview date and time below, under your company's name.`,
                      `${decision.candidate?.name} recevra un e-mail, au nom de votre entreprise, indiquant la date et l'heure de l'entretien ci-dessous.`,
                      `سيتلقى ${decision.candidate?.name} بريدًا إلكترونيًا باسم شركتكم يتضمن تاريخ ووقت المقابلة أدناه.`
                    )
                  : lt(
                      `${decision.candidate?.name} will be e-mailed a courteous rejection. No reason, score or analysis is included.`,
                      `${decision.candidate?.name} recevra un e-mail de refus courtois. Aucun motif, score ou analyse n'y figure.`,
                      `سيتلقى ${decision.candidate?.name} بريد اعتذار مهذب. لا يتضمن أي سبب أو درجة أو تحليل.`
                    )}
              </p>
              <p className="text-[11px] text-gray-400 font-bold mb-6">
                {lt(
                  'The e-mail is sent once. Repeating this does not send it again.',
                  "L'e-mail n'est envoyé qu'une fois. Répéter l'opération ne le renvoie pas.",
                  'يُرسَل البريد مرة واحدة فقط. تكرار العملية لا يعيد إرساله.'
                )}
              </p>

              {/* Booking the interview is part of accepting, not a step after
                  it: the e-mail the candidate is about to receive tells them
                  when to come in, so the time has to exist before it is sent.
                  The date and the hour are required; the rest is not. */}
              {decision.kind === 'ACCEPTED' && (
                <div className="mb-8 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-[#173E7D] uppercase tracking-widest">
                        {lt('Interview date', "Date de l'entretien", 'تاريخ المقابلة')}
                      </label>
                      <input
                        type="date"
                        value={interviewDate}
                        // Yesterday cannot be picked in the first place; the
                        // server checks again, because a disabled day in a
                        // date picker is not a rule.
                        min={new Date().toISOString().slice(0, 10)}
                        onChange={(e) => { setInterviewDate(e.target.value); setInterviewError(null); }}
                        className="w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 text-sm font-medium outline-none focus:border-[#173E7D] transition-colors"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-[#173E7D] uppercase tracking-widest">
                        {lt('Time', 'Heure', 'الوقت')}
                      </label>
                      <input
                        type="time"
                        value={interviewTime}
                        onChange={(e) => { setInterviewTime(e.target.value); setInterviewError(null); }}
                        className="w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 text-sm font-medium outline-none focus:border-[#173E7D] transition-colors"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-[#173E7D] uppercase tracking-widest">
                        {lt('Duration (minutes)', 'Durée (minutes)', 'المدة (دقائق)')}
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={480}
                        step={5}
                        value={interviewDuration}
                        onChange={(e) => setInterviewDuration(e.target.value)}
                        className="w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 text-sm font-medium outline-none focus:border-[#173E7D] transition-colors"
                      />
                    </div>
                    <div className="space-y-2">
                      <label className="text-[10px] font-black text-[#173E7D] uppercase tracking-widest">
                        {lt('Video link (optional)', 'Lien visio (facultatif)', 'رابط الاجتماع (اختياري)')}
                      </label>
                      <input
                        type="url"
                        dir="ltr"
                        value={interviewLink}
                        onChange={(e) => { setInterviewLink(e.target.value); setInterviewError(null); }}
                        placeholder="https://…"
                        className="w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 text-sm font-medium outline-none focus:border-[#173E7D] transition-colors"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[10px] font-black text-[#173E7D] uppercase tracking-widest">
                      {lt('Practical details (optional)', 'Informations pratiques (facultatif)', 'معلومات عملية (اختياري)')}
                    </label>
                    <textarea
                      value={interviewNotes}
                      onChange={(e) => setInterviewNotes(e.target.value)}
                      rows={2}
                      dir="auto"
                      maxLength={1000}
                      placeholder={lt(
                        'Address, floor, what to bring. Sent to the candidate.',
                        'Adresse, étage, documents à apporter. Transmis au candidat.',
                        'العنوان، الطابق، الوثائق المطلوبة. يُرسل إلى المرشح.'
                      )}
                      className="w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 text-sm font-medium outline-none focus:border-[#173E7D] transition-colors resize-none"
                    />
                  </div>

                  {interviewError && (
                    <p dir="auto" className="text-sm font-bold text-red-600">
                      {interviewError}
                    </p>
                  )}
                </div>
              )}

              {decision.kind === 'REJECTED' && (
                <div className="mb-8 space-y-2">
                  <label className="text-[10px] font-black text-[#173E7D] uppercase tracking-widest">
                    {lt('Internal reason (optional)', 'Motif interne (facultatif)', 'سبب داخلي (اختياري)')}
                  </label>
                  <textarea
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    rows={3}
                    dir="auto"
                    maxLength={2000}
                    placeholder={lt(
                      'For your records. Never sent to the candidate.',
                      "Pour vos archives. Jamais transmis au candidat.",
                      'لسجلاتكم. لا يُرسل إلى المرشح أبدًا.'
                    )}
                    className="w-full px-5 py-3.5 rounded-2xl border border-gray-100 bg-gray-50/50 text-sm font-medium outline-none focus:border-[#173E7D] transition-colors resize-none"
                  />
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  onClick={confirmDecision}
                  disabled={decisionSaving}
                  className={`flex-1 py-4 rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] text-white transition-all shadow-xl disabled:opacity-60 disabled:cursor-wait flex items-center justify-center gap-2 ${
                    decision.kind === 'ACCEPTED'
                      ? 'bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/20'
                      : 'bg-red-500 hover:bg-red-600 shadow-red-500/20'
                  }`}
                >
                  {decisionSaving && (
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  )}
                  {decisionSaving
                    ? lt('Sending…', 'Envoi…', 'جارٍ الإرسال…')
                    : decision.kind === 'ACCEPTED'
                      ? lt('Accept and notify', 'Retenir et informer', 'قبول وإبلاغ')
                      : lt('Reject and notify', 'Refuser et informer', 'رفض وإبلاغ')}
                </button>
                <button
                  onClick={() => setDecision(null)}
                  disabled={decisionSaving}
                  className="flex-1 py-4 bg-white text-gray-400 border border-gray-200 rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] hover:bg-gray-50 transition-all disabled:opacity-60"
                >
                  {lt('Cancel', 'Annuler', 'إلغاء')}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* One candidate's quiz, read in full: the questions as asked, what the
          candidate wrote, and the grading of each answer. Opened from the
          Résultats Quiz screen, which otherwise shows only a score.

          Corporate only, and not because of this line: the endpoint it calls
          is behind requireRecruiterTier("CORPORATE") and refuses a candidate
          who never applied to one of this company's offers. */}
      <AnimatePresence>
        {openQuizAttempt && (
          <QuizAnswersModal
            attemptId={openQuizAttempt.id}
            candidateName={openQuizAttempt.name}
            isRTL={isRTL}
            lt={lt}
            onClose={() => setOpenQuizAttempt(null)}
          />
        )}
      </AnimatePresence>

    </div>
  );
}