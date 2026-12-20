import { Resend } from 'resend';
import { formatInterviewMoment } from "./interviewSlot";
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

/**
 * Mail transport, preferred first:
 *
 * 1. SMTP_HOST — the domain's own mail server. Preferred because mail then
 *    genuinely originates from the domain it claims: SPF and DKIM align
 *    without extra DNS, replies land in the real inscription@darlemploi.dz
 *    mailbox, and no third party sees the contents.
 *
 *    The host is quantum.octenium.net, NOT mail.darlemploi.dz. That name has
 *    no A record — the domain's MX still points at it, so inbound mail is
 *    misrouted too — and the server's TLS certificate is issued for
 *    quantum.octenium.net, so connecting under any other name fails
 *    certificate verification rather than sending.
 *
 * 2. RESEND_API_KEY — HTTPS fallback, used when SMTP is unset or the send
 *    fails. Worth keeping: a serverless platform can block outbound SMTP, and
 *    a fallback that needs no ports is the difference between degraded mail
 *    and none. It can only send from a domain verified in Resend, so it is a
 *    safety net rather than an equal path.
 *
 * 3. Gmail — legacy, only when neither of the above is configured.
 */
const resendApiKey = process.env.RESEND_API_KEY?.trim();
const resend = resendApiKey ? new Resend(resendApiKey) : null;

const smtpHost = process.env.SMTP_HOST?.trim();

// Port 465 is implicit TLS; 587 upgrades via STARTTLS. Deriving `secure` from
// the port avoids the classic mismatch where 465 is configured with
// secure:false and the connection hangs until it times out.
const smtpPort = Number(process.env.SMTP_PORT) || 465;
const smtpSecure = process.env.SMTP_SECURE
  ? process.env.SMTP_SECURE === 'true'
  : smtpPort === 465;

const transporter = smtpHost
  ? nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    })
  : nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });

/** Which transport is live — useful in a startup log or a health endpoint. */
export const emailTransportName = smtpHost
  ? `smtp:${smtpHost}:${smtpPort}`
  : resend
    ? 'resend'
    : 'gmail';

/**
 * Checks that mail is configured, without sending anything.
 *
 * For SMTP this opens a connection and authenticates. Resend has no such
 * handshake — an API key is only proven good by a request that uses it, and
 * the endpoints that would test one (domains, api-keys) are refused to a
 * sending-only key — so a key being present is all that can be asserted here.
 */
export const verifyEmailTransport = async (): Promise<
  { ok: true } | { ok: false; error: string }
> => {
  if (!smtpHost) return resend ? { ok: true } : { ok: false, error: 'No mail transport configured.' };
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? String(err) };
  }
};

const APP_URL = process.env.APP_URL || 'https://www.darlemploi.dz';

/**
 * The address recruitment mail is sent from.
 *
 * Separate from EMAIL_USER (the mailbox we authenticate as) because the two
 * are not always the same address: Gmail will only accept a `from` that is a
 * verified alias on the authenticated account, so setting EMAIL_FROM without
 * verifying the alias makes Gmail silently rewrite it back to EMAIL_USER.
 * Falls back to the authenticated mailbox so mail still sends if EMAIL_FROM
 * has not been configured yet.
 */
const FROM_ADDRESS = process.env.EMAIL_FROM || process.env.EMAIL_USER;
const FROM_NAME = "Dar L'Emploi";

/**
 * Sender addresses, one per kind of message.
 *
 * Account-lifecycle mail comes from register@, transactional confirmations
 * from info@, so a recipient can tell at a glance which is which and filter
 * accordingly.
 *
 * Both fall back to EMAIL_FROM when unset. That matters: the SMTP server
 * verifies the sender against real mailboxes and answers
 * "550 No Such User Here" for one that does not exist, which would fail the
 * send outright. Falling back keeps mail flowing until the mailbox is created
 * in the hosting panel.
 */
const FROM_REGISTER = process.env.EMAIL_FROM_REGISTER?.trim() || FROM_ADDRESS;
const FROM_INFO = process.env.EMAIL_FROM_INFO?.trim() || FROM_ADDRESS;

/** dd/mm/yyyy, the convention used across the platform. */
const formatDate = (date: Date = new Date()) =>
  date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** A labelled detail row, as used in the confirmation emails. */
const detailRow = (icon: string, label: string, value: string) => `
  <tr>
    <td style="padding:6px 0;color:${BRAND.ink};font-size:15px;line-height:1.6;">
      <span style="display:inline-block;width:22px;">${icon}</span>
      <strong style="color:${BRAND.navy};">${label}</strong>&nbsp;${value}
    </td>
  </tr>`;

const detailBlock = (rows: string) => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0;background:#F7F9FC;border:1px solid ${BRAND.rule};border-radius:10px;">
    <tr><td style="padding:18px 20px;"><table role="presentation" cellpadding="0" cellspacing="0">${rows}</table></td></tr>
  </table>`;

/** A short bulleted list of selling points, one per line with its icon. */
const iconList = (items: Array<[string, string]>) => `
  <table role="presentation" cellpadding="0" cellspacing="0" style="margin:18px 0;">
    ${items
      .map(
        ([icon, text]) => `<tr><td style="padding:5px 0;color:${BRAND.ink};font-size:15px;line-height:1.6;">
          <span style="display:inline-block;width:24px;">${icon}</span>${text}</td></tr>`
      )
      .join('')}
  </table>`;

const BRAND = {
  navy: '#173E7D',
  orange: '#F68D58',
  ink: '#2B3442',
  muted: '#6B7686',
  rule: '#E4E8EE',
  ground: '#F5F7FA',
};

/**
 * Wraps content in the Dar L'emploi email shell.
 *
 * Built with tables and inline styles on purpose — Outlook and several
 * webmail clients strip <style> blocks and do not implement flexbox, so the
 * layout has to survive without either.
 */
const layout = (heading: string, body: string) => `
<div style="margin:0;padding:0;background:${BRAND.ground};">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.ground};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid ${BRAND.rule};border-radius:12px;overflow:hidden;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">

          <tr>
            <td style="background:${BRAND.navy};padding:28px 32px;">
              <p style="margin:0;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.2px;">Dar L'emploi</p>
              <p style="margin:4px 0 0;color:#AFC3E4;font-size:11px;letter-spacing:2px;text-transform:uppercase;">Plateforme de recrutement</p>
            </td>
          </tr>

          <tr>
            <td style="padding:32px;">
              <h1 style="margin:0 0 16px;color:${BRAND.navy};font-size:22px;font-weight:700;line-height:1.3;">${heading}</h1>
              ${body}
            </td>
          </tr>

          <tr>
            <td style="padding:20px 32px;background:#FAFBFC;border-top:1px solid ${BRAND.rule};">
              <p style="margin:0;color:${BRAND.muted};font-size:12px;line-height:1.6;">
                Dar L'emploi &middot; Saint Jean, Constantine, Alg&eacute;rie<br>
                <a href="tel:+213542982346" style="color:${BRAND.muted};text-decoration:none;">+213 (0)542 98 23 46</a>
              </p>
              <p style="margin:10px 0 0;color:#9BA5B4;font-size:11px;">
                &copy; ${new Date().getFullYear()} Dar L'emploi. Tous droits r&eacute;serv&eacute;s.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</div>`;

const button = (href: string, label: string) => `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;">
  <tr>
    <td style="background:${BRAND.navy};border-radius:8px;">
      <a href="${href}" style="display:inline-block;padding:14px 28px;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;letter-spacing:0.3px;">${label}</a>
    </td>
  </tr>
</table>`;

/**
 * A second call to action, when a message has two.
 *
 * Outlined rather than solid so the two do not compete: the first button is
 * the thing we want done, this is the alternative for someone it does not fit.
 * Table-based and inline-styled like the rest, because Outlook ignores most of
 * anything else.
 */
const secondaryButton = (href: string, label: string) => `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px 0;">
  <tr>
    <td style="border:1.5px solid ${BRAND.navy};border-radius:8px;">
      <a href="${href}" style="display:inline-block;padding:12px 26px;color:${BRAND.navy};font-size:14px;font-weight:700;text-decoration:none;letter-spacing:0.3px;">${label}</a>
    </td>
  </tr>
</table>`;


/**
 * Escapes text before it goes into an email body.
 *
 * These messages come from public forms, so anything interpolated raw would
 * let a sender put working links or spoofed markup into a message that arrives
 * under Dar L'Emploi branding.
 */
