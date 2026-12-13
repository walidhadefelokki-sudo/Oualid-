import { useEffect, useRef, useState } from 'react';
import { Building2, Check, Eye, EyeOff, Lock, Mail, UserPlus } from 'lucide-react';
import {
  acceptInvitation,
  readInvitation,
  type InvitationPreview,
} from '../services/company.service';

/**
 * Joining a company account from the link in the invitation email.
 *
 * A full page rather than a modal: whoever opens this has no session, often
 * no account, and arrives from their mailbox with no idea what the site is.
 * The company and the person who invited them are named before anything is
 * asked for — an email that opens with "choose a password" and no context
 * reads as phishing, which is exactly what a recipient should suspect of it.
 *
 * The token in the address bar is a credential, so it is removed as soon as it
 * has been read: a reload or a shared screenshot should not carry it.
 */

/** The shortest password the server will take. Kept in step with passwordPolicy.ts. */
const MIN_PASSWORD_LENGTH = 10;

/** CompanyMemberRole, in each language the app speaks. */
const ROLE_LABEL: Record<string, { en: string; fr: string; ar: string }> = {
  OWNER: { en: 'Owner', fr: 'Propriétaire', ar: 'المالك' },
  ADMIN: { en: 'Admin', fr: 'Administrateur', ar: 'مدير' },
  HR_MANAGER: { en: 'HR manager', fr: 'Responsable RH', ar: 'مسؤول الموارد البشرية' },
  RECRUITER: { en: 'Recruiter', fr: 'Recruteur', ar: 'مسؤول التوظيف' },
};

interface Props {
  language: 'en' | 'fr' | 'ar';
  /** Receives the session exactly as the email/password flow delivers it. */
  onJoined: (payload: { token: string; user: any }) => void;
  /** Leaves this screen for the landing page, token already stripped. */
  onDismiss: () => void;
}

/** Takes the token out of the address bar without adding a history entry. */
const stripToken = () => {
  const url = new URL(window.location.href);
  url.searchParams.delete('equipe');
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
};

