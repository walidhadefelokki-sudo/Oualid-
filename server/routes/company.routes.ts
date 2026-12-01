import { Router } from "express";
import {
  getMyCompany,
  getMyCompanyMembers,
  getMySubscription,
  updateMyCompany,
  updateMyCompanyLogo,
} from "../controllers/company.controller";
import { protect } from "../middleware/auth.middleware";
import { restrictTo } from "../middleware/role.middleware";
import { handleAvatarUpload } from "../middleware/mediaUpload.middleware";

const router = Router();

router.use(protect);
router.use(restrictTo("RECRUITER", "ADMIN"));

router.get("/me", getMyCompany);

// Plan, term, quota and usage for the recruiter's own subscription panel.
router.get("/me/subscription", getMySubscription);

// The real colleagues on the account, for the team panel in the settings.
router.get("/me/members", getMyCompanyMembers);
router.patch("/me", updateMyCompany);

// handleAvatarUpload buffers the image and rejects the wrong format or an
// oversized file before the controller runs. Reused rather than duplicated:
// a logo and an avatar have identical constraints.
router.patch("/me/logo", handleAvatarUpload, updateMyCompanyLogo);

export default router;