const escapeForEmail = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const paragraph = (text: string) =>
  `<p style="margin:0 0 14px;color:${BRAND.ink};font-size:15px;line-height:1.65;">${text}</p>`;

/**
 * The From header, with a display name that may have come from a recruiter.
 *
 * Header injection is the whole risk: a company name is typed into a form and
 * ends up inside a quoted string in a mail header. A double quote closes that
 * string early and a CR or LF starts a header of the sender's choosing — a
 * Bcc, a different Reply-To — so neither survives to the header. A name that
 * is nothing but those characters leaves an empty string, which falls back to
 * the platform's own name rather than sending a message from `"" <...>`.
 *
 * Exported for the tests: this is the kind of guard that is quietly removed
 * by a later refactor unless something fails when it is.
 */
export const senderHeader = (
  displayName: string | undefined | null,
  address: string | undefined
): string => {
  const safe = displayName?.replace(/["\\\r\n]+/g, " ").trim() || FROM_NAME;
  return `"${safe}" <${address}>`;
};

export interface SendEmailOptions {
  /**
   * Sender address for this message, overriding the default. Must be a real
   * mailbox on the domain: the SMTP server verifies it and rejects the send
   * with "550 No Such User Here" otherwise.
   */
  from?: string;
  /**
   * Display name for this message, overriding "Dar L'Emploi".
   *
   * For mail a company sends through the platform — a candidate being
   * accepted or refused — so the candidate reads the employer's name in
   * their inbox rather than the job board's. The address stays the
   * platform's, because it is the only domain this server can pass SPF and
   * DKIM for; see replyTo.
   *
   * Quotes and newlines are stripped before it reaches the header: this is a
   * company name a recruiter typed, and a newline in a header is an
   * injection point, not a formatting choice.
   */
  fromName?: string;
  /**
   * Where a reply should go, when that is not the sender.
   *
   * Mail is always *sent* from the platform's own verified address so it
   * passes SPF/DKIM; putting a visitor's address in `from` would fail
   * alignment and land in spam. replyTo keeps Reply working anyway.
   */
  replyTo?: string;
  /** Plain-text alternative, for clients that do not render HTML. */
  text?: string;
  /**
   * Blind copies, for one message addressed to many.
   *
   * Blind rather than `to`: the recipients are candidates and recruiters who
   * have no relationship with each other, and putting them in a visible header
   * would hand every one of them the others' addresses.
   */
  bcc?: string[];
}

/**
 * Sends one email. Resolves true when the provider accepted it.
 *
 * Callers that must not fail because mail failed (registration, job matches)
 * can ignore the result; the contact form checks it, because telling someone
 * their message was sent when it was not is worse than telling them to try
 * again.
 */
export const sendEmail = async (
  to: string,
  subject: string,
  html: string,
  options: SendEmailOptions = {}
): Promise<boolean> => {
  const requested = options.from ?? FROM_ADDRESS;

  const displayName = options.fromName;
  const from = senderHeader(displayName, requested);

  // --- 1. The domain's own mail server -------------------------------------
  if (smtpHost) {
    /* The server verifies the sender against real mailboxes and answers
     * "550 Verification failed" for one that does not exist, refusing the
     * whole message. Only some mail overrides the sender — the welcome emails
     * use EMAIL_FROM_REGISTER — so a wrong value there breaks exactly those
     * and leaves everything sent from EMAIL_FROM working, which reads as
     * "registration email is broken" rather than "a sender address is wrong".
     *
     * Rather than fail, fall back to the address we authenticate as, which is
     * a mailbox by definition. The warning names the offender, so the config
     * still gets fixed instead of quietly limping. */
    const attempt = async (sender: string) =>
      transporter.sendMail({
        from: sender,
        to,
        subject,
        html,
        ...(options.text ? { text: options.text } : {}),
        ...(options.replyTo ? { replyTo: options.replyTo } : {}),
        ...(options.bcc?.length ? { bcc: options.bcc } : {}),
      });

    try {
      const info = await attempt(from);
      console.log(`Mail to ${to} sent via ${smtpHost}: ${info.messageId}`);
      return true;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const senderRejected =
        /Verification failed for|No Such User Here|Sender address rejected|\b550\b/i.test(detail);

      if (senderRejected && requested !== FROM_ADDRESS && FROM_ADDRESS) {
        console.warn(
          `Sender ${requested} was rejected by ${smtpHost} — it is not a mailbox on this domain. ` +
            `Retrying as ${FROM_ADDRESS}. Fix EMAIL_FROM_REGISTER / EMAIL_FROM_INFO.`
        );
        try {
          const info = await attempt(senderHeader(displayName, FROM_ADDRESS));
          console.log(`Mail to ${to} sent via ${smtpHost} as ${FROM_ADDRESS}: ${info.messageId}`);
          return true;
        } catch (retryError) {
          console.error(`Retry as ${FROM_ADDRESS} also failed:`, retryError);
        }
      } else {
        // Loud, then fall through. Mail silently never arriving is how the
        // broken configuration went unnoticed for weeks.
        console.error(`SMTP send to ${to} failed via ${smtpHost}:`, error);
      }

      if (!resend) return false;
      console.warn('Falling back to Resend.');
    }
  }

  // --- 2. HTTPS fallback ----------------------------------------------------
  if (resend) {
    // Resend reports failures in the response body rather than by throwing,
    // so an unchecked call looks exactly like a successful one.
    const { data, error } = await resend.emails.send({
      from,
      to,
      subject,
      html,
      ...(options.text ? { text: options.text } : {}),
      ...(options.replyTo ? { replyTo: options.replyTo } : {}),
      ...(options.bcc?.length ? { bcc: options.bcc } : {}),
    });

    if (error) {
      console.error(
        `Email to ${to} was NOT sent (Resend ${error.name}): ${error.message}`
      );
      return false;
    }

    console.log('Message sent via Resend: %s', data?.id);
    return true;
  }

  // --- 3. Nothing configured ------------------------------------------------
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    // Deliberately non-fatal: registration must still succeed on an
    // environment where mail is not configured yet.
    console.log('--- Email simulation (no SMTP_HOST, no RESEND_API_KEY) ---');
    // `from`, not FROM_ADDRESS: messages that override the sender — the
    // welcome mail from register@, confirmations from info@ — were all logged
    // here as coming from the default address, which is the one thing this
    // log exists to show.
    console.log(`From: ${from}`);
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log('----------------------------------------------------------');
    return false;
  }

  try {
    const info = await transporter.sendMail({
      from,
      to,
      subject,
      html,
      ...(options.text ? { text: options.text } : {}),
      ...(options.replyTo ? { replyTo: options.replyTo } : {}),
      ...(options.bcc?.length ? { bcc: options.bcc } : {}),
    });
    console.log('Message sent: %s', info.messageId);
    return true;
  } catch (error) {
    console.error(`Email to ${to} was NOT sent:`, error);
    return false;
  }
};

/* -------------------------------------------------------------------------- */
/*                          Account lifecycle — register@                     */
/* -------------------------------------------------------------------------- */

/**
 * The confirmation block the welcome emails carry.
 *
 * It sits near the top rather than at the bottom: it is the one thing in a
 * welcome email that stops working if left for later, because the link
 * expires. Returns nothing when no link was issued, which is the case for an
 * account created through Google — Google confirmed the address already.
 */
const confirmBlock = (verifyUrl?: string | null) =>
  verifyUrl
    ? `
    ${paragraph(
      `Avant tout, confirmez votre adresse e-mail. Ce lien est valable 48&nbsp;heures.`
    )}
    ${button(verifyUrl, 'Confirmer mon adresse e-mail')}`
    : '';

/** The same block as plain text, for the text/plain part. */
const confirmLines = (verifyUrl?: string | null) =>
  verifyUrl
    ? [
        'Avant tout, confirmez votre adresse e-mail (lien valable 48 heures) :',
        verifyUrl,
        '',
      ]
    : [];

/**
 * Candidate: account created.
 *
 * `verifyUrl` confirms the address, which moves the account from PENDING to
 * ACTIVE. It is optional because a Google signup needs no link.
 */
export const sendCandidateWelcomeEmail = async (
  email: string,
  firstName?: string | null,
  verifyUrl?: string | null
) => {
  const greeting = firstName?.trim() || 'et bienvenue';

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(`<strong>Bienvenue sur Dar L'Emploi&nbsp;!</strong>`)}
    ${confirmBlock(verifyUrl)}
    ${paragraph(
      `Votre compte a &eacute;t&eacute; cr&eacute;&eacute; avec succ&egrave;s. Vous pouvez maintenant d&eacute;couvrir des opportunit&eacute;s professionnelles adapt&eacute;es &agrave; votre profil et postuler en quelques clics.`
    )}

    ${iconList([
      ['&#128188;', 'Explorez les offres'],
      ['&#127919;', 'Trouvez celles qui correspondent &agrave; votre profil'],
      ['&#9889;', 'Postulez simplement et rapidement'],
    ])}

    ${paragraph(
      `Une premi&egrave;re &eacute;tape&nbsp;: compl&eacute;tez votre profil et ajoutez votre CV. Les recruteurs ne voient que les candidats qui en ont un.`
    )}

    ${button(`${APP_URL}/dashboard?tab=profile`, 'Compl&eacute;tez votre profil et t&eacute;l&eacute;versez votre CV')}

    ${paragraph(`Vous n'avez pas encore de CV&nbsp;? Cr&eacute;ez-en un gratuitement en quelques minutes.`)}

    ${secondaryButton(`${APP_URL}/dashboard?tab=cv-maker`, 'Cr&eacute;er mon CV avec CV Maker')}

    ${paragraph(`&Agrave; bient&ocirc;t sur Dar L'Emploi,`)}`;

  const text = [
    `Bonjour ${greeting},`,
    '',
    "Bienvenue sur Dar L'Emploi !",
    '',
    ...confirmLines(verifyUrl),
    'Votre compte a été créé avec succès. Vous pouvez maintenant découvrir des opportunités professionnelles adaptées à votre profil et postuler en quelques clics.',
    '',
    '- Explorez les offres',
    '- Trouvez celles qui correspondent à votre profil',
    '- Postulez simplement et rapidement',
    '',
    'Une première étape : complétez votre profil et ajoutez votre CV. Les recruteurs ne voient que les candidats qui en ont un.',
    `${APP_URL}/dashboard?tab=profile`,
    '',
    "Vous n'avez pas encore de CV ? Créez-en un gratuitement en quelques minutes :",
    `${APP_URL}/dashboard?tab=cv-maker`,
    '',
    "À bientôt sur Dar L'Emploi,",
  ].join('\n');

  return sendEmail(
    email,
    "Bienvenue sur Dar L'Emploi — Votre recherche commence maintenant 🚀",
    layout("Bienvenue sur Dar L'Emploi", body),
    { from: FROM_REGISTER, text }
  );
};

/** Recruiter: company account created. See `verifyUrl` above. */
export const sendRecruiterWelcomeEmail = async (
  email: string,
  companyName?: string | null,
  verifyUrl?: string | null
) => {
  const greeting = companyName?.trim() || 'et bienvenue';

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(`<strong>Bienvenue sur Dar L'Emploi&nbsp;!</strong>`)}
    ${confirmBlock(verifyUrl)}
    ${paragraph(
      `Votre compte entreprise a &eacute;t&eacute; cr&eacute;&eacute; avec succ&egrave;s. Vous pouvez d&egrave;s maintenant publier votre premi&egrave;re offre d'emploi <strong>gratuitement</strong> et commencer &agrave; recevoir des candidatures de profils correspondant &agrave; vos besoins.`
    )}

    ${iconList([
      ['&#128640;', 'Votre premi&egrave;re offre est offerte'],
      ['&#128101;', 'Recevez des candidatures qualifi&eacute;es'],
      ['&#9889;', 'G&eacute;rez vos recrutements simplement depuis votre espace entreprise'],
    ])}

    ${paragraph(`Votre prochain collaborateur est peut-&ecirc;tre d&eacute;j&agrave; sur Dar L'Emploi.`)}

    ${button(
      `${APP_URL}/dashboard?tab=post-job`,
      'Publier votre premi&egrave;re offre gratuitement'
    )}

    ${paragraph(`Merci de votre confiance.`)}`;

  const text = [
    `Bonjour ${greeting},`,
    '',
    "Bienvenue sur Dar L'Emploi !",
    '',
    ...confirmLines(verifyUrl),
    "Votre compte entreprise a été créé avec succès. Vous pouvez dès maintenant publier votre première offre d'emploi gratuitement et commencer à recevoir des candidatures de profils correspondant à vos besoins.",
    '',
    '- Votre première offre est offerte',
    '- Recevez des candidatures qualifiées',
    '- Gérez vos recrutements simplement depuis votre espace entreprise',
    '',
    "Votre prochain collaborateur est peut-être déjà sur Dar L'Emploi.",
    '',
    'Publier votre première offre gratuitement :',
    `${APP_URL}/dashboard?tab=post-job`,
    '',
    'Merci de votre confiance.',
  ].join('\n');

  return sendEmail(
    email,
    "Bienvenue sur Dar L'Emploi — Votre première offre est gratuite 🎉",
    layout("Bienvenue sur Dar L'Emploi", body),
    { from: FROM_REGISTER, text }
  );
};

/* -------------------------------------------------------------------------
 * Follow-up campaign
 *
 * Sent to accounts that registered but never finished setting themselves up.
 * Unlike the welcome mail this goes out from info@, because it is a nudge
 * rather than a transactional receipt, and a reply belongs in the inbox a
 * human reads.
 * --------------------------------------------------------------------- */

/** A hairline between the French and Arabic halves of a bilingual message. */
const divider = () =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:30px 0;">
    <tr><td style="border-top:1px solid ${BRAND.rule};font-size:0;line-height:0;">&nbsp;</td></tr>
  </table>`;

/**
 * Right-to-left variants of the text and button helpers.
 *
 * `dir` has to sit on the elements themselves: several webmail clients drop a
 * wrapper's direction, and the buttons have to be right-aligned separately
 * because `dir` alone does not move a table that has its own alignment.
 */
const rtlParagraph = (text: string) =>
  `<p dir="rtl" style="margin:0 0 14px;color:${BRAND.ink};font-size:15px;line-height:1.8;text-align:right;direction:rtl;">${text}</p>`;

const rtlButton = (href: string, label: string) => `
<table role="presentation" dir="rtl" cellpadding="0" cellspacing="0" align="right" style="margin:20px 0;">
  <tr>
    <td style="background:${BRAND.navy};border-radius:8px;">
      <a href="${href}" style="display:inline-block;padding:14px 28px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;">${label}</a>
    </td>
  </tr>
</table>
<div style="clear:both;font-size:0;line-height:0;">&nbsp;</div>`;

const rtlSecondaryButton = (href: string, label: string) => `
<table role="presentation" dir="rtl" cellpadding="0" cellspacing="0" align="right" style="margin:0 0 20px 0;">
  <tr>
    <td style="border:1.5px solid ${BRAND.navy};border-radius:8px;">
      <a href="${href}" style="display:inline-block;padding:12px 26px;color:${BRAND.navy};font-size:15px;font-weight:700;text-decoration:none;">${label}</a>
    </td>
  </tr>
</table>
<div style="clear:both;font-size:0;line-height:0;">&nbsp;</div>`;

/** The sign-off, above the address block the layout already carries. */
const signature = () => `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0;border-top:1px solid ${BRAND.rule};">
    <tr>
      <td style="padding-top:18px;">
        <p style="margin:0;color:${BRAND.navy};font-size:15px;font-weight:700;">L'&eacute;quipe Dar L'Emploi</p>
        <p style="margin:4px 0 0;color:${BRAND.muted};font-size:13px;line-height:1.6;">
          <a href="${APP_URL}" style="color:${BRAND.navy};text-decoration:none;">www.darlemploi.dz</a>
          &nbsp;&middot;&nbsp;
          <a href="mailto:info@darlemploi.dz" style="color:${BRAND.muted};text-decoration:none;">info@darlemploi.dz</a>
        </p>
      </td>
    </tr>
  </table>`;

/**
 * Candidate nudge: finish the profile, upload a CV, or build one.
 *
 * Bilingual in one message rather than two sends, French first then Arabic.
 * Each half carries its own pair of buttons: the links are identical, but a
 * reader who skips the half they do not speak still has something to click.
 */
export const sendCandidateProfileReminderEmail = async (
  email: string,
  firstName?: string | null
) => {
  const name = firstName?.trim() ? escapeForEmail(firstName.trim()) : '';
  const helloFr = name ? `Bonjour <strong>${name}</strong>,` : 'Bonjour,';
  const helloAr = name ? `مرحبًا <strong>${name}</strong>،` : 'مرحبًا،';

  const profileUrl = `${APP_URL}/dashboard?tab=profile`;
  const cvMakerUrl = `${APP_URL}/dashboard?tab=cv-maker`;

  const body = `
    ${paragraph(helloFr)}
    ${paragraph(
      `Merci d'avoir rejoint <strong>Dar L'Emploi</strong>. Il vous reste une &eacute;tape pour que les recruteurs puissent vous trouver&nbsp;: compl&eacute;ter votre profil et y ajouter votre CV.`
    )}
    ${paragraph(
      `Les recruteurs consultent en priorit&eacute; les profils complets accompagn&eacute;s d'un CV. Vous n'en avez pas encore&nbsp;? Cr&eacute;ez-en un gratuitement en quelques minutes avec <strong>CV Maker</strong>.`
    )}

    ${button(profileUrl, 'Compl&eacute;ter mon profil et t&eacute;l&eacute;verser mon CV')}
    ${secondaryButton(cvMakerUrl, 'Cr&eacute;er mon CV avec CV Maker')}

    ${divider()}

    ${rtlParagraph(helloAr)}
    ${rtlParagraph(
      `شكرًا لانضمامك إلى <strong>Dar L'emploi</strong>. تبقّت خطوة واحدة حتى يتمكّن أصحاب العمل من العثور عليك: أكمل ملفك الشخصي وأضف سيرتك الذاتية.`
    )}
    ${rtlParagraph(
      `يطّلع أصحاب العمل أولًا على الملفات المكتملة المرفقة بسيرة ذاتية. ليست لديك سيرة ذاتية بعد؟ أنشئ واحدة مجانًا في دقائق عبر <strong>CV Maker</strong>.`
    )}

    ${rtlButton(profileUrl, 'أكمل ملفي الشخصي وأرفع سيرتي الذاتية')}
    ${rtlSecondaryButton(cvMakerUrl, 'أنشئ سيرتي الذاتية عبر CV Maker')}

    ${signature()}`;

  const text = [
    name ? `Bonjour ${name},` : 'Bonjour,',
    '',
    "Merci d'avoir rejoint Dar L'Emploi. Il vous reste une étape pour que les recruteurs puissent vous trouver : compléter votre profil et y ajouter votre CV.",
    '',
    `Compléter mon profil et téléverser mon CV : ${profileUrl}`,
    `Créer mon CV avec CV Maker : ${cvMakerUrl}`,
    '',
    '— — —',
    '',
    name ? `مرحبًا ${name}،` : 'مرحبًا،',
    '',
    "شكرًا لانضمامك إلى Dar L'emploi. تبقّت خطوة واحدة حتى يتمكّن أصحاب العمل من العثور عليك: أكمل ملفك الشخصي وأضف سيرتك الذاتية.",
    '',
    `أكمل ملفي الشخصي وأرفع سيرتي الذاتية: ${profileUrl}`,
    `أنشئ سيرتي الذاتية عبر CV Maker: ${cvMakerUrl}`,
    '',
    "L'équipe Dar L'Emploi",
    'www.darlemploi.dz · info@darlemploi.dz',
  ].join('\n');

  return sendEmail(
    email,
    "Complétez votre profil et votre CV | أكمل ملفك الشخصي وسيرتك الذاتية",
    layout("Compl&eacute;tez votre profil", body),
    { from: FROM_INFO, text, replyTo: 'info@darlemploi.dz' }
  );
};

/**
 * Recruiter nudge: finish the company profile, publish the free first offer.
 *
 * French only, by request — the recruiter side of the product is French
 * throughout, so an Arabic half would be the only Arabic they ever see.
 */
export const sendRecruiterProfileReminderEmail = async (
  email: string,
  companyName?: string | null
) => {
  const raw = companyName?.trim();
  // The company defaults to the signup email when nothing was entered, which
  // would address the recruiter by their own address.
  const usable = raw && raw.toLowerCase() !== email.toLowerCase() && !raw.includes('@') ? raw : '';
  const hello = usable ? `Bonjour <strong>${escapeForEmail(usable)}</strong>,` : 'Bonjour,';

  // ?tab=profile, not ?tab=company: the dashboard only honours a fixed list of
  // tab names for each role, and an unrecognised one silently lands the reader
  // on the dashboard home instead of the page the button promised.
  const profileUrl = `${APP_URL}/dashboard?tab=profile`;
  const postJobUrl = `${APP_URL}/dashboard?tab=post-job`;

  const body = `
    ${paragraph(hello)}
    ${paragraph(
      `Merci d'avoir cr&eacute;&eacute; votre compte entreprise sur <strong>Dar L'Emploi</strong>. Deux &eacute;tapes vous s&eacute;parent de vos premi&egrave;res candidatures.`
    )}

    ${iconList([
      ['&#127970;', 'Compl&eacute;tez le profil de votre entreprise &mdash; les candidats consultent votre page avant de postuler'],
      ['&#128640;', 'Publiez votre premi&egrave;re offre, <strong>offerte</strong>'],
    ])}

    ${paragraph(
      `Votre prochain collaborateur est peut-&ecirc;tre d&eacute;j&agrave; inscrit&nbsp;: des centaines de candidats nous ont rejoints cette semaine.`
    )}

    ${button(postJobUrl, 'Publier ma premi&egrave;re offre gratuitement')}
    ${secondaryButton(profileUrl, 'Compl&eacute;ter le profil de mon entreprise')}

    ${signature()}`;

  const text = [
    usable ? `Bonjour ${usable},` : 'Bonjour,',
    '',
    "Merci d'avoir créé votre compte entreprise sur Dar L'Emploi. Deux étapes vous séparent de vos premières candidatures.",
    '',
    '- Complétez le profil de votre entreprise — les candidats consultent votre page avant de postuler',
    '- Publiez votre première offre, offerte',
    '',
    `Publier ma première offre gratuitement : ${postJobUrl}`,
    `Compléter le profil de mon entreprise : ${profileUrl}`,
    '',
    "L'équipe Dar L'Emploi",
    'www.darlemploi.dz · info@darlemploi.dz',
  ].join('\n');

  return sendEmail(
    email,
    "Votre première offre est gratuite — complétez votre espace entreprise",
    layout("Publiez votre premi&egrave;re offre", body),
    { from: FROM_INFO, text, replyTo: 'info@darlemploi.dz' }
  );
};

/* -------------------------------------------------------------------------
 * Admin broadcast
 *
 * An admin writes the subject and body in the dashboard and picks who gets
 * it. The brand shell, the signature and the sender are not theirs to choose:
 * every message still has to look like it came from the platform.
 * --------------------------------------------------------------------- */

export interface BroadcastContent {
  subject: string;
  /** Plain text. Blank lines separate paragraphs. */
  body: string;
  /** An optional call to action under the text. */
  buttonLabel?: string | null;
  buttonUrl?: string | null;
}

/**
 * Turns the admin's plain text into paragraphs.
 *
 * Escaped first: the body is typed by a trusted admin, but an unescaped `<`
 * would still break the message silently, and the escape costs nothing.
 */
const bodyToParagraphs = (body: string): string =>
  body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => paragraph(escapeForEmail(block).replace(/\n/g, '<br>')))
    .join('');

/**
 * Removes the placeholders when there is nobody to fill them with.
 *
 * A grouped send has no single recipient, so "Bonjour {{prenom}}," becomes
 * "Bonjour ," — a dangling comma, going out to everyone at once. The gap and
 * the space before the punctuation are closed up so the line still reads.
 */
export const stripPlaceholders = (template: string): string =>
  fillPlaceholders(template, { email: '', firstName: '', lastName: '' })
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]+/gm, '');

/** Substitutes the recipient's details into the admin's text. */
export const fillPlaceholders = (
  template: string,
  recipient: { firstName?: string | null; lastName?: string | null; email: string }
): string =>
  template
    .replace(/\{\{\s*prenom\s*\}\}/gi, recipient.firstName?.trim() || '')
    .replace(/\{\{\s*nom\s*\}\}/gi, recipient.lastName?.trim() || '')
    .replace(/\{\{\s*email\s*\}\}/gi, recipient.email);

/**
 * Sends one admin-composed message.
 *
 * `bcc` carries the grouped mode: one message, every recipient blind-copied,
 * so nobody learns who else was written to. In that mode `to` is the platform
 * itself, because a message with no visible recipient looks like spam to most
 * filters.
 */
export const sendAdminBroadcastEmail = async (
  to: string,
  content: BroadcastContent,
  options: { bcc?: string[] } = {}
): Promise<boolean> => {
  const hasButton = Boolean(content.buttonLabel?.trim() && content.buttonUrl?.trim());

  const html = layout(
    escapeForEmail(content.subject),
    `${bodyToParagraphs(content.body)}
     ${hasButton ? button(content.buttonUrl!.trim(), escapeForEmail(content.buttonLabel!.trim())) : ''}
     ${signature()}`
  );

  const text = [
    content.body.trim(),
    '',
    ...(hasButton ? [`${content.buttonLabel!.trim()} : ${content.buttonUrl!.trim()}`, ''] : []),
    "L'équipe Dar L'Emploi",
    'www.darlemploi.dz · info@darlemploi.dz',
  ].join('\n');

  return sendEmail(to, content.subject, html, {
    from: FROM_INFO,
    replyTo: 'info@darlemploi.dz',
    text,
    ...(options.bcc?.length ? { bcc: options.bcc } : {}),
  });
};

/**
 * Routes a new account to the right welcome email.
 *
 * Kept so the registration controller has one call regardless of role, and so
 * the role decision lives beside the templates rather than in the controller.
 */
export const sendWelcomeEmail = async (
  email: string,
  name?: string | null,
  role?: 'CANDIDATE' | 'RECRUITER' | string,
  verifyUrl?: string | null
) =>
  role === 'RECRUITER'
    ? sendRecruiterWelcomeEmail(email, name, verifyUrl)
    : sendCandidateWelcomeEmail(email, name, verifyUrl);

/**
 * A confirmation link on its own.
 *
 * Sent when someone asks for a new one, and when an administrator sends one to
 * an account that registered before confirmation existed. Short on purpose:
 * the only thing it asks for is a click, and the welcome message has either
 * been read already or never arrived — in which case repeating it does not
 * help.
 */
export const sendVerifyEmail = async (
  email: string,
  firstName?: string | null,
  verifyUrl?: string | null
) => {
  if (!verifyUrl) return false;
  const greeting = firstName?.trim() || 'bonjour';

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(
      `Confirmez votre adresse e-mail pour activer votre compte Dar L'Emploi. Ce lien est valable 48&nbsp;heures.`
    )}
    ${button(verifyUrl, 'Confirmer mon adresse e-mail')}
    ${paragraph(
      `Si vous n'avez pas cr&eacute;&eacute; de compte sur Dar L'Emploi, ignorez simplement ce message.`
    )}`;

  const text = [
    `Bonjour ${greeting},`,
    '',
    "Confirmez votre adresse e-mail pour activer votre compte Dar L'Emploi.",
    'Ce lien est valable 48 heures :',
    verifyUrl,
    '',
    "Si vous n'avez pas créé de compte sur Dar L'Emploi, ignorez simplement ce message.",
  ].join('\n');

  return sendEmail(
    email,
    "Confirmez votre adresse e-mail — Dar L'Emploi",
    layout('Confirmez votre adresse', body),
    { from: FROM_REGISTER, text }
  );
};

/** CompanyMemberRole, as a recipient would read it. */
const MEMBER_ROLE_LABEL: Record<string, string> = {
  OWNER: 'Propri&eacute;taire',
  ADMIN: 'Administrateur',
  HR_MANAGER: 'Responsable RH',
  RECRUITER: 'Recruteur',
};

export interface CompanyInvitationDetails {
  companyName: string;
  /** Who sent it, when their name is on the account. */
  inviterName?: string | null;
  role: string;
  acceptUrl: string;
  /** True when the address already has a Dar L'Emploi account, which changes
   *  what the link asks for: signing in rather than choosing a password. */
  hasAccount: boolean;
}

/**
 * An invitation to join a company account.
 *
 * Addressed to someone who may never have heard of us, so it names the company
 * and the person who invited them before it asks for anything — an email that
 * opens with "create your password" and no context reads as phishing, which is
 * exactly what a recipient should suspect of it.
 *
 * The company name comes from a field the owner types, so it is escaped: it
 * would otherwise be a way to put working markup into a message that arrives
 * under Dar L'Emploi branding.
 */
export const sendCompanyInvitationEmail = async (
  email: string,
  details: CompanyInvitationDetails
) => {
  const company = escapeForEmail(details.companyName);
  const inviter = details.inviterName?.trim()
    ? escapeForEmail(details.inviterName.trim())
    : null;
  const role = MEMBER_ROLE_LABEL[details.role] ?? escapeForEmail(details.role);

  const body = `
    ${paragraph('Bonjour,')}
    ${paragraph(
      inviter
        ? `<strong>${inviter}</strong> vous invite &agrave; rejoindre le compte entreprise <strong>${company}</strong> sur Dar L'Emploi, en tant que <strong>${role}</strong>.`
        : `Vous &ecirc;tes invit&eacute;(e) &agrave; rejoindre le compte entreprise <strong>${company}</strong> sur Dar L'Emploi, en tant que <strong>${role}</strong>.`
    )}
    ${paragraph(
      details.hasAccount
        ? `Votre adresse poss&egrave;de d&eacute;j&agrave; un compte Dar L'Emploi. Confirmez l'invitation puis connectez-vous normalement : vous retrouverez l'espace de ${company}.`
        : `Confirmez l'invitation et choisissez votre mot de passe. Vous aurez ensuite acc&egrave;s au m&ecirc;me espace que vos coll&egrave;gues.`
    )}
    ${button(details.acceptUrl, details.hasAccount ? "Confirmer l'invitation" : 'Rejoindre l&apos;&eacute;quipe')}
    ${iconList([
      ['📋', `Publier et g&eacute;rer les offres de ${company}`],
      ['👤', 'Consulter les candidatures et le r&eacute;pertoire CV'],
      ['🤖', "Utiliser le filtrage IA et les outils d'&eacute;valuation"],
    ])}
    ${paragraph(
      `Ce lien est valable 7&nbsp;jours et ne fonctionne qu'une fois. Si vous ne connaissez pas ${company}, ignorez simplement ce message : aucun compte ne sera cr&eacute;&eacute;.`
    )}`;

  const text = [
    'Bonjour,',
    '',
    inviter
      ? `${details.inviterName} vous invite à rejoindre le compte entreprise ${details.companyName} sur Dar L'Emploi, en tant que ${details.role}.`
      : `Vous êtes invité(e) à rejoindre le compte entreprise ${details.companyName} sur Dar L'Emploi, en tant que ${details.role}.`,
    '',
    details.hasAccount
      ? "Votre adresse possède déjà un compte Dar L'Emploi. Confirmez l'invitation puis connectez-vous normalement."
      : "Confirmez l'invitation et choisissez votre mot de passe :",
    details.acceptUrl,
    '',
    "Ce lien est valable 7 jours et ne fonctionne qu'une fois.",
    `Si vous ne connaissez pas ${details.companyName}, ignorez simplement ce message.`,
  ].join('\n');

  return sendEmail(
    email,
    `Invitation à rejoindre ${details.companyName} — Dar L'Emploi`,
    layout(`Rejoignez ${company} sur Dar L'Emploi`, body),
    { from: FROM_REGISTER, text }
  );
};

