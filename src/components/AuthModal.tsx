import React, { useState } from 'react';
import { EVENTS, trackEvent } from '../analytics';
import { motion, AnimatePresence } from 'motion/react';
import { X, User, Building2, Mail, Lock, Eye, EyeOff, ArrowRight, ArrowLeft, Phone, Briefcase } from 'lucide-react';
import api from '../services/api';
import { WILAYAS } from '../constants';
import Logo from './Logo';

import { translations, Language } from '../translations';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  initialRole?: 'user' | 'employer';
  initialStep?: 'selection' | 'form';
  // Called with the backend's { token, user } payload once signup or
  // Google sign-in succeeds, so the parent (App.tsx) can update session
  // state and route to the dashboard.
  onAuthSuccess?: (result: { token: string; user: any }) => void;
}

export default function AuthModal({ isOpen, onClose, language, initialRole, initialStep, onAuthSuccess }: AuthModalProps) {
  const [step, setStep] = useState<'selection' | 'form'>(initialStep || 'selection');
  const [role, setRole] = useState<'user' | 'employer'>(initialRole || 'user');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  // Separate from `loading` so the Google button can show its own state while
  // the browser navigates away, without disabling the email/password form.
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync state if props change (when modal is opened)
  React.useEffect(() => {
    if (isOpen) {
      if (initialRole) setRole(initialRole);
      if (initialStep) setStep(initialStep);
    }
  }, [isOpen, initialRole, initialStep]);

  const [formData, setFormData] = useState({
    name: '',
    companyName: '',
    email: '',
    password: '',
    confirmPassword: '',
    // Candidate profile, required at registration so a recruiter receives an
    // application they can actually place. The bio, the identity photo and
    // the oral presentation stay optional and are filled in later.
    phone: '',
    wilaya: '',
    city: '',
    jobTitle: '',
  });

  const isRTL = language === 'ar';

  const t = {
    en: {
      title: "Join Dar L'emploi",
      subtitle: "Choose your profile to start",
      candidate: "Find a job",
      candidateDesc: "Find the best opportunities and manage your applications.",
      employer: "Find talent",
      employerDesc: "Post offers and find the best talent in Algeria.",
      fullName: "Full Name",
      companyName: "Company Name",
      email: "Email Address",
      password: "Password",
      confirmPassword: "Confirm Password",
      signup: "Sign up",
      google: "Continue with Google",
      back: "Back",
      passwordsDontMatch: "Passwords do not match.",
      companyNameRequired: "Please enter your company name.",
      phone: "Phone number",
      wilaya: "Wilaya",
      city: "City",
      jobTitle: "Current or desired job title",
      profileRequired: "Please complete every field so employers can place your application.",
      invalidEmail: "Please enter a valid email address.",
      error: "An error occurred during registration."
    },
    fr: {
      title: "Rejoignez Dar L'emploi",
      subtitle: "Choisissez votre profil pour commencer",
      candidate: "Trouvez un emploi",
      candidateDesc: "Trouvez les meilleures opportunités et gérez vos candidatures.",
      employer: "Trouvez des talents",
      employerDesc: "Publiez des offres et trouvez les meilleurs talents en Algérie.",
      fullName: "Nom complet",
      companyName: "Nom de l'entreprise",
      email: "Adresse mail",
      password: "Mot de passe",
      confirmPassword: "Confirmation du mot de passe",
      signup: "S'inscrire",
      google: "Continuer avec Google",
      back: "Retour",
      passwordsDontMatch: "Les mots de passe ne correspondent pas.",
      companyNameRequired: "Veuillez indiquer le nom de votre entreprise.",
      phone: "Numéro de téléphone",
      wilaya: "Wilaya",
      city: "Ville",
      jobTitle: "Poste actuel ou recherché",
      profileRequired: "Merci de compléter tous les champs pour que les recruteurs puissent situer votre candidature.",
      invalidEmail: "Veuillez entrer une adresse email valide.",
      error: "Une erreur est survenue lors de l'inscription."
    },
    ar: {
      title: "انضم إلى Dar L'emploi",
      subtitle: "اختر ملفك الشخصي للبدء",
      candidate: "ابحث عن وظيفة",
      candidateDesc: "ابحث عن أفضل الفرص وقم بإدارة طلباتك.",
      employer: "ابحث عن مواهب",
      employerDesc: "انشر العروض وابحث عن أفضل المواهب في الجزائر.",
      fullName: "الاسم الكامل",
      companyName: "اسم الشركة",
      email: "البريد الإلكتروني",
      password: "كلمة المرور",
      confirmPassword: "تأكيد كلمة المرور",
      signup: "إنشاء حساب",
      google: "المتابعة باستخدام جوجل",
      back: "رجوع",
      passwordsDontMatch: "كلمات المرور غير متطابقة.",
      companyNameRequired: "يرجى إدخال اسم شركتك.",
      phone: "رقم الهاتف",
      wilaya: "الولاية",
      city: "المدينة",
      jobTitle: "المنصب الحالي أو المطلوب",
      profileRequired: "يرجى إكمال جميع الحقول حتى يتمكن أصحاب العمل من تقييم ترشيحك.",
      invalidEmail: "يرجى إدخال عنوان بريد إلكتروني صحيح.",
      error: "حدث خطأ أثناء التسجيل."
    }
  }[language];

  /**
   * Starts the Google OAuth redirect flow.
   *
   * This is a full-page navigation to our own backend, not an API call: the
   * backend redirects on to Google, and Google returns to our callback. The
   * chosen role travels as a query parameter so the account is created with
   * the same role the visitor picked here; the backend re-signs it into the
   * OAuth state so it cannot be tampered with in transit.
   */
  const handleGoogleLogin = () => {
    setError(null);
    setGoogleLoading(true);

    // Uses the configured API base rather than a hard-coded host, so the same
    // code works in dev, preview and production.
    const apiBase = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
    const roleParam = role === 'employer' ? 'employer' : 'candidate';

    window.location.href = `${apiBase}/auth/google?role=${roleParam}`;
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Email validation regex
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formData.email)) {
      setError(t.invalidEmail);
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setError(t.passwordsDontMatch);
      return;
    }

    // `required` on the input accepts a single space, which would name the
    // company " " and show candidates a blank employer on every offer.
    if (role === 'employer' && !formData.companyName.trim()) {
      setError(t.companyNameRequired);
      return;
    }

    /* Checked here as well as on the server, so the candidate is told before
       the round trip. `required` on the input is not enough: it accepts a
       single space, which would store a profile that looks filled in. */
    if (
      role === 'user' &&
      [formData.name, formData.phone, formData.wilaya, formData.city, formData.jobTitle].some(
        (value) => !value.trim()
      )
    ) {
      setError(t.profileRequired);
      return;
    }

    setLoading(true);

    try {
      const [firstName, ...rest] = formData.name.trim().split(' ');
      const lastName = rest.join(' ');

      const { data } = await api.post('/auth/register', {
        email: formData.email,
        password: formData.password,
        role: role === 'employer' ? 'RECRUITER' : 'CANDIDATE',
        firstName: role === 'user' ? (firstName || formData.name) : undefined,
        lastName: role === 'user' ? (lastName || undefined) : undefined,
        companyName: role === 'employer' ? formData.companyName.trim() : undefined,
        phone: role === 'user' ? formData.phone.trim() : undefined,
        wilaya: role === 'user' ? formData.wilaya : undefined,
        city: role === 'user' ? formData.city.trim() : undefined,
        currentJobTitle: role === 'user' ? formData.jobTitle.trim() : undefined,
      });

      localStorage.setItem('token', data.token);

      // A KPI, not a person: the role, never the address. This handler only
      // registers — it posts to /auth/register — so the event is sign_up.
      trackEvent(EVENTS.signUp, {
        method: 'password',
        role: role === 'employer' ? 'recruiter' : 'candidate',
      });
      onAuthSuccess?.({ token: data.token, user: data.data.user });
      onClose();
    } catch (err: any) {
      const message = err?.response?.data?.message;
      if (err?.response?.status === 429 || message?.toLowerCase().includes('rate limit')) {
        const rateLimitMsg = {
          en: "Too many attempts. Please try again in about 15 minutes.",
          fr: "Trop de tentatives. Réessayez dans une quinzaine de minutes.",
          ar: "محاولات كثيرة جداً. يرجى المحاولة بعد حوالي 15 دقيقة."
        }[language];
        setError(rateLimitMsg);
      } else {
        setError(message || t.error);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-start sm:items-center justify-center p-4 md:p-6 overflow-y-auto overscroll-contain">
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/60 backdrop-blur-md"
          />
          
          {/* max-h plus an inner scroller, because the phone-height case was
              broken: the panel is ~640px tall and the overlay is fixed, so on
              any screen shorter than that the submit button sat off-screen with
              nothing to scroll — you could fill the whole form and never reach
              "S'inscrire". dvh rather than vh so the collapsing URL bar on iOS
              does not hide the bottom of it. */}
          <motion.div 
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="bg-white w-full max-w-2xl my-auto rounded-[2.5rem] shadow-2xl relative z-10 overflow-hidden flex flex-col md:flex-row max-h-[calc(100vh-2rem)] supports-[height:100dvh]:max-h-[calc(100dvh-2rem)]"
          >
            {/* Sits above the form column, which now scrolls underneath it, so
                it carries its own background rather than reading as part of
                whichever field happens to be behind it. */}
            <button 
              onClick={onClose}
              aria-label={language === 'ar' ? 'إغلاق' : 'Fermer'}
              className="absolute top-5 right-5 z-30 p-1.5 rounded-full bg-white/90 backdrop-blur-sm shadow-sm text-gray-400 hover:text-gray-600 transition-all hover:rotate-90 duration-500"
            >
              <X size={24} />
            </button>

            {/* Picker step only. In the form step this sat directly on top
                of the "Retour" button, and it calls onClose — so aiming for
                Back on a phone threw away everything already typed. */}
            {step === 'selection' && (
              <div className="absolute top-6 left-8 z-20">
                <Logo size="sm" onClick={onClose} />
              </div>
            )}

            {step === 'selection' ? (
              <div className={`flex flex-col md:flex-row w-full md:h-[400px] ${isRTL ? 'md:flex-row-reverse' : ''}`}>
                {/* Employer Side */}
                <div 
                  onClick={() => { setRole('employer'); setStep('form'); }}
                  className="flex-1 relative group cursor-pointer overflow-hidden border-b md:border-b-0 md:border-r border-white/10 min-h-[220px]"
                >
                  <img 
                    src="https://images.unsplash.com/photo-1551836022-d5d88e9218df?auto=format&fit=crop&q=80&w=800" 
                    alt="Recruiter" 
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-[#173E7D]/80 group-hover:bg-[#173E7D]/70 transition-colors duration-500" />
                  <div className="relative z-10 h-full py-8 px-6 md:p-10 flex flex-col items-center justify-center text-center">
                    <div className="w-14 h-14 bg-white/10 backdrop-blur-xl text-white rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform border border-white/20">
                      <Building2 size={28} strokeWidth={1.5} />
                    </div>
                    <h3 className="text-xl font-display font-black text-white mb-2 tracking-tight uppercase">{t.employer}</h3>
                    <p className="text-white/60 text-xs font-medium leading-relaxed max-w-[220px]">{t.employerDesc}</p>
                    <div className="mt-6 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white group-hover:bg-[#F68D58] group-hover:scale-110 transition-all border border-white/20">
                      {isRTL ? <ArrowLeft size={20} /> : <ArrowRight size={20} />}
                    </div>
                  </div>
                </div>

                {/* Candidate Side */}
                <div 
                  onClick={() => { setRole('user'); setStep('form'); }}
                  className="flex-1 relative group cursor-pointer overflow-hidden min-h-[220px]"
                >
                  <img 
                    src="https://images.unsplash.com/photo-1507679799987-c73779587ccf?auto=format&fit=crop&q=80&w=800" 
                    alt="Job Search" 
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-[#173E7D]/80 group-hover:bg-[#173E7D]/70 transition-colors duration-500" />
                  <div className="relative z-10 h-full py-8 px-6 md:p-10 flex flex-col items-center justify-center text-center">
                    <div className="w-14 h-14 bg-white/10 backdrop-blur-xl text-white rounded-2xl flex items-center justify-center mb-4 group-hover:scale-110 transition-transform border border-white/20">
                      <User size={28} strokeWidth={1.5} />
                    </div>
                    <h3 className="text-xl font-display font-black text-white mb-2 tracking-tight uppercase">{t.candidate}</h3>
                    <p className="text-white/60 text-xs font-medium leading-relaxed max-w-[220px]">{t.candidateDesc}</p>
                    <div className="mt-6 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white group-hover:bg-[#F68D58] group-hover:scale-110 transition-all border border-white/20">
                      {isRTL ? <ArrowLeft size={20} /> : <ArrowRight size={20} />}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="w-full flex flex-col md:flex-row min-h-0">
                {/* Form Side */}
                <div className="flex-1 min-h-0 p-6 md:p-8 overflow-y-auto">
                  <button 
                    onClick={() => setStep('selection')}
                    className={`flex items-center gap-2 text-gray-400 hover:text-[#173E7D] font-bold mb-6 transition-all ${isRTL ? 'flex-row-reverse' : ''}`}
                  >
                    {isRTL ? <ArrowRight size={16} /> : <ArrowLeft size={16} />}
                    {t.back}
                  </button>

                  <div className={`mb-6 ${isRTL ? 'text-right' : ''}`}>
                    <h3 className="text-2xl font-display font-black text-[#173E7D] mb-1 tracking-tight uppercase">
                      {role === 'user' ? t.candidate : t.employer}
                    </h3>
                    <p className="text-gray-400 text-sm font-medium">
                      {role === 'user' ? t.candidateDesc : t.employerDesc}
                    </p>
                  </div>

                  <form onSubmit={handleSignup} className="space-y-4">
                    {error && (
                      <div className="p-3 bg-red-50 text-red-500 rounded-xl text-xs font-bold border border-red-100">
                        {error}
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                        {role === 'user' ? t.fullName : t.companyName}
                      </label>
                      <div className="relative">
                        <div className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400`}>
                          {role === 'user' ? <User size={18} /> : <Building2 size={18} />}
                        </div>
                        <input 
                          type="text"
                          required
                          autoComplete={role === 'user' ? 'name' : 'organization'}
                          autoCapitalize="words"
                          value={role === 'user' ? formData.name : formData.companyName}
                          onChange={(e) => setFormData({ ...formData, [role === 'user' ? 'name' : 'companyName']: e.target.value })}
                          className={`w-full ${isRTL ? 'pr-12 pl-5' : 'pl-12 pr-5'} py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm ${isRTL ? 'text-right' : ''}`}
                          placeholder={role === 'user' ? "Ahmed Benali" : "TechDz Solutions"}
                        />
                      </div>
                    </div>

                    {/* A candidate's profile, asked for once at registration
                        rather than left empty for a recruiter to receive.
                        The bio, the identity photo and the oral presentation
                        are deliberately not here — they stay optional. */}
                    {role === 'user' && (
                      <>
                        <div className="space-y-1.5">
                          <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                            {t.phone}
                          </label>
                          <div className="relative">
                            <div className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400`}>
                              <Phone size={18} />
                            </div>
                            <input
                              type="tel"
                              required
                              dir="ltr"
                              autoComplete="tel"
                              value={formData.phone}
                              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                              className={`w-full ${isRTL ? 'pr-12 pl-5' : 'pl-12 pr-5'} py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm`}
                              placeholder="0555 00 00 00"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                              {t.wilaya}
                            </label>
                            {/* The canonical list, so recruiters filtering by
                                wilaya actually match what was typed. */}
                            <select
                              required
                              value={formData.wilaya}
                              onChange={(e) => setFormData({ ...formData, wilaya: e.target.value })}
                              className={`w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm ${isRTL ? 'text-right' : ''}`}
                            >
                              <option value="">—</option>
                              {WILAYAS.map((w) => (
                                <option key={w} value={w}>
                                  {w}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                              {t.city}
                            </label>
                            <input
                              type="text"
                              required
                              autoComplete="address-level2"
                              value={formData.city}
                              onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                              className={`w-full px-4 py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm ${isRTL ? 'text-right' : ''}`}
                              placeholder="Bab Ezzouar"
                            />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                            {t.jobTitle}
                          </label>
                          <div className="relative">
                            <div className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400`}>
                              <Briefcase size={18} />
                            </div>
                            <input
                              type="text"
                              required
                              value={formData.jobTitle}
                              onChange={(e) => setFormData({ ...formData, jobTitle: e.target.value })}
                              className={`w-full ${isRTL ? 'pr-12 pl-5' : 'pl-12 pr-5'} py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm ${isRTL ? 'text-right' : ''}`}
                              placeholder="Développeur web"
                            />
                          </div>
                        </div>
                      </>
                    )}

                    <div className="space-y-1.5">
                      <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                        {t.email}
                      </label>
                      <div className="relative">
                        <div className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400`}>
                          <Mail size={18} />
                        </div>
                        <input 
                          type="email"
                          required
                          autoComplete="email"
                          inputMode="email"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          className={`w-full ${isRTL ? 'pr-12 pl-5' : 'pl-12 pr-5'} py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm ${isRTL ? 'text-right' : ''}`}
                          placeholder="votre@email.com"
                        />
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-1.5">
                        <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                          {t.password}
                        </label>
                        <div className="relative">
                          <div className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400`}>
                            <Lock size={18} />
                          </div>
                          <input 
                            type={showPassword ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={formData.password}
                            onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                            className={`w-full ${isRTL ? 'pr-12 pl-10' : 'pl-12 pr-10'} py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm ${isRTL ? 'text-right' : ''}`}
                          />
                          <button 
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className={`absolute inset-y-0 ${isRTL ? 'left-3' : 'right-3'} flex items-center text-gray-400 hover:text-gray-600`}
                          >
                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className={`block text-[10px] font-black text-gray-400 uppercase tracking-widest ${isRTL ? 'text-right' : ''}`}>
                          {t.confirmPassword}
                        </label>
                        <div className="relative">
                          <div className={`absolute inset-y-0 ${isRTL ? 'right-4' : 'left-4'} flex items-center text-gray-400`}>
                            <Lock size={18} />
                          </div>
                          <input 
                            type={showPassword ? "text" : "password"}
                            required
                            autoComplete="new-password"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            value={formData.confirmPassword}
                            onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                            className={`w-full ${isRTL ? 'pr-12 pl-5' : 'pl-12 pr-5'} py-2.5 bg-gray-50 border border-gray-100 rounded-xl outline-none focus:border-[#173E7D] focus:bg-white transition-all font-medium text-base md:text-sm ${isRTL ? 'text-right' : ''}`}
                          />
                        </div>
                      </div>
                    </div>

                    <button 
                      type="submit"
                      disabled={loading}
                      className="w-full py-3 bg-[#173E7D] text-white rounded-xl font-black text-base hover:bg-[#0A1118] transition-all shadow-xl shadow-blue-900/10 disabled:opacity-70 disabled:cursor-not-allowed mt-2"
                    >
                      {loading ? (
                        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto" />
                      ) : t.signup}
                    </button>

                    <div className="relative py-2">
                      <div className="absolute inset-0 flex items-center">
                        <div className="w-full border-t border-gray-100"></div>
                      </div>
                      <div className="relative flex justify-center text-[10px] uppercase tracking-widest font-black text-gray-300">
                        <span className="bg-white px-3">Ou</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleGoogleLogin}
                      disabled={googleLoading || loading}
                      className="w-full flex items-center justify-center gap-3 bg-white border border-gray-100 text-[#173E7D] py-2.5 rounded-xl font-bold text-sm hover:bg-gray-50 transition-all shadow-sm group disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      {googleLoading ? (
                        <>
                          <span className="w-4 h-4 border-2 border-[#173E7D]/25 border-t-[#173E7D] rounded-full animate-spin" />
                          {language === 'ar' ? 'جارٍ التوجيه إلى Google…' : 'Redirection vers Google…'}
                        </>
                      ) : (
                        <>
                          {/* Inline SVG rather than fetching google.com/favicon.ico:
                              no third-party request on the login screen, and it
                              stays sharp at any size. */}
                          <svg className="w-5 h-5 group-hover:scale-110 transition-transform" viewBox="0 0 24 24" aria-hidden="true">
                            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
                            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
                            <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84Z" />
                            <path fill="#EA4335" d="M12 4.75c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.46 14.97.5 12 .5A11 11 0 0 0 2.18 7.05l3.66 2.84c.87-2.6 3.3-4.14 6.16-4.14Z" />
                          </svg>
                          {t.google}
                        </>
                      )}
                    </button>
                  </form>
                </div>

                {/* Visual Side */}
                <div className={`hidden lg:flex flex-1 bg-[#173E7D] relative overflow-hidden items-center justify-center p-8 ${isRTL ? 'order-first' : ''}`}>
                  <div className="absolute top-0 left-0 w-full h-full opacity-10">
                    <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-white rounded-full blur-[100px]"></div>
                    <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-[#F68D58] rounded-full blur-[100px]"></div>
                  </div>
                  
                  <div className="relative z-10 text-center">
                    <div className="w-20 h-20 bg-white/10 backdrop-blur-xl rounded-[2rem] flex items-center justify-center mx-auto mb-6 border border-white/20">
                      {role === 'user' ? (
                        <User size={40} className="text-white" strokeWidth={1} />
                      ) : (
                        <Building2 size={40} className="text-white" strokeWidth={1} />
                      )}
                    </div>
                    <h4 className="text-2xl font-display font-black text-white mb-4 leading-tight tracking-tight uppercase">
                      {role === 'user' ? (
                        language === 'fr' ? "Propulsez votre carrière" : "ادفع مسيرتك المهنية"
                      ) : (
                        language === 'fr' ? "Trouvez vos futurs talents" : "جد مواهبك المستقبلية"
                      )}
                    </h4>
                    <p className="text-white/60 text-base font-medium leading-relaxed max-w-sm mx-auto">
                      {role === 'user' ? (
                        language === 'fr' ? "Accédez à des milliers d'offres exclusives en Algérie." : "الوصول إلى آلاف العروض الحصرية في الجزائر."
                      ) : (
                        language === 'fr' ? "Utilisez notre IA pour filtrer les meilleurs candidats." : "استخدم ذكاءنا الاصطناعي لتصفية أفضل المترشحين."
                      )}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}