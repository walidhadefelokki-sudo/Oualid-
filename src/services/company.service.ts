import api from "./api";

export interface Company {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  website?: string | null;
  /** The company's sector, from COMPANY_SECTORS. */
  industry?: string | null;
  size?: string | null;
  foundedYear?: number | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  /** The company's switchboard. Not published with an offer. */
  phone?: string | null;
  plan: "FREE" | "PREMIUM" | "CORPORATE";
  verified: boolean;
  /** Paid postings still in hand. Only meaningful on PREMIUM. */
  postingCredits: number;
  logo?: { id: string; url: string } | null;
}

/**
 * What this company may still publish.
 *
 * Computed server-side from the same code that enforces it, so the button and
 * the API cannot disagree about whether a posting is allowed.
 */
export interface PostingQuota {
  plan: "FREE" | "PREMIUM" | "CORPORATE";
  used: number;
  /** null means unlimited. */
  remaining: number | null;
  credits: number;
  canPublish: boolean;
  reason: string | null;
}

export type SubscriptionStatus = "ACTIVE" | "EXPIRED" | "CANCELLED" | "PENDING";

export interface SubscriptionPayment {
  id: string;
  amount: number;
  currency: string;
  method: string;
  status: string;
  paidAt: string | null;
  createdAt: string;
}

/** One recorded term. A company on the default FREE plan has none. */
export interface SubscriptionRecord {
  id: string;
  plan: "FREE" | "PREMIUM" | "CORPORATE";
  /** Recomputed server-side from endsAt, not read off the stored flag. */
  status: SubscriptionStatus;
  startsAt: string;
  endsAt: string;
  autoRenew: boolean;
  createdAt: string;
  payments: SubscriptionPayment[];
}

/**
 * How a plan is limited, which is not the same for all three.
 *   free    a single offer, no expiry
 *   offers  a balance of annonces, spent rather than timed — no expiry
 *   annual  a yearly term that runs out
 * Only "annual" has a term to show or count down.
 */
export type PlanLimitModel = "free" | "offers" | "annual";

export interface SubscriptionOverview {
  plan: "FREE" | "PREMIUM" | "CORPORATE";
  limitModel: PlanLimitModel;
  verified: boolean;
  /** When the company was created — the honest "member since". */
  memberSince: string;
  quota: PostingQuota;
  /** null on FREE, which has no term. */
  current: SubscriptionRecord | null;
  daysRemaining: number | null;
  history: SubscriptionRecord[];
  usage: {
    jobs: { total: number; byStatus: Record<string, number> };
    applications: number;
  };
}

/**
 * One real colleague on the company account.
 *
 * Replaces the three invented members the settings screen used to list for
 * every account on the platform.
 */
export interface CompanyTeamMember {
  id: string;
  role: string;
  joinedAt: string;
  name: string;
  email: string;
  status: string;
  /** True for the signed-in recruiter, so the row can say "vous". */
  isYou: boolean;
}

/** Roles an owner may hand out. OWNER is not one: a company has exactly one. */
export type InvitableRole = "ADMIN" | "HR_MANAGER" | "RECRUITER";

/** A colleague who has been invited and has not joined yet. */
export interface CompanyInvitation {
  id: string;
  email: string;
  role: string;
  sentAt: string;
  expiresAt: string;
  invitedByName: string | null;
}

export interface CompanyTeam {
  members: CompanyTeamMember[];
  invitations: CompanyInvitation[];
  /** Whether this account may invite or remove. The server decides either way. */
  canManageTeam: boolean;
}

/**
 * What the invitation link shows before the recipient commits to anything.
 *
 * Read without a session: whoever opens the link has no account yet in the
 * normal case, so the token in the URL is the only credential there is.
 */
export interface InvitationPreview {
  email: string;
  role: string;
  companyName: string;
  companyLogoUrl: string | null;
  invitedByName: string | null;
  expiresAt: string;
  /** True when the address already has an account, so the form asks them to
   *  sign in rather than choose a password. */
  hasAccount: boolean;
}

export type CompanyUpdate = Partial<
  Pick<
    Company,
    | "name"
    | "description"
    | "website"
    | "industry"
    | "size"
    | "foundedYear"
    | "country"
    | "city"
    | "address"
    | "phone"
  >