/* -------------------------------------------------------------------------- */
/*                       Transactional confirmations — info@                  */
/* -------------------------------------------------------------------------- */

export interface ApplicationSentDetails {
  firstName?: string | null;
  jobTitle: string;
  company: string;
  city?: string | null;
  appliedAt?: Date;
}

/** Candidate: their application reached the recruiter. */
export const sendApplicationSentEmail = async (
  email: string,
  details: ApplicationSentDetails
) => {
  const greeting = details.firstName?.trim() || 'et merci';
  const city = details.city?.trim() || 'Non pr&eacute;cis&eacute;e';
  const date = formatDate(details.appliedAt);

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(
      `Votre candidature pour le poste de &laquo;&nbsp;<strong>${details.jobTitle}</strong>&nbsp;&raquo; aupr&egrave;s de <strong>${details.company}</strong> a bien &eacute;t&eacute; envoy&eacute;e.`
    )}

    ${detailBlock(
      detailRow('&#128204;', 'Poste', details.jobTitle) +
        detailRow('&#127970;', 'Entreprise', details.company) +
        detailRow('&#128205;', 'Localisation', city) +
        detailRow('&#128197;', 'Date', date)
    )}

    ${paragraph(
      `Votre profil a &eacute;t&eacute; transmis &agrave; l'entreprise. Si celle-ci souhaite poursuivre le processus de recrutement, elle pourra vous contacter directement.`
    )}
    ${paragraph(`En attendant, continuez &agrave; explorer les opportunit&eacute;s disponibles sur Dar L'Emploi.`)}

    ${button(APP_URL, 'Voir d\'autres offres')}

    ${paragraph(
      `<em>Une candidature aujourd'hui peut devenir une opportunit&eacute; demain.</em><br>Bonne chance&nbsp;! &#127808;`
    )}`;

  const text = [
    `Bonjour ${greeting},`,
    '',
    `Votre candidature pour le poste de « ${details.jobTitle} » auprès de ${details.company} a bien été envoyée.`,
    '',
    `Poste : ${details.jobTitle}`,
    `Entreprise : ${details.company}`,
    `Localisation : ${details.city ?? 'Non précisée'}`,
    `Date : ${date}`,
    '',
    "Votre profil a été transmis à l'entreprise. Si celle-ci souhaite poursuivre le processus de recrutement, elle pourra vous contacter directement.",
    '',
    "En attendant, continuez à explorer les opportunités disponibles sur Dar L'Emploi.",
    APP_URL,
    '',
    'Bonne chance !',
  ].join('\n');

  return sendEmail(
    email,
    `Candidature envoyée avec succès — ${details.jobTitle} ✅`,
    layout('Candidature envoy&eacute;e', body),
    { from: FROM_INFO, text }
  );
};

export interface NewApplicationDetails {
  /** The recruiter's own first name, when the account has one. */
  recruiterFirstName?: string | null;
  candidateName: string;
  jobTitle: string;
  company?: string | null;
  city?: string | null;
  coverLetter?: string | null;
  appliedAt?: Date;
}

/** How much of a cover letter goes in the email before it stops being a preview. */
const COVER_LETTER_PREVIEW = 400;

/**
 * Recruiter: somebody applied to one of their offers.
 *
 * The counterpart to sendApplicationSentEmail. The candidate has been told
 * their application arrived; until now the recruiter was only told in-app,
 * which nobody sees unless they happen to open the dashboard — so an offer
 * could collect applications for a week in silence.
 *
 * The candidate's name and letter are escaped. Those come from whoever
 * registered, and this message arrives under Dar L'Emploi branding in a
 * recruiter's inbox: raw interpolation would let an applicant put working
 * links or spoofed markup in it.
 *
 * No phone number and no e-mail address for the candidate. The dashboard
 * holds those, along with the CV and the match analysis, and a recruiter who
 * replies from their own mailbox leaves no record on the application.
 */
export const sendNewApplicationEmail = async (
  email: string,
  details: NewApplicationDetails
) => {
  /* Escaping applies to what the sender typed, never to the fallbacks.
   *
   * The templates in this file write their French with HTML entities, and
   * running an entity through escapeForEmail turns its `&` into `&amp;` — so
   * a missing city would have arrived reading "Non pr&eacute;cis&eacute;e"
   * literally. The defaults below are plain UTF-8 text for that reason. */
  const escaped = (value: string | null | undefined, fallback: string) => {
    const trimmed = value?.trim();
    return trimmed ? escapeForEmail(trimmed) : fallback;
  };

  const greeting = escaped(details.recruiterFirstName, 'bonjour');
  const candidate = escaped(details.candidateName, 'Un candidat');
  const jobTitle = escapeForEmail(details.jobTitle);
  const company = escaped(details.company, 'votre entreprise');
  const city = escaped(details.city, 'Non précisée');
  const date = formatDate(details.appliedAt);

  const letter = details.coverLetter?.trim();
  const preview = letter
    ? escapeForEmail(
        letter.length > COVER_LETTER_PREVIEW
          ? `${letter.slice(0, COVER_LETTER_PREVIEW)}…`
          : letter
      ).replace(/\n/g, '<br>')
    : null;

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(
      `<strong>${candidate}</strong> vient de postuler &agrave; votre offre &laquo;&nbsp;<strong>${jobTitle}</strong>&nbsp;&raquo;.`
    )}

    ${detailBlock(
      detailRow('&#128100;', 'Candidat', candidate) +
        detailRow('&#128204;', 'Poste', jobTitle) +
        detailRow('&#127970;', 'Entreprise', company) +
        detailRow('&#128205;', 'Localisation', city) +
        detailRow('&#128197;', 'Re&ccedil;ue le', date)
    )}

    ${
      preview
        ? paragraph(
            `<strong style="color:#173E7D;">Lettre de motivation</strong><br><em>${preview}</em>`
          )
        : ''
    }

    ${paragraph(
      `Son CV et son analyse de correspondance vous attendent dans votre espace recruteur.`
    )}

    ${button(`${APP_URL}/dashboard?tab=candidates`, 'Voir la candidature')}

    ${paragraph(
      `<em>Les candidats qui re&ccedil;oivent une r&eacute;ponse rapide sont ceux qui restent disponibles.</em>`
    )}`;

  const text = [
    `Bonjour ${details.recruiterFirstName?.trim() || 'bonjour'},`,
    '',
    `${details.candidateName} vient de postuler à votre offre « ${details.jobTitle} ».`,
    '',
    `Candidat : ${details.candidateName}`,
    `Poste : ${details.jobTitle}`,
    `Entreprise : ${details.company ?? 'votre entreprise'}`,
    `Localisation : ${details.city ?? 'Non précisée'}`,
    `Reçue le : ${date}`,
    ...(letter
      ? [
          '',
          'Lettre de motivation :',
          letter.length > COVER_LETTER_PREVIEW
            ? `${letter.slice(0, COVER_LETTER_PREVIEW)}…`
            : letter,
        ]
      : []),
    '',
    'Son CV et son analyse de correspondance vous attendent dans votre espace recruteur :',
    `${APP_URL}/dashboard?tab=candidates`,
  ].join('\n');

  return sendEmail(
    email,
    `Nouvelle candidature — ${details.jobTitle} 📩`,
    layout('Nouvelle candidature', body),
    { from: FROM_INFO, text }
  );
};