export default function TeamInvitation({ language, onJoined, onDismiss }: Props) {
  const isRTL = language === 'ar';
  const lt = (en: string, fr: string, ar: string) =>
    language === 'ar' ? ar : language === 'en' ? en : fr;

  const [invitation, setInvitation] = useState<InvitationPreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joined, setJoined] = useState<string | null>(null);

  // Held rather than re-read: the token leaves the address bar immediately.
  const token = useRef<string | null>(null);
  const read = useRef(false);

  useEffect(() => {
    if (read.current) return;
    read.current = true;

    const raw = new URLSearchParams(window.location.search).get('equipe');
    token.current = raw;
    stripToken();

    if (!raw) {
      setLoadError(
        lt('This invitation link is not valid.', "Ce lien d'invitation n'est pas valide.", 'رابط الدعوة غير صالح.')
      );
      return;
    }

    readInvitation(raw)
      .then(setInvitation)
      .catch((err) =>
        setLoadError(
          err?.response?.data?.message ??
            lt(
              'This invitation link is not valid.',
              "Ce lien d'invitation n'est pas valide.",
              'رابط الدعوة غير صالح.'
            )
        )
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const roleLabel = (role: string) => ROLE_LABEL[role]?.[language] ?? role;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.current || !invitation || joining) return;

    setJoinError(null);

    // Checked here as well as on the server, so a mistyped password is caught
    // before a round trip rather than after it.
    if (!invitation.hasAccount) {
      if (!firstName.trim()) {
        setJoinError(lt('Your first name is required.', 'Votre prénom est requis.', 'الاسم الأول مطلوب.'));
        return;
      }
      if (password.length < MIN_PASSWORD_LENGTH) {
        setJoinError(
          lt(
            `Your password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
            `Le mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères.`,
            `يجب أن تتكوّن كلمة المرور من ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`
          )
        );
        return;
      }
    }

    setJoining(true);
    try {
      const result = await acceptInvitation(token.current, {
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim() || undefined,
        password: invitation.hasAccount ? undefined : password,
      });

      localStorage.setItem('token', result.token);
      setJoined(result.companyName);

      /* A beat on the confirmation before the dashboard replaces it.
       *
       * Without it the screen swaps the instant the request returns, and
       * somebody who has just typed a password they will need again has no
       * sign that it was accepted. */
      window.setTimeout(() => onJoined({ token: result.token, user: result.user }), 1200);
    } catch (err: any) {
      setJoinError(
        err?.response?.data?.message ??
          lt(
            'Joining failed. Please try again.',
            "L'ajout a échoué. Veuillez réessayer.",
            'فشل الانضمام. حاول مرة أخرى.'
          )
      );
      setJoining(false);
    }
  };

  const shell =
    'min-h-screen bg-[#F8FAFB] flex items-center justify-center p-4 sm:p-6';
  const card =
    'bg-white rounded-[2.5rem] shadow-xl border border-gray-100 w-full max-w-lg overflow-hidden';
  const field =
    'w-full px-5 py-3.5 rounded-2xl border border-gray-200 outline-none focus:border-[#173E7D] ' +
    'transition-colors bg-white text-gray-800 font-bold placeholder:font-medium placeholder:text-gray-300';
  const label = 'block text-[11px] font-black uppercase tracking-[0.15em] text-gray-400 mb-2';

  /* ------------------------------- Refused ------------------------------- */
  if (loadError) {
    return (
      <div dir={isRTL ? 'rtl' : 'ltr'} className={shell}>
        <div className={`${card} p-6 sm:p-10 text-center`}>
          <div className="w-14 h-14 mx-auto mb-6 rounded-2xl bg-red-50 text-red-500 flex items-center justify-center text-2xl font-black">
            !
          </div>
          <h1 className="text-2xl font-black text-[#173E7D] mb-3">
            {lt('Invitation unavailable', 'Invitation indisponible', 'الدعوة غير متاحة')}
          </h1>
          <p className="text-gray-500 font-medium mb-8">{loadError}</p>
          <button
            onClick={onDismiss}
            className="w-full bg-[#173E7D] text-white py-4 rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] hover:bg-[#F68D58] transition-colors"
          >
            {lt('Go to the site', 'Aller sur le site', 'الذهاب إلى الموقع')}
          </button>
        </div>
      </div>
    );
  }

  /* ------------------------------- Reading ------------------------------- */
  if (!invitation) {
    return (
      <div dir={isRTL ? 'rtl' : 'ltr'} className={shell}>
        <div className={`${card} p-6 sm:p-10 text-center`}>
          <div className="w-14 h-14 mx-auto mb-6 border-4 border-gray-100 border-t-[#F68D58] rounded-full animate-spin" />
          <h1 className="text-2xl font-black text-[#173E7D]">
            {lt('Opening your invitation…', 'Ouverture de votre invitation…', 'جارٍ فتح دعوتك…')}
          </h1>
        </div>
      </div>
    );
  }

  /* ------------------------------- Joined -------------------------------- */
  if (joined) {
    return (
      <div dir={isRTL ? 'rtl' : 'ltr'} className={shell}>
        <div className={`${card} p-6 sm:p-10 text-center`}>
          <div className="w-16 h-16 mx-auto mb-6 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Check size={32} strokeWidth={3} />
          </div>
          <h1 className="text-2xl font-black text-[#173E7D] mb-2">
            {lt('You are in', 'Vous y êtes', 'تم انضمامك')}
          </h1>
          <p className="text-gray-500 font-medium">
            {lt(
              `You now have access to the ${joined} account.`,
              `Vous avez maintenant accès au compte ${joined}.`,
              `أصبح لديك الآن وصول إلى حساب ${joined}.`
            )}
          </p>
        </div>
      </div>
    );
  }

  /* -------------------------------- Accept -------------------------------- */
  return (
    <div dir={isRTL ? 'rtl' : 'ltr'} className={shell}>
      <div className={card}>
        <div className="bg-[#173E7D] px-6 sm:px-10 py-8 text-white">
          <div className={`flex items-center gap-3 mb-5 ${isRTL ? 'flex-row-reverse' : ''}`}>
            <div className="w-10 h-10 bg-white/15 rounded-xl flex items-center justify-center shrink-0">
              <UserPlus size={20} />
            </div>
            <span className="font-black uppercase tracking-[0.2em] text-[11px] text-[#AFC3E4]">
              {lt('Team invitation', "Invitation d'équipe", 'دعوة للفريق')}
            </span>
          </div>

          <div className={`flex items-center gap-4 ${isRTL ? 'flex-row-reverse' : ''}`}>
            {invitation.companyLogoUrl ? (
              <img
                src={invitation.companyLogoUrl}
                alt=""
                className="w-14 h-14 rounded-2xl object-cover bg-white shrink-0"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <Building2 size={26} />
              </div>
            )}
            <div className={`min-w-0 ${isRTL ? 'text-right' : ''}`}>
              <h1 className="text-2xl font-black leading-tight break-words">
                {invitation.companyName}
              </h1>
              <p className="text-[#AFC3E4] text-sm font-bold mt-1">
                {lt('as', 'en tant que', 'بصفة')} {roleLabel(invitation.role)}
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={submit} className="px-6 sm:px-10 py-8 space-y-6">
          <p className={`text-gray-600 leading-relaxed ${isRTL ? 'text-right' : ''}`}>
            {invitation.invitedByName
              ? lt(
                  `${invitation.invitedByName} invited you to work on this company account.`,
                  `${invitation.invitedByName} vous invite à travailler sur ce compte entreprise.`,
                  `${invitation.invitedByName} دعاك للعمل على حساب هذه الشركة.`
                )
              : lt(
                  'You have been invited to work on this company account.',
                  'Vous êtes invité(e) à travailler sur ce compte entreprise.',
                  'تمت دعوتك للعمل على حساب هذه الشركة.'
                )}{' '}
            {lt(
              'You will see the same offers, applications and tools as your colleagues.',
              'Vous verrez les mêmes offres, candidatures et outils que vos collègues.',
              'سترى نفس العروض والترشيحات والأدوات التي يراها زملاؤك.'
            )}
          </p>

          <div
            className={`flex items-center gap-3 px-5 py-3.5 bg-gray-50 border border-gray-100 rounded-2xl ${
              isRTL ? 'flex-row-reverse' : ''
            }`}
          >
            <Mail size={18} className="text-gray-400 shrink-0" />
            <span className="font-bold text-gray-700 text-sm break-all min-w-0">
              {invitation.email}
            </span>
          </div>

          {/* An address with an account already has a password. A link in a
              mailbox must not be a way to change one, so this only confirms. */}
          {!invitation.hasAccount ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={label} htmlFor="invite-first-name">
                    {lt('First name', 'Prénom', 'الاسم الأول')}
                  </label>
                  <input
                    id="invite-first-name"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    autoComplete="given-name"
                    className={`${field} ${isRTL ? 'text-right' : ''}`}
                    placeholder={lt('Nadia', 'Nadia', 'نادية')}
                  />
                </div>
                <div>
                  <label className={label} htmlFor="invite-last-name">
                    {lt('Last name', 'Nom', 'اللقب')}
                  </label>
                  <input
                    id="invite-last-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    autoComplete="family-name"
                    className={`${field} ${isRTL ? 'text-right' : ''}`}
                    placeholder={lt('Rahmani', 'Rahmani', 'رحماني')}
                  />
                </div>
              </div>

              <div>
                <label className={label} htmlFor="invite-password">
                  {lt('Choose a password', 'Choisissez un mot de passe', 'اختر كلمة مرور')}
                </label>
                <div className="relative">
                  <input
                    id="invite-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                    className={`${field} ${isRTL ? 'pl-12 text-right' : 'pr-12'}`}
                    placeholder="••••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={lt('Show password', 'Afficher le mot de passe', 'إظهار كلمة المرور')}
                    className={`absolute top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#173E7D] transition-colors ${
                      isRTL ? 'left-4' : 'right-4'
                    }`}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                <p className={`mt-2 text-xs text-gray-400 font-medium ${isRTL ? 'text-right' : ''}`}>
                  {lt(
                    `At least ${MIN_PASSWORD_LENGTH} characters.`,
                    `Au moins ${MIN_PASSWORD_LENGTH} caractères.`,
                    `${MIN_PASSWORD_LENGTH} أحرف على الأقل.`
                  )}
                </p>
              </div>
            </>
          ) : (
            <div
              className={`flex items-start gap-3 px-5 py-4 bg-blue-50/60 border border-blue-100 rounded-2xl ${
                isRTL ? 'flex-row-reverse text-right' : ''
              }`}
            >
              <Lock size={18} className="text-[#173E7D] shrink-0 mt-0.5" />
              <p className="text-sm text-[#173E7D] font-medium leading-relaxed min-w-0">
                {lt(
                  'This address already has an account. Confirm below and keep using your current password.',
                  "Cette adresse possède déjà un compte. Confirmez ci-dessous et continuez avec votre mot de passe actuel.",
                  'هذا العنوان لديه حساب بالفعل. أكّد أدناه وواصل باستخدام كلمة مرورك الحالية.'
                )}
              </p>
            </div>
          )}

          {joinError && (
            <p
              role="alert"
              className={`text-sm font-bold text-red-600 bg-red-50 border border-red-100 rounded-2xl px-5 py-3.5 ${
                isRTL ? 'text-right' : ''
              }`}
            >
              {joinError}
            </p>
          )}

          <button
            type="submit"
            disabled={joining}
            className="w-full bg-[#F68D58] text-white py-4 rounded-2xl font-black text-[11px] uppercase tracking-[0.2em] hover:bg-[#e57d47] transition-colors disabled:opacity-50 flex items-center justify-center gap-3"
          >
            {joining && (
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            )}
            {invitation.hasAccount
              ? lt('Confirm and join', "Confirmer et rejoindre", 'تأكيد والانضمام')
              : lt('Create my access', 'Créer mon accès', 'إنشاء وصولي')}
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="w-full text-center text-xs font-bold text-gray-400 hover:text-gray-600 transition-colors"
          >
            {lt("This isn't for me", "Ce n'est pas pour moi", 'هذه ليست لي')}
          </button>
        </form>
      </div>
    </div>
  );
}
