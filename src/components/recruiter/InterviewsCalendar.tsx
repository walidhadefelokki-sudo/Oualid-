import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  CalendarDays,
  Clock,
  Video,
  RefreshCw,
  Loader2,
  AlertCircle,
  CalendarX,
  MapPin,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

import applicationService, {
  type RecruiterInterview,
} from '../../services/application.service';

/* -------------------------------------------------------------------------- *
 * The interviews this company has booked.
 *
 * Every interview on this screen was created by accepting a candidate — there
 * is no separate "schedule an interview" step, because a date is now part of
 * the acceptance itself.
 *
 * Grouped by day rather than drawn as a month grid. A recruiter looking at
 * this wants "who is coming in, and when", and a grid of mostly-empty squares
 * answers that worse than a list does. The month navigation is there to look
 * back at a week that has passed.
 * -------------------------------------------------------------------------- */

interface InterviewsCalendarProps {
  isRTL?: boolean;
  lt: (en: string, fr: string, ar: string) => string;
}

/** Algiers, named rather than inherited: see the server's formatInterviewMoment. */
const TZ = 'Africa/Algiers';

const dayKey = (iso: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));

const monthKey = (iso: string) => dayKey(iso).slice(0, 7);

const formatDay = (iso: string, isRTL?: boolean) =>
  new Intl.DateTimeFormat(isRTL ? 'ar-DZ' : 'fr-FR', {
    timeZone: TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));