export interface JobPublishedDetails {
  companyName?: string | null;
  jobTitle: string;
  city?: string | null;
  publishedAt?: Date;
}

/** Recruiter: their job offer is live. */
/* -------------------------------------------------------------------------- */
/*                     The employer decides — accept / reject                  */
/* -------------------------------------------------------------------------- */

export interface ApplicationDecisionDetails {
  firstName?: string | null;
  jobTitle: string;
  company: string;
  /**
   * The employer's own address, for Reply-To.
   *
   * A decision belongs to the company, not to the job board, so the message
   * goes out under the company's name and a candidate who hits Reply reaches
   * the employer. It cannot be `from`: this server authenticates for
   * darlemploi.dz alone, and an address on the company's own domain in From
   * fails SPF and DKIM alignment, which puts an acceptance letter in a spam
   * folder — the one message that must not go missing.
   *
   * Optional, and when it is absent the message is simply the platform's as
   * before: no Reply-To at all is better than one that bounces.
   */
  replyTo?: string | null;
  /**
   * The interview the employer booked when they accepted.
   *
   * The whole point of the acceptance e-mail for a candidate is "when do I
   * come in", so this is in the message rather than behind a login. Absent
   * on a refusal, and absent on an acceptance made before this existed.
   */
  interview?: {
    scheduledAt: Date | string;
    durationMinutes?: number | null;
    meetingUrl?: string | null;
    notes?: string | null;
  } | null;
}

