import { useState } from 'react';
import { motion } from 'motion/react';
import { Briefcase, CheckCircle2, MapPin, Phone, X } from 'lucide-react';
import candidateProfileService from '../services/candidateProfile.service';
import { WILAYAS } from '../constants';

/**
 * The rest of the candidate's profile, asked for once the application is in.
 *
 * These three fields — wilaya, city, current job title — used to be required
 * at registration, which put five fields between an advert and an account and
 * lost the traffic the adverts were paying for. They are still needed: a
 * recruiter filters by wilaya, and an application that arrives as an email
 * address and a CV is one nobody can place. So they are asked for here
 * instead, in the one moment the person is most willing to answer — they have
 * just applied, they want the job, and the form is between them and nothing.
 *
 * Skippable on purpose. A block moved from before the application to after it
 * is still a block, and the profile page asks for the same fields whenever
 * they come back. What this buys is that most people fill them in now.
 */

type Lang = 'en' | 'fr' | 'ar';

export interface ProfileGapFields {
  phone: string;
  wilaya: string;
  city: string;
  currentJobTitle: string;
}

interface Props {
  language: Lang;
  /** The offer they just applied to, named so the moment makes sense. */
  jobTitle?: string | null;
  /**
   * What the profile holds already.
   *
   * Only the blank ones are asked for. Somebody who gave a phone number at
   * registration should not be shown a phone field again — being asked twice
   * for something you have already given reads as the form not working.
   */
  initial: ProfileGapFields;
  /**
   * Saved, or dismissed. The caller closes either way.
   *
   * On a save the values come back, so a screen already showing the profile
   * can update without asking the server for what it just sent.
   */
  onDone: (saved: boolean, values?: ProfileGapFields) => void;
}