const formatTime = (iso: string, isRTL?: boolean) =>
  new Intl.DateTimeFormat(isRTL ? 'ar-DZ' : 'fr-FR', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

const formatMonth = (key: string, isRTL?: boolean) => {
  const [year, month] = key.split('-').map(Number);
  return new Intl.DateTimeFormat(isRTL ? 'ar-DZ' : 'fr-FR', {
    timeZone: TZ,
    month: 'long',
    year: 'numeric',
  }).format(new Date(Date.UTC(year, month - 1, 15)));
};

const shiftMonth = (key: string, by: number) => {
  const [year, month] = key.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};

const fullName = (interview: RecruiterInterview) => {
  const user = interview.application.candidate.user;
  return `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.email;
};

const STATUS_TONE: Record<string, string> = {
  SCHEDULED: 'bg-[#0B1E3D] text-white',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  CANCELLED: 'bg-gray-100 text-gray-500 border border-gray-200',
  NO_SHOW: 'bg-red-50 text-red-700 border border-red-200',
};

const statusLabel = (
  status: string,
  lt: InterviewsCalendarProps['lt']
): string => {
  switch (status) {
    case 'SCHEDULED':
      return lt('Scheduled', 'Programmé', 'مُبرمج');
    case 'COMPLETED':
      return lt('Done', 'Terminé', 'منتهٍ');
    case 'CANCELLED':
      return lt('Cancelled', 'Annulé', 'ملغى');
    case 'NO_SHOW':
      return lt('No show', 'Absent', 'لم يحضر');
    default:
      return status;
  }
};

const InterviewsCalendar: React.FC<InterviewsCalendarProps> = ({ isRTL, lt }) => {
  const [interviews, setInterviews] = useState<RecruiterInterview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // The month on screen. Starts on the current one, in Algiers time.
  const [month, setMonth] = useState(() => dayKey(new Date().toISOString()).slice(0, 7));

  const load = React.useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setInterviews(await applicationService.getInterviews());
    } catch (err: any) {
      console.error('Failed to load interviews:', err);
      setError(
        lt(
          'The interviews could not be loaded.',
          'Impossible de charger les entretiens.',
          'تعذر تحميل المقابلات.'
        )
      );
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* Grouped by day, within the month on screen. Sorted by the server, so the
   * insertion order of the map is already the order to render. */
  const days = useMemo(() => {
    const groups = new Map<string, RecruiterInterview[]>();

    for (const interview of interviews) {
      if (monthKey(interview.scheduledAt) !== month) continue;
      const key = dayKey(interview.scheduledAt);
      const bucket = groups.get(key);
      if (bucket) bucket.push(interview);
      else groups.set(key, [interview]);
    }

    return [...groups.entries()];
  }, [interviews, month]);

  const todayKey = dayKey(new Date().toISOString());

  const upcoming = useMemo(
    () =>
      interviews.filter(
        (i) => i.status === 'SCHEDULED' && new Date(i.scheduledAt).getTime() >= Date.now()
      ).length,
    [interviews]
  );

  /* Months that actually hold something, so the arrows are not a walk through
   * empty years looking for the one interview that exists. */
  const monthsWithInterviews = useMemo(
    () => new Set(interviews.map((i) => monthKey(i.scheduledAt))),
    [interviews]
  );

  return (
    <div className="space-y-8" dir={isRTL ? 'rtl' : 'ltr'}>
      {/* ------------------------------ Header ------------------------------ */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className={isRTL ? 'text-right' : ''}>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-display font-black text-[#173E7D] tracking-tight flex items-center gap-3">
            <CalendarDays size={30} className="text-[#D4AF37]" />
            {lt('Interviews', 'Entretiens', 'المقابلات')}
          </h1>
          <p className="text-gray-500 font-medium mt-2 leading-relaxed">
            {lt(
              'Every interview booked when you accepted a candidate.',
              'Tous les entretiens programmés lors de l’acceptation d’un candidat.',
              'كل مقابلة تم تحديدها عند قبول مرشح.'
            )}
          </p>
        </div>

        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl border border-gray-200 bg-white font-bold text-[#173E7D] hover:bg-gray-50 transition disabled:opacity-60"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          {lt('Refresh', 'Actualiser', 'تحديث')}
        </button>
      </div>

      {/* ---------------------------- Month strip --------------------------- */}
      <div className="flex items-center justify-between gap-4 bg-white rounded-[2rem] border border-gray-100 shadow-sm px-5 py-4">
        <button
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
          aria-label={lt('Previous month', 'Mois précédent', 'الشهر السابق')}
          className="w-11 h-11 rounded-2xl border border-gray-200 flex items-center justify-center hover:bg-gray-50 transition"
        >
          {isRTL ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>

        <div className="text-center min-w-0">
          <p className="font-display font-black text-lg text-[#0B1E3D] capitalize truncate">
            {formatMonth(month, isRTL)}
          </p>
          <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mt-0.5">
            {upcoming === 0
              ? lt('No interview ahead', 'Aucun entretien à venir', 'لا مقابلات قادمة')
              : upcoming === 1
                ? lt('1 interview ahead', '1 entretien à venir', 'مقابلة واحدة قادمة')
                : lt(
                    `${upcoming} interviews ahead`,
                    `${upcoming} entretiens à venir`,
                    `${upcoming} مقابلات قادمة`
                  )}
          </p>
        </div>

        <button
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
          aria-label={lt('Next month', 'Mois suivant', 'الشهر التالي')}
          className="w-11 h-11 rounded-2xl border border-gray-200 flex items-center justify-center hover:bg-gray-50 transition"
        >
          {isRTL ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
        </button>
      </div>

      {/* ------------------------------- Body ------------------------------- */}
      {loading && (
        <div className="flex flex-col items-center justify-center py-20 text-gray-500">
          <Loader2 size={28} className="animate-spin text-[#173E7D]" />
          <p className="mt-4 font-medium">
            {lt('Loading…', 'Chargement…', '...جارٍ التحميل')}
          </p>
        </div>
      )}

      {!loading && error && (
        <div className="flex flex-col items-center justify-center py-16 text-center bg-white rounded-[2rem] border border-gray-100">
          <div className="w-14 h-14 rounded-2xl bg-red-50 flex items-center justify-center">
            <AlertCircle size={26} className="text-red-600" />
          </div>
          <p className="mt-4 font-bold text-gray-900">{error}</p>
          <button
            onClick={load}
            className="mt-5 px-5 py-2.5 rounded-2xl bg-[#0B1E3D] text-white font-bold hover:bg-[#173E7D] transition"
          >
            {lt('Try again', 'Réessayer', 'إعادة المحاولة')}
          </button>
        </div>
      )}

      {!loading && !error && days.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-center bg-white rounded-[2rem] border border-gray-100">
          <div className="w-16 h-16 rounded-3xl bg-gray-100 flex items-center justify-center">
            <CalendarX size={30} className="text-gray-400" />
          </div>
          <h2 className="mt-5 font-display font-black text-xl text-[#0B1E3D]">
            {lt(
              'Nothing this month',
              'Aucun entretien ce mois-ci',
              'لا مقابلات هذا الشهر'
            )}
          </h2>
          <p className="mt-2 text-gray-500 font-medium max-w-md leading-relaxed">
            {monthsWithInterviews.size === 0
              ? lt(
                  'An interview is booked when you accept a candidate from the applications screen.',
                  'Un entretien est programmé lorsque vous acceptez un candidat depuis l’écran des candidatures.',
                  'تُحدَّد المقابلة عند قبول مرشح من شاشة الترشيحات.'
                )
              : lt(
                  'Use the arrows to find the month you are looking for.',
                  'Utilisez les flèches pour parcourir les autres mois.',
                  'استخدم الأسهم للتنقل بين الأشهر.'
                )}
          </p>
        </div>
      )}

      {!loading &&
        !error &&
        days.map(([key, entries], dayIndex) => (
          <motion.div
            key={key}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(dayIndex * 0.04, 0.3) }}
            className="bg-white rounded-[2rem] border border-gray-100 shadow-sm overflow-hidden"
          >
            <div
              className={`px-6 py-4 border-b border-gray-100 flex items-center justify-between gap-3 ${
                key === todayKey ? 'bg-[#D4AF37]/10' : 'bg-gray-50/80'
              }`}
            >
              <p className="font-display font-black text-[#0B1E3D] capitalize truncate">
                {formatDay(entries[0].scheduledAt, isRTL)}
              </p>
              {key === todayKey && (
                <span className="shrink-0 text-[10px] font-black uppercase tracking-[0.2em] text-[#8A6D1F]">
                  {lt("Today", "Aujourd'hui", 'اليوم')}
                </span>
              )}
            </div>

            <ul>
              {entries.map((interview) => (
                <li
                  key={interview.id}
                  className="px-6 py-5 border-b border-gray-50 last:border-b-0 flex flex-col md:flex-row md:items-center gap-4"
                >
                  {/* Time */}
                  <div className="shrink-0 md:w-28">
                    <p className="font-display font-black text-xl text-[#173E7D] tabular-nums">
                      {formatTime(interview.scheduledAt, isRTL)}
                    </p>
                    {interview.durationMinutes ? (
                      <p className="text-xs font-bold text-gray-400 flex items-center gap-1 mt-0.5">
                        <Clock size={12} />
                        {interview.durationMinutes} min
                      </p>
                    ) : null}
                  </div>

                  {/* Who, and for what */}
                  <div className="flex-1 min-w-0">
                    <p dir="auto" className="font-bold text-gray-900 truncate">
                      {fullName(interview)}
                    </p>
                    <p dir="auto" className="text-sm text-gray-500 truncate">
                      {interview.application.job.title}
                    </p>

                    {interview.notes && (
                      <p
                        dir="auto"
                        className="text-sm text-gray-500 mt-2 flex items-start gap-1.5"
                      >
                        <MapPin size={13} className="shrink-0 mt-0.5" />
                        <span className="min-w-0">{interview.notes}</span>
                      </p>
                    )}
                  </div>

                  {/* Status and link */}
                  <div className="shrink-0 flex items-center gap-2">
                    {interview.meetingUrl && (
                      <a
                        href={interview.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 font-bold text-sm text-[#173E7D] hover:bg-gray-50 transition"
                      >
                        <Video size={15} />
                        {lt('Join', 'Rejoindre', 'انضمام')}
                      </a>
                    )}

                    <span
                      className={`text-[11px] font-black rounded-lg px-3 py-1.5 whitespace-nowrap ${
                        STATUS_TONE[interview.status] ?? STATUS_TONE.CANCELLED
                      }`}
                    >
                      {statusLabel(interview.status, lt)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </motion.div>
        ))}
    </div>
  );
};

export default InterviewsCalendar;