/**
 * How a decision presents in the candidate's inbox.
 *
 * "Acme via Dar L'Emploi" rather than either name alone: the employer is who
 * the candidate has been waiting to hear from, and the platform is the only
 * thing that explains the address the mail actually came from.
 */
const decisionSender = (details: ApplicationDecisionDetails) => ({
  from: FROM_INFO,
  fromName: `${details.company} via ${FROM_NAME}`,
  ...(details.replyTo?.trim() ? { replyTo: details.replyTo.trim() } : {}),
});

/**
 * Candidate: the employer has retained them.
 *
 * Sent once, by updateApplicationStatus, and only after the status has
 * actually been written. Deliberately promises nothing beyond what has
 * happened — the employer wants to carry on, which is not an offer of work —
 * because this message arrives under Dar L'Emploi branding and a candidate
 * who reads it as a hire will tell their current employer so.
 *
 * The job title and company name are escaped. Both come from a form a
 * recruiter fills in, and this is HTML in a stranger's inbox.
 */
export const sendApplicationAcceptedEmail = async (
  email: string,
  details: ApplicationDecisionDetails
) => {
  const greeting = details.firstName?.trim()
    ? escapeForEmail(details.firstName.trim())
    : "et félicitations";
  const jobTitle = escapeForEmail(details.jobTitle);
  const company = escapeForEmail(details.company);

  /* The booked interview, written in Algiers time. A candidate planning
   * their morning around this must not be told an hour that is off by one
   * because the server happens to run in UTC. */
  const slot = details.interview
    ? formatInterviewMoment(new Date(details.interview.scheduledAt))
    : null;

  const duration = details.interview?.durationMinutes
    ? `${details.interview.durationMinutes} minutes`
    : null;

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(
      `Nous avons le plaisir de vous informer que votre candidature pour le poste <strong>${jobTitle}</strong> aupr&egrave;s de <strong>${company}</strong> a &eacute;t&eacute; retenue.`
    )}
    ${paragraph(
      slot
        ? `<strong>${company}</strong> vous convie &agrave; un entretien le <strong>${escapeForEmail(slot.date)}</strong> &agrave; <strong>${escapeForEmail(slot.time)}</strong>.`
        : `L'entreprise souhaite poursuivre le processus de recrutement avec vous.`
    )}

    ${detailBlock(
      detailRow('&#128204;', 'Poste', jobTitle) +
        detailRow('&#127970;', 'Entreprise', company) +
        (slot ? detailRow('&#128197;', 'Date', escapeForEmail(slot.date)) : '') +
        (slot ? detailRow('&#128336;', 'Heure', escapeForEmail(slot.time)) : '') +
        (duration ? detailRow('&#9203;', 'Dur&eacute;e', escapeForEmail(duration)) : '') +
        detailRow('&#9989;', 'Statut', slot ? 'Entretien programm&eacute;' : 'Candidature retenue')
    )}

    ${
      details.interview?.notes
        ? paragraph(
            `<strong>Informations pratiques :</strong><br>${escapeForEmail(details.interview.notes).replace(/\n/g, '<br>')}`
          )
        : ''
    }

    ${
      details.interview?.meetingUrl
        ? button(details.interview.meetingUrl, "Rejoindre l'entretien")
        : ''
    }

    ${paragraph(
      `Nous vous invitons &agrave; consulter votre espace candidat pour suivre les prochaines &eacute;tapes et prendre connaissance des &eacute;ventuelles informations compl&eacute;mentaires.`
    )}

    ${button(APP_URL, 'Ouvrir mon espace candidat')}

    ${paragraph(
      `Nous vous f&eacute;licitons et vous souhaitons beaucoup de succ&egrave;s pour la suite.`
    )}
    ${paragraph(`Cordialement,<br>L'&eacute;quipe Dar L'Emploi`)}`;

  const text = [
    `Bonjour ${details.firstName?.trim() || 'et félicitations'},`,
    '',
    `Nous avons le plaisir de vous informer que votre candidature pour le poste ${details.jobTitle} auprès de ${details.company} a été retenue.`,
    '',
    slot
      ? `${details.company} vous convie à un entretien le ${slot.date} à ${slot.time}${duration ? ` (${duration})` : ''}.`
      : "L'entreprise souhaite poursuivre le processus de recrutement avec vous.",
    ...(details.interview?.notes ? ['', `Informations pratiques : ${details.interview.notes}`] : []),
    ...(details.interview?.meetingUrl ? ['', `Lien de l'entretien : ${details.interview.meetingUrl}`] : []),
    '',
    'Nous vous invitons à consulter votre espace candidat pour suivre les prochaines étapes et prendre connaissance des éventuelles informations complémentaires.',
    APP_URL,
    '',
    'Nous vous félicitons et vous souhaitons beaucoup de succès pour la suite.',
    '',
    'Cordialement,',
    "L'équipe Dar L'Emploi",
  ].join('\n');

  return sendEmail(
    email,
    `Votre candidature a été retenue — ${details.jobTitle}`,
    layout('Candidature retenue', body),
    { ...decisionSender(details), text }
  );
};