>;

export const companyService = {
  /** The caller's own company, plus their role in it. */
  async getMyCompany(): Promise<{ company: Company; memberRole: string; quota: PostingQuota }> {
    const { data } = await api.get("/companies/me");
    return data.data;
  },

  /** Plan, term, quota and usage for the subscription panel. */
  async getMySubscription(): Promise<SubscriptionOverview> {
    const { data } = await api.get("/companies/me/subscription");
    return data.data;
  },

  /** The real people on this company account. */
  async getMyMembers(): Promise<CompanyTeamMember[]> {
    const { data } = await api.get("/companies/me/members");
    return data.data.members;
  },

  /** Members and pending invitations together, for the team panel. */
  async getMyTeam(): Promise<CompanyTeam> {
    const { data } = await api.get("/companies/me/members");
    return {
      members: data.data.members ?? [],
      invitations: data.data.invitations ?? [],
      canManageTeam: !!data.data.canManageTeam,
    };
  },

  /** Sends the invitation email. Throws with the server's message on refusal. */
  async inviteMember(email: string, role: InvitableRole = "ADMIN") {
    const { data } = await api.post("/companies/me/members/invite", { email, role });
    return data.data.invitation as { id: string; email: string; role: string };
  },

  /** Cancels an invitation that has not been accepted. */
  async revokeInvitation(invitationId: string): Promise<void> {
    await api.delete(`/companies/me/invitations/${invitationId}`);
  },

  /** Takes a colleague off the account. Their login and their work both stay. */
  async removeMember(memberId: string): Promise<void> {
    await api.delete(`/companies/me/members/${memberId}`);
  },

  async updateMyCompany(updates: CompanyUpdate): Promise<Company> {
    const { data } = await api.patch("/companies/me", updates);
    return data.data.company;
  },

  /** Uploads or replaces the logo. Returns the company with its new logo. */
  async updateLogo(file: File): Promise<Company> {
    const form = new FormData();
    // The field name matches the shared avatar middleware.
    form.append("avatar", file);

    const { data } = await api.patch("/companies/me/logo", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data.data.company;
  },
};

export default companyService;

/* -------------------------------------------------------------------------- */
/*       The invited colleague's side — no session yet, by definition           */
/* -------------------------------------------------------------------------- */

/** Reads the invitation behind a link, without signing anybody in. */
export async function readInvitation(token: string): Promise<InvitationPreview> {
  const { data } = await api.get(`/companies/invitations/${encodeURIComponent(token)}`);
  return data.data.invitation;
}

export interface AcceptInvitationInput {
  firstName?: string;
  lastName?: string;
  /** Only used when the address has no account yet. */
  password?: string;
}

/**
 * Accepts the invitation and returns a session.
 *
 * The response carries a token so the colleague lands in the dashboard rather
 * than at a login form, right after typing the password they just chose.
 */
export async function acceptInvitation(
  token: string,
  input: AcceptInvitationInput
): Promise<{ token: string; user: any; companyName: string }> {
  const { data } = await api.post(
    `/companies/invitations/${encodeURIComponent(token)}/accept`,
    input
  );
  return { token: data.token, user: data.data.user, companyName: data.data.companyName };
}

export interface CorporateEnquiryInput {
  companyName: string;
  contactName: string;
  email: string;
  phone?: string;
  teamSize?: string;
  message?: string;
}

/**
 * Asks to be contacted about the Corporate plan.
 *
 * Public: a prospective client is not signed in yet, so this deliberately
 * does not go through the authenticated company service above.
 */
export async function sendCorporateEnquiry(input: CorporateEnquiryInput): Promise<void> {
  await api.post("/contact/corporate", input);
}

export interface SupportRequestInput {
  email: string;
  subject: string;
  message: string;
}

/**
 * Asks support for help from inside the dashboard.
 *
 * Authenticated, so the request arrives with the account attached. Throws on
 * failure — the caller must not report success unless this resolves, which is
 * exactly what both support forms used to do.
 */
export async function sendSupportRequest(input: SupportRequestInput): Promise<void> {
  await api.post("/contact/support", input);
}
