import { Router } from "express";
import {
  acceptCompanyInvitationHandler,
  getCompanyInvitation,
  getMyCompany,
  getMyCompanyMembers,
  getMySubscription,
  inviteCompanyMember,
  removeCompanyMember,
  revokeCompanyInvitation,
  updateMyCompany,
  updateMyCompanyLogo,
} from "../controllers/company.controller";
import { protect } from "../middleware/auth.middleware";
import { restrictTo } from "../middleware/role.middleware";
import { handleAvatarUpload } from "../middleware/mediaUpload.middleware";

const router = Router();

/* -------------------------------------------------------------------------- */
/*  Public: the invited colleague has no account yet, by definition.            */
/*                                                                              */
/*  Declared before `router.use(protect)` so these two do not pass through it.   */
/*  Express runs middleware in registration order, so a route registered first   */
/*  answers before `protect` is ever reached — which is what makes the link in   */
/*  the email openable. The token in the path is the credential.                */
/* -------------------------------------------------------------------------- */

router.get("/invitations/:token", getCompanyInvitation);
router.post("/invitations/:token/accept", acceptCompanyInvitationHandler);

router.use(protect);
router.use(restrictTo("RECRUITER", "ADMIN"));

router.get("/me", getMyCompany);

// Plan, term, quota and usage for the recruiter's own subscription panel.
router.get("/me/subscription", getMySubscription);

// The real colleagues on the account, plus invitations still pending.
router.get("/me/members", getMyCompanyMembers);

// Gestion d'équipe. Owner or admin only — enforced in the controller, which
// has the membership to check it against.
router.post("/me/members/invite", inviteCompanyMember);
router.delete("/me/members/:id", removeCompanyMember);
router.delete("/me/invitations/:id", revokeCompanyInvitation);

router.patch("/me", updateMyCompany);

// handleAvatarUpload buffers the image and rejects the wrong format or an
// oversized file before the controller runs. Reused rather than duplicated:
// a logo and an avatar have identical constraints.
router.patch("/me/logo", handleAvatarUpload, updateMyCompanyLogo);

export default router;