/**
 * Candidate: the employer has not retained them.
 *
 * No reason, and that is not an oversight. The recruiter can record why on
 * the application and it stays there: a rejection reason typed for internal
 * use is a note about somebody, written in the knowledge that they will not
 * read it, and forwarding it would be a different promise than the one the
 * field was filled in under. Nor does the message name a score, a ranking or
 * the AI analysis.
 *
 * Sent once, after the status is written, same as the acceptance.
 */
export const sendApplicationRejectedEmail = async (
  email: string,
  details: ApplicationDecisionDetails
) => {
  const greeting = details.firstName?.trim()
    ? escapeForEmail(details.firstName.trim())
    : 'et merci';
  const jobTitle = escapeForEmail(details.jobTitle);
  const company = escapeForEmail(details.company);

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(
      `Nous vous remercions pour l'int&eacute;r&ecirc;t que vous avez port&eacute; au poste <strong>${jobTitle}</strong> aupr&egrave;s de <strong>${company}</strong>, ainsi que pour le temps consacr&eacute; &agrave; votre candidature.`
    )}
    ${paragraph(
      `Apr&egrave;s &eacute;tude des candidatures re&ccedil;ues, nous sommes au regret de vous informer que votre profil n'a pas &eacute;t&eacute; retenu pour cette opportunit&eacute;.`
    )}
    ${paragraph(
      `Cette d&eacute;cision ne remet pas en question vos comp&eacute;tences ou votre potentiel professionnel.`
    )}
    ${paragraph(
      `Nous vous encourageons &agrave; continuer vos recherches et &agrave; consulter les autres opportunit&eacute;s disponibles sur Dar L'Emploi.`
    )}

    ${button(APP_URL, 'Voir les offres disponibles')}

    ${paragraph(
      `Nous vous souhaitons beaucoup de r&eacute;ussite dans votre parcours professionnel.`
    )}
    ${paragraph(`Cordialement,<br>L'&eacute;quipe Dar L'Emploi`)}`;

  const text = [
    `Bonjour ${details.firstName?.trim() || 'et merci'},`,
    '',
    `Nous vous remercions pour l'intérêt que vous avez porté au poste ${details.jobTitle} auprès de ${details.company}, ainsi que pour le temps consacré à votre candidature.`,
    '',
    "Après étude des candidatures reçues, nous sommes au regret de vous informer que votre profil n'a pas été retenu pour cette opportunité.",
    '',
    'Cette décision ne remet pas en question vos compétences ou votre potentiel professionnel.',
    '',
    "Nous vous encourageons à continuer vos recherches et à consulter les autres opportunités disponibles sur Dar L'Emploi.",
    APP_URL,
    '',
    'Nous vous souhaitons beaucoup de réussite dans votre parcours professionnel.',
    '',
    'Cordialement,',
    "L'équipe Dar L'Emploi",
  ].join('\n');

  return sendEmail(
    email,
    `Mise à jour de votre candidature — ${details.jobTitle}`,
    layout('Mise &agrave; jour de votre candidature', body),
    { ...decisionSender(details), text }
  );
};

