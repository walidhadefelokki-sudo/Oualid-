import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { X, Loader2, AlertCircle, Sparkles, Calendar, Mail, Briefcase } from 'lucide-react';

import quizService, { type RecruiterAttemptDetail } from '../../services/quiz.service';

/* -------------------------------------------------------------------------- *
 * One candidate's quiz, read in full.
 *
 * The Résultats Quiz list gives a recruiter a score and a ranking, which says
 * who to look at but nothing about why. This is the screen that answers "why":
 * the five questions as they were asked, what the candidate actually wrote, and
 * the grader's mark and note for each one.
 *
 * It fetches on open rather than arriving with the list. Five answers and five
 * written notes per candidate is a few kilobytes; across a page of a hundred
 * candidates it is most of a megabyte, nearly all of which nobody opens.
 *
 * Corporate only, and not because this file says so: GET /quiz/attempt/:id is
 * behind requireRecruiterTier("CORPORATE") and refuses an attempt by anyone who
 * never applied to one of this company's offers. A 403 here is rendered as a
 * 403, not worked around.
 * -------------------------------------------------------------------------- */

interface QuizAnswersModalProps {
  /** QuizAttempt id — the `id` carried by a row of the results list. */
  attemptId: string;

  /** Shown in the header while the attempt loads, so the panel is never blank. */
  candidateName: string;

  isRTL?: boolean;

  lt: (en: string, fr: string, ar: string) => string;

  onClose: () => void;
}

/** Navy for a good answer, gold for a middling one, red for a weak one. */
const scoreTone = (score: number): string => {
  if (score >= 75) return 'bg-[#0B1E3D] text-white';
  if (score >= 50) return 'bg-[#D4AF37]/15 text-[#8A6D1F] border border-[#D4AF37]/40';
  return 'bg-red-50 text-red-700 border border-red-200';
};

/** A difficulty the generator has not produced before falls back to its own
 *  name rather than to nothing, so a new value is visible instead of silent. */
const difficultyLabel = (
  difficulty: string,
  lt: (en: string, fr: string, ar: string) => string
): string => {
  switch (difficulty) {
    case 'EASY':
      return lt('Easy', 'Facile', 'سهل');
    case 'MEDIUM':
      return lt('Medium', 'Moyen', 'متوسط');
    case 'HARD':
      return lt('Hard', 'Difficile', 'صعب');
    default:
      return difficulty;
  }
};