export default function CompleteProfilePrompt({ language, jobTitle, initial, onDone }: Props) {
  const isRTL = language === 'ar';
  const lt = (en: string, fr: string, ar: string) =>
    language === 'ar' ? ar : language === 'en' ? en : fr;

  const [phone, setPhone] = useState(initial.phone ?? '');
  const [wilaya, setWilaya] = useState(initial.wilaya ?? '');
  const [city, setCity] = useState(initial.city ?? '');
  const [currentJobTitle, setCurrentJobTitle] = useState(initial.currentJobTitle ?? '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /* Which fields this person is actually missing.
   *
   * Computed once from what arrived, not from the live inputs — otherwise a
   * field would vanish mid-sentence as soon as the first character was typed. */
  const [need] = useState(() => ({
    phone: !String(initial.phone ?? '').trim(),
    wilaya: !String(initial.wilaya ?? '').trim(),
    city: !String(initial.city ?? '').trim(),
    currentJobTitle: !String(initial.currentJobTitle ?? '').trim(),
  }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const values: ProfileGapFields = {
      phone: phone.trim(),
      wilaya: wilaya.trim(),
      city: city.trim(),
      currentJobTitle: currentJobTitle.trim(),
    };

    // Trim-based, like the registration form: `required` accepts a single
    // space, which would save a profile that only looks filled in. Only the
    // fields on screen are checked — the others are already saved.
    const blank = (Object.keys(need) as (keyof ProfileGapFields)[]).some(
      (key) => need[key] && !values[key]
    );
    if (blank) {
      setError(
        lt('Please fill in every field.', 'Merci de remplir tous les champs.', 'يرجى ملء جميع الحقول.')
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await candidateProfileService.updateProfile(values);
      onDone(true, values);
    } catch (err: any) {
      setError(
        err?.response?.data?.message ??
          lt(
            'Could not save. Please try again.',
            "L'enregistrement a échoué. Réessayez.",
            'تعذّر الحفظ. حاول مرة أخرى.'
          )
      );
      setSaving(false);
    }
  };

  const field =
    'w-full px-5 py-3 bg-gray-50 border border-gray-100 rounded-xl outline-none ' +
    'focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm';
  const label =
    'block text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1.5';

  return (
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[160] flex items-center justify-center p-4 sm:p-6"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="absolute inset-0 bg-black/60 backdrop-blur-md"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative z-10 w-full max-w-md bg-white rounded-[2.5rem] shadow-2xl border border-white/20 overflow-hidden max-h-[90vh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={() => onDone(false)}
          aria-label={lt('Close', 'Fermer', 'إغلاق')}
          className={`absolute top-6 ${isRTL ? 'left-6' : 'right-6'} text-gray-300 hover:text-gray-500 transition-all hover:rotate-90 duration-500`}
        >
          <X size={20} />
        </button>

        <div className="p-6 sm:p-8">
          {/* The application first: it has gone, and that is the news. The
              form is a follow-up, not a condition. */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-14 h-14 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-4">
              <CheckCircle2 size={28} strokeWidth={2.5} />
            </div>
            <h3 className="text-xl font-display font-black text-[#173E7D] tracking-tight">
              {lt('Application sent', 'Candidature envoyée', 'تم إرسال الترشح')}
            </h3>
            <p className="text-sm text-gray-400 font-light leading-relaxed mt-1.5">
              {jobTitle
                ? lt(
                    `Your application for « ${jobTitle} » is with the recruiter. Three quick details and your profile is complete.`,
                    `Votre candidature pour « ${jobTitle} » est partie. Trois détails et votre profil est complet.`,
                    `تم إرسال ترشحك لـ « ${jobTitle} ». ثلاث معلومات ويكتمل ملفك.`
                  )
                : lt(
                    'Your application is with the recruiter. Three quick details and your profile is complete.',
                    'Votre candidature est partie. Trois détails et votre profil est complet.',
                    'تم إرسال ترشحك. ثلاث معلومات ويكتمل ملفك.'
                  )}
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4">
            {/* Only for somebody who has none on file — a marketplace signup,
                for instance, where the phone is proved through the verified
                badge rather than typed at registration. */}
            {need.phone && (
              <div>
                <label className={`${label} ${isRTL ? 'text-right' : ''}`} htmlFor="cp-phone">
                  {lt('Phone number', 'Numéro de téléphone', 'رقم الهاتف')}
                </label>
                <div className="relative">
                  <div
                    className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400 pointer-events-none`}
                  >
                    <Phone size={16} />
                  </div>
                  <input
                    id="cp-phone"
                    type="tel"
                    dir="ltr"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={`${field} ${isRTL ? 'pr-11 pl-4' : 'pl-11 pr-4'}`}
                    placeholder="0555 00 00 00"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {need.wilaya && (
              <div>
                <label className={`${label} ${isRTL ? 'text-right' : ''}`} htmlFor="cp-wilaya">
                  {lt('Wilaya', 'Wilaya', 'الولاية')}
                </label>
                {/* The canonical list, so a recruiter filtering by wilaya
                    actually matches what was chosen here. */}
                <select
                  id="cp-wilaya"
                  value={wilaya}
                  onChange={(e) => setWilaya(e.target.value)}
                  className={`${field} ${isRTL ? 'text-right' : ''}`}
                >
                  <option value="">—</option>
                  {WILAYAS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              )}

              {need.city && (
              <div>
                <label className={`${label} ${isRTL ? 'text-right' : ''}`} htmlFor="cp-city">
                  {lt('City', 'Ville', 'المدينة')}
                </label>
                <div className="relative">
                  <div
                    className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400 pointer-events-none`}
                  >
                    <MapPin size={16} />
                  </div>
                  <input
                    id="cp-city"
                    type="text"
                    autoComplete="address-level2"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={`${field} ${isRTL ? 'pr-11 pl-4 text-right' : 'pl-11 pr-4'}`}
                    placeholder="Bab Ezzouar"
                  />
                </div>
              </div>
              )}
            </div>

            {need.currentJobTitle && (
            <div>
              <label className={`${label} ${isRTL ? 'text-right' : ''}`} htmlFor="cp-title">
                {lt(
                  'Current or desired job title',
                  'Poste actuel ou recherché',
                  'المنصب الحالي أو المطلوب'
                )}
              </label>
              <div className="relative">
                <div
                  className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400 pointer-events-none`}
                >
                  <Briefcase size={16} />
                </div>
                <input
                  id="cp-title"
                  type="text"
                  value={currentJobTitle}
                  onChange={(e) => setCurrentJobTitle(e.target.value)}
                  className={`${field} ${isRTL ? 'pr-11 pl-4 text-right' : 'pl-11 pr-4'}`}
                  placeholder={lt('Web developer', 'Développeur web', 'مطوّر ويب')}
                />
              </div>
            </div>
            )}

            {error && (
              <p
                role="alert"
                className="text-[11px] font-bold text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full bg-[#173E7D] text-white py-3.5 rounded-xl font-black text-sm uppercase tracking-[0.2em] hover:bg-[#F68D58] transition-all duration-500 disabled:opacity-60 flex items-center justify-center gap-3"
            >
              {saving && (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              )}
              {saving
                ? lt('Saving…', 'Enregistrement…', 'جارٍ الحفظ…')
                : lt('Save', 'Enregistrer', 'حفظ')}
            </button>

            <button
              type="button"
              onClick={() => onDone(false)}
              className="w-full text-center text-[11px] font-bold text-gray-400 hover:text-gray-600 transition-colors"
            >
              {lt('Later', 'Plus tard', 'لاحقاً')}
            </button>
          </form>
        </div>
      </motion.div>
    </div>
  );
}