export const sendJobPublishedEmail = async (
  email: string,
  details: JobPublishedDetails
) => {
  const greeting = details.companyName?.trim() || 'et merci';
  const city = details.city?.trim() || 'Non pr&eacute;cis&eacute;e';
  const date = formatDate(details.publishedAt);

  const body = `
    ${paragraph(`Bonjour <strong>${greeting}</strong>,`)}
    ${paragraph(
      `Votre offre &laquo;&nbsp;<strong>${details.jobTitle}</strong>&nbsp;&raquo; a &eacute;t&eacute; publi&eacute;e avec succ&egrave;s sur Dar L'Emploi.`
    )}
    ${paragraph(`Elle est maintenant visible par les candidats correspondant &agrave; vos crit&egrave;res.`)}

    <p style="margin:0 0 6px;color:${BRAND.navy};font-size:15px;font-weight:700;">D&eacute;tails de votre offre</p>
    ${detailBlock(
      detailRow('&#128204;', 'Poste', details.jobTitle) +
        detailRow('&#128205;', 'Localisation', city) +
        detailRow('&#128197;', 'Date de publication', date)
    )}

    ${paragraph(
      `Vous pouvez suivre les candidatures et consulter les profils des candidats directement depuis votre espace entreprise.`
    )}

    ${button(APP_URL, 'Voir mes candidatures')}

    ${paragraph(
      `Dar L'Emploi vous accompagne pour trouver le bon profil, simplement et rapidement.<br>Merci de votre confiance.`
    )}`;

  const text = [
    `Bonjour ${greeting},`,
    '',
    `Votre offre « ${details.jobTitle} » a été publiée avec succès sur Dar L'Emploi.`,
    'Elle est maintenant visible par les candidats correspondant à vos critères.',
    '',
    'Détails de votre offre',
    `Poste : ${details.jobTitle}`,
    `Localisation : ${details.city ?? 'Non précisée'}`,
    `Date de publication : ${date}`,
    '',
    'Vous pouvez suivre les candidatures et consulter les profils des candidats directement depuis votre espace entreprise.',
    APP_URL,
    '',
    'Merci de votre confiance.',
  ].join('\n');

  return sendEmail(
    email,
    "Votre offre d'emploi est publiée avec succès ✅",
    layout('Offre publi&eacute;e', body),
    { from: FROM_INFO, text }
  );
};