const QuizAnswersModal: React.FC<QuizAnswersModalProps> = ({
  attemptId,
  candidateName,
  isRTL,
  lt,
  onClose,
}) => {
  const [attempt, setAttempt] = useState<RecruiterAttemptDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await quizService.getAttemptById(attemptId);
        if (!cancelled) setAttempt(data);
      } catch (err: any) {
        if (cancelled) return;
        /* The two refusals a recruiter can actually hit are worth telling
         * apart: one is "not your candidate", the other is "not your plan". */
        const status = err?.response?.status;
        setError(
          status === 403
            ? lt(
                'You cannot read this attempt.',
                "Vous n'avez pas accès à cette évaluation.",
                'ليس لديك حق الاطلاع على هذا التقييم.'
              )
            : status === 404
              ? lt(
                  'This attempt no longer exists.',
                  "Cette évaluation n'existe plus.",
                  'هذا التقييم لم يعد موجودًا.'
                )
              : lt(
                  'The answers could not be loaded.',
                  'Impossible de charger les réponses.',
                  'تعذر تحميل الإجابات.'
                )
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    /* The attempt id alone. `lt` is rebuilt on every render of the dashboard
     * above this, so listing it here would refetch the attempt each time any
     * unrelated state up there changed. The error message is read once, when
     * the request fails, and the panel is closed and reopened on a language
     * change anyway. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  // Escape closes, as it does on the other panels.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const profile = attempt?.candidate.candidateProfile;

  /* The recruiter's own mark wins when one has been recorded — that is the
   * point of having it — and the AI's is shown beside it, not replaced. */
  const overall = attempt?.recruiterScore ?? attempt?.aiScore ?? null;

  const taken = attempt?.submittedAt ?? attempt?.createdAt ?? null;

  const fullName = attempt
    ? `${attempt.candidate.firstName ?? ''} ${attempt.candidate.lastName ?? ''}`.trim() ||
      attempt.candidate.email
    : candidateName;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[120] bg-[#0A1118]/60 backdrop-blur-sm flex items-start md:items-center justify-center p-4 md:p-8 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={lt('Quiz answers', 'Réponses au quiz', 'إجابات الاختبار')}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 16, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
        onClick={(e) => e.stopPropagation()}
        dir={isRTL ? 'rtl' : 'ltr'}
        className="bg-white w-full max-w-3xl my-auto rounded-[2rem] md:rounded-[2.5rem] shadow-2xl overflow-hidden"
      >
        {/* ---------------------------- Header ---------------------------- */}
        <div className="bg-gradient-to-br from-[#0B1E3D] to-[#173E7D] px-6 md:px-10 py-8 text-white relative">
          <button
            onClick={onClose}
            aria-label={lt('Close', 'Fermer', 'إغلاق')}
            className={`absolute top-5 w-11 h-11 rounded-2xl bg-white/10 hover:bg-white/20 transition-colors flex items-center justify-center ${
              isRTL ? 'left-5' : 'right-5'
            }`}
          >
            <X size={20} />
          </button>

          <p className="text-[10px] font-black uppercase tracking-[0.3em] text-[#D4AF37]">
            {lt('AI assessment', 'Évaluation IA', 'تقييم بالذكاء الاصطناعي')}
          </p>

          <h2
            dir="auto"
            className={`text-2xl md:text-3xl font-display font-black tracking-tight mt-2 ${
              isRTL ? 'pl-14' : 'pr-14'
            }`}
          >
            {fullName}
          </h2>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-4 text-blue-100/80 text-sm font-medium">
            {attempt && (
              <span className="inline-flex items-center gap-2">
                <Mail size={14} />
                <span dir="ltr">{attempt.candidate.email}</span>
              </span>
            )}
            {profile?.currentJobTitle && (
              <span className="inline-flex items-center gap-2">
                <Briefcase size={14} />
                <span dir="auto">{profile.currentJobTitle}</span>
              </span>
            )}
            {taken && (
              <span className="inline-flex items-center gap-2">
                <Calendar size={14} />
                <span dir="auto">
                  {new Date(taken).toLocaleDateString(
                    isRTL ? 'ar-DZ' : 'fr-DZ',
                    { day: 'numeric', month: 'long', year: 'numeric' }
                  )}
                </span>
              </span>
            )}
          </div>

          {overall !== null && (
            <div className="flex flex-wrap items-center gap-3 mt-6">
              <div className="bg-white/10 rounded-2xl px-5 py-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-100/70">
                  {attempt?.recruiterScore != null
                    ? lt('Your score', 'Votre note', 'تقييمك')
                    : lt('AI score', 'Note IA', 'تقييم الذكاء الاصطناعي')}
                </p>
                <p className="text-3xl font-display font-black leading-none mt-1">
                  {Math.round(overall)}
                  <span className="text-base font-bold text-blue-100/60">/100</span>
                </p>
              </div>

              {/* Both marks, when the recruiter has overridden the AI. */}
              {attempt?.recruiterScore != null && attempt?.aiScore != null && (
                <div className="bg-white/5 rounded-2xl px-5 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-100/70">
                    {lt('AI score', 'Note IA', 'تقييم الذكاء الاصطناعي')}
                  </p>
                  <p className="text-3xl font-display font-black leading-none mt-1 text-blue-100/80">
                    {Math.round(attempt.aiScore)}
                    <span className="text-base font-bold text-blue-100/50">/100</span>
                  </p>
                </div>
              )}

              {attempt && (
                <div className="bg-white/5 rounded-2xl px-5 py-3">
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-blue-100/70">
                    {lt('Answered', 'Répondu', 'تمت الإجابة')}
                  </p>
                  <p className="text-3xl font-display font-black leading-none mt-1">
                    {attempt.answers.filter((a) => a.answer?.trim()).length}
                    <span className="text-base font-bold text-blue-100/60">
                      /{attempt.quiz?._count?.questions ?? attempt.answers.length}
                    </span>
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ---------------------------- Body ------------------------------ */}
        <div className="px-6 md:px-10 py-8 max-h-[60vh] overflow-y-auto">
          {loading && (
            <div className="flex flex-col items-center justify-center py-16 text-gray-500">
              <Loader2 size={28} className="animate-spin text-[#173E7D]" />
              <p className="mt-4 font-medium">
                {lt('Loading the answers…', 'Chargement des réponses…', '...جارٍ تحميل الإجابات')}
              </p>
            </div>
          )}

          {!loading && error && (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="w-14 h-14 rounded-2xl bg-red-50 flex items-center justify-center">
                <AlertCircle size={26} className="text-red-600" />
              </div>
              <p className="mt-4 font-bold text-gray-900" dir="auto">
                {error}
              </p>
            </div>
          )}

          {!loading && !error && attempt && attempt.answers.length === 0 && (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="w-14 h-14 rounded-2xl bg-gray-100 flex items-center justify-center">
                <Sparkles size={26} className="text-gray-400" />
              </div>
              <p className="mt-4 font-bold text-gray-900">
                {lt(
                  'This candidate has not answered yet.',
                  "Ce candidat n'a pas encore répondu.",
                  'لم يجب هذا المرشح بعد.'
                )}
              </p>
            </div>
          )}

          {!loading &&
            !error &&
            attempt?.answers.map((a, index) => {
              const answered = Boolean(a.answer?.trim());
              const mark = a.recruiterScore ?? a.aiScore ?? null;

              return (
                <div
                  key={a.id}
                  className={`${index > 0 ? 'mt-6 pt-6 border-t border-gray-100' : ''}`}
                >
                  {/* Question */}
                  <div className="flex items-start gap-3">
                    <span className="shrink-0 w-8 h-8 rounded-xl bg-[#0B1E3D] text-white text-sm font-black flex items-center justify-center">
                      {a.question?.order ?? index + 1}
                    </span>

                    <div className="flex-1 min-w-0">
                      <p
                        dir="auto"
                        className="font-bold text-gray-900 leading-relaxed"
                      >
                        {a.question?.question ??
                          lt(
                            'Question no longer available',
                            'Question non disponible',
                            'السؤال غير متاح'
                          )}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        {a.question?.skill && (
                          <span
                            dir="auto"
                            className="text-[11px] font-bold uppercase tracking-wider text-[#173E7D] bg-[#173E7D]/10 rounded-lg px-2.5 py-1"
                          >
                            {a.question.skill}
                          </span>
                        )}
                        {a.question?.difficulty && (
                          <span className="text-[11px] font-bold uppercase tracking-wider text-gray-500 bg-gray-100 rounded-lg px-2.5 py-1">
                            {difficultyLabel(a.question.difficulty, lt)}
                          </span>
                        )}
                        {mark !== null && (
                          <span
                            className={`text-[11px] font-black rounded-lg px-2.5 py-1 ${scoreTone(mark)}`}
                          >
                            {Math.round(mark)}/100
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* The candidate's own words. dir="auto" per answer: a
                      recruiter reading the French dashboard can be sent an
                      answer written in Arabic, and it has to lay out right. */}
                  <div className={`mt-3 ${isRTL ? 'mr-11' : 'ml-11'}`}>
                    {answered ? (
                      <p
                        dir="auto"
                        className="text-gray-700 leading-relaxed whitespace-pre-line bg-gray-50 rounded-2xl px-4 py-3 border border-gray-100"
                      >
                        {a.answer}
                      </p>
                    ) : (
                      <p className="text-gray-400 italic font-medium bg-gray-50 rounded-2xl px-4 py-3 border border-dashed border-gray-200">
                        {lt('Left blank', 'Laissée vide', 'تُركت فارغة')}
                      </p>
                    )}

                    {a.aiFeedback?.trim() && (
                      <div className="mt-3 flex items-start gap-2.5 bg-[#D4AF37]/[0.07] border border-[#D4AF37]/25 rounded-2xl px-4 py-3">
                        <Sparkles size={15} className="shrink-0 mt-0.5 text-[#8A6D1F]" />
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#8A6D1F]">
                            {lt('AI note', 'Analyse IA', 'تحليل الذكاء الاصطناعي')}
                          </p>
                          <p
                            dir="auto"
                            className="text-sm text-gray-700 leading-relaxed mt-1"
                          >
                            {a.aiFeedback}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

          {/* The grader's note on the attempt as a whole, when there is one. */}
          {!loading && !error && attempt?.feedback?.trim() && (
            <div className="mt-8 pt-6 border-t border-gray-100">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-gray-400">
                {lt('Overall note', "Analyse d'ensemble", 'التحليل العام')}
              </p>
              <p dir="auto" className="text-gray-700 leading-relaxed mt-2">
                {attempt.feedback}
              </p>
            </div>
          )}
        </div>

        {/* ---------------------------- Footer ---------------------------- */}
        <div className="px-6 md:px-10 py-5 bg-gray-50 border-t border-gray-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-3 rounded-2xl bg-[#0B1E3D] text-white font-bold hover:bg-[#173E7D] transition-colors"
          >
            {lt('Close', 'Fermer', 'إغلاق')}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
};

export default QuizAnswersModal;