/**
 * Candidate: a newly posted job looks like a match for them.
 *
 * Not one of the four business templates — this is the pre-existing match
 * notification the job controller sends in the background, kept so posting a
 * job behaves as it did.
 */
export const sendJobMatchEmail = async (
  email: string,
  jobTitle: string,
  company: string,
  jobId: string
) => {
  const body = `
    ${paragraph(`Une nouvelle offre correspond &agrave; votre profil&nbsp;:`)}

    ${detailBlock(
      detailRow('&#128204;', 'Poste', jobTitle) + detailRow('&#127970;', 'Entreprise', company)
    )}

    ${button(`${APP_URL}/jobs/${jobId}`, `Voir l'offre`)}`;

  const text = [
    'Une nouvelle offre correspond à votre profil :',
    '',
    `Poste : ${jobTitle}`,
    `Entreprise : ${company}`,
    '',
    `${APP_URL}/jobs/${jobId}`,
  ].join('\n');

  return sendEmail(
    email,
    `Nouvelle offre : ${jobTitle} chez ${company}`,
    layout('Une offre pour vous', body),
    { from: FROM_INFO, text }
  );
};

/* -------------------------------------------------------------------------- */
/*                            Corporate enquiries                             */
/* -------------------------------------------------------------------------- */

export interface CorporateEnquiry {
  companyName: string;
  contactName: string;
  email: string;
  phone?: string | null;
  teamSize?: string | null;
  message?: string | null;
}

/**
 * Where Corporate plan enquiries land.
 *
 * Overridable per environment, but defaults to the real address rather than a
 * developer's mailbox — an unset variable should not quietly swallow sales
 * enquiries.
 */
const CORPORATE_INBOX =
  process.env.CORPORATE_CONTACT_EMAIL?.trim() || 'walidelhadefelokki@darlemploi.dz';

/**
 * Notifies the sales contact that a company wants the Corporate plan.
 *
 * Sent from the platform's own verified address so it passes SPF/DKIM, with
 * replyTo set to the enquirer — hitting Reply reaches the company directly.
 */
export const sendCorporateEnquiryEmail = async (enquiry: CorporateEnquiry) => {
  const body = `
    ${paragraph(
      `Une entreprise souhaite &ecirc;tre contact&eacute;e au sujet du plan <strong>Corporate</strong>.`
    )}

    ${detailBlock(
      detailRow('&#127970;', 'Entreprise', escapeForEmail(enquiry.companyName)) +
        detailRow('&#128100;', 'Contact', escapeForEmail(enquiry.contactName)) +
        detailRow('&#9993;', 'Email', escapeForEmail(enquiry.email)) +
        (enquiry.phone ? detailRow('&#128222;', 'T&eacute;l&eacute;phone', escapeForEmail(enquiry.phone)) : '') +
        (enquiry.teamSize ? detailRow('&#128101;', 'Taille', escapeForEmail(enquiry.teamSize)) : '') +
        detailRow('&#128197;', 'Re&ccedil;u le', formatDate())
    )}

    ${
      enquiry.message
        ? `<p style="margin:0 0 10px;color:${BRAND.navy};font-size:15px;font-weight:700;">Message</p>
           <div style="background:#F5F7FA;padding:16px;border-radius:8px;white-space:pre-wrap;color:${BRAND.ink};font-size:15px;line-height:1.6;">${escapeForEmail(
             enquiry.message
           )}</div>`
        : ''
    }

    ${paragraph(
      `<span style="color:${BRAND.muted};font-size:13px;">R&eacute;pondez directement &agrave; cet email pour joindre l'entreprise.</span>`
    )}`;

  const text = [
    'Nouvelle demande Corporate',
    '',
    `Entreprise : ${enquiry.companyName}`,
    `Contact    : ${enquiry.contactName}`,
    `Email      : ${enquiry.email}`,
    enquiry.phone ? `Téléphone  : ${enquiry.phone}` : '',
    enquiry.teamSize ? `Taille     : ${enquiry.teamSize}` : '',
    `Reçu le    : ${formatDate()}`,
    '',
    enquiry.message ? `Message :\n${enquiry.message}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return sendEmail(
    CORPORATE_INBOX,
    `Demande Corporate — ${enquiry.companyName}`,
    layout('Nouvelle demande Corporate', body),
    { from: FROM_INFO, replyTo: enquiry.email, text }
  );
};

/** Acknowledges the enquiry to the company that sent it. */
export const sendCorporateEnquiryAck = async (enquiry: CorporateEnquiry) => {
  const body = `
    ${paragraph(`Bonjour <strong>${escapeForEmail(enquiry.contactName)}</strong>,`)}
    ${paragraph(
      `Merci pour votre int&eacute;r&ecirc;t pour le plan <strong>Corporate</strong> de Dar L'Emploi. Nous avons bien re&ccedil;u votre demande pour <strong>${escapeForEmail(
        enquiry.companyName
      )}</strong>.`
    )}
    ${paragraph(
      `Notre &eacute;quipe vous recontactera tr&egrave;s prochainement pour construire une offre adapt&eacute;e &agrave; vos besoins de recrutement.`
    )}

    ${iconList([
      ['&#128640;', 'Publication illimit&eacute;e'],
      ['&#129302;', 'Filtrage par IA Gemini'],
      ['&#128218;', 'R&eacute;pertoire CV complet & support d&eacute;di&eacute;'],
    ])}

    ${paragraph(`&Agrave; tr&egrave;s bient&ocirc;t,<br>L'&eacute;quipe Dar L'Emploi`)}`;

  const text = [
    `Bonjour ${enquiry.contactName},`,
    '',
    "Merci pour votre intérêt pour le plan Corporate de Dar L'Emploi.",
    `Nous avons bien reçu votre demande pour ${enquiry.companyName}.`,
    '',
    'Notre équipe vous recontactera très prochainement.',
    '',
    "À très bientôt,",
    "L'équipe Dar L'Emploi",
  ].join('\n');

  return sendEmail(
    enquiry.email,
    "Votre demande Corporate — Dar L'Emploi",
    layout('Demande bien re&ccedil;ue', body),
    { from: FROM_INFO, text }
  );
};

/**
 * Waits for a send, but not forever.
 *
 * These messages used to be fired off without being awaited, so account
 * creation would not wait on a slow mail server. That reasoning holds on a
 * long-lived server and fails on Vercel: the function is frozen once the
 * response is written, and a promise still in flight is simply never finished.
 * The awaited sends here — contact, support — arrived; the un-awaited ones did
 * not, which is why registration confirmations stopped.
 *
 * So the send is awaited, with a ceiling. A mail server that hangs delays the
 * response by at most `timeoutMs` instead of holding it open, and a failure is
 * logged rather than thrown: the account is already committed, and refusing to
 * return it because an email did not go out would be worse than the missing
 * email.
 */
export const deliverEmail = async (
  label: string,
  send: () => Promise<unknown>,
  timeoutMs = 8000
): Promise<void> => {
  let timer: NodeJS.Timeout | undefined;

  try {
    await Promise.race([
      send(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } catch (err) {
    console.error(`${label} email failed:`, err instanceof Error ? err.message : err);
  } finally {
    // Without this the pending timer keeps the function alive to its own
    // deadline even when the send finished immediately.
    if (timer) clearTimeout(timer);
  }
};
