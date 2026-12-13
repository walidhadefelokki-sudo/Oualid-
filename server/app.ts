import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import passport from "./config/passport";
import { configureGoogleStrategy } from "./config/passport";
import authRoutes from "./routes/auth.routes";
import jobRoutes from "./routes/job.routes";
import categoryRoutes from "./routes/category.routes";
import freelanceRoutes from "./routes/freelance.routes";
import applicationRoutes from "./routes/application.routes";
import contactRoutes from "./routes/contact.routes";
import adminRoutes from "./routes/admin.routes";
import crmRoutes from "./routes/crm.routes";
import companyRoutes from "./routes/company.routes";
import paymentRoutes from "./routes/payment.routes";
import preselectionRoutes from "./routes/preselection.routes";
import oralPresentationRoutes from "./routes/oralPresentation.routes";
import quizRoutes from "./routes/quiz.routes";
import aiAnalysisRoutes from "./routes/aiAnalysis.routes";
import candidateProfileRoutes from "./routes/candidateProfile.routes";
import candidateScoreRoutes from "./routes/candidateScore.routes";
import notificationRoutes from "./routes/notification.routes";
import { errorHandler } from "./middleware/error.middleware";

dotenv.config();

if (!process.env.JWT_SECRET) {
  console.warn(
    "⚠️  JWT_SECRET is not set. Falling back to an insecure default — " +
      "set JWT_SECRET in your environment before deploying to production."
  );
}

// Builds a fully configured Express app with every /api/* route mounted,
// but does NOT call app.listen() and does NOT serve the frontend
// (no Vite dev middleware, no static file serving, no SPA fallback).
//
// - The local dev server (server.ts) adds Vite dev middleware + listen()
//   on top of this, so `npm run dev` still serves frontend + backend
//   together exactly as before.
// - The Vercel serverless function (api/index.ts) uses this app as-is;
//   Vercel serves the built frontend (dist/) as static files separately,
//   routed by vercel.json.
export function createApp() {
  const app = express();

  // Behind Vercel's proxy, Express otherwise sees the proxy's address for
  // every request, so express-rate-limit cannot tell one visitor from
  // another — brute-force protection on /login, /register and /contact was
  // effectively off in production, and every rate-limited request logged an
  // ERR_ERL_UNEXPECTED_X_FORWARDED_FOR validation error.
  //
  // 1, not true: trusting only the nearest proxy. `true` would trust the
  // whole X-Forwarded-For chain, letting a client forge a leading address and
  // hand itself a fresh rate-limit bucket per request.
  app.set("trust proxy", 1);

  if (process.env.NODE_ENV === "production") {
    app.use(helmet());
  } else {
    // Relaxed CSP in dev so Vite's inline preamble script/HMR socket,
    // Google Fonts, remote images (Cloudinary/Supabase), and
    // Firebase Auth + Firestore realtime connections aren't blocked.
    app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://apis.google.com"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
            imgSrc: ["'self'", "data:", "blob:", "https:"],
            connectSrc: [
              "'self'",
              "ws:",
              "http://localhost:*",
              "ws://localhost:*",
              "https://*.googleapis.com",
              "https://apis.google.com",
              "https://*.firebaseio.com",
              "wss://*.firebaseio.com",
              "https://*.cloudfunctions.net",
              "https://*.supabase.co",
              "https://res.cloudinary.com",
            ],
            frameSrc: ["'self'", "https://*.firebaseapp.com", "https://accounts.google.com"],
          },
        },
      })
    );
  }

  const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim());

  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );

  // The raw bytes are kept alongside the parsed body because Chargily signs
  // its webhooks with an HMAC over exactly what it sent. Re-serialising the
  // parsed object reorders keys and drops whitespace, so the digest would
  // never match. Done here rather than with a route-specific express.raw()
  // so it cannot be broken by someone reordering the mounts later.
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // OAuth uses two short-lived HttpOnly cookies (state nonce, token handoff),
  // so the callback can be verified and the JWT delivered without ever
  // putting it in a URL.
  app.use(cookieParser());

  // Passport performs the Google handshake only — no sessions. The app keeps
  // its own stateless JWT, so passport.session() is deliberately not used.
  app.use(passport.initialize());
  if (!configureGoogleStrategy()) {
    console.warn(
      "⚠️  Google sign-in is not configured (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET / GOOGLE_CALLBACK_URL). Email+password login is unaffected."
    );
  }

  // Brute-force protection on auth endpoints.
  // Note: express-rate-limit's default store is in-memory, which is
  // per-instance. On Vercel serverless this resets across cold starts
  // and isn't shared across concurrent instances, so it's a soft
  // best-effort limit there rather than a hard guarantee. Fine to start
  // with; swap in a shared store (e.g. Redis/Upstash) later if you need
  // it enforced strictly in production.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: "error",
      message: "Too many attempts. Please try again later.",
    },
  });
  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/register", authLimiter);
  // Confirming guesses a 256-bit token, and resending sends real mail to the
  // signed-in user's own address. Neither is worth leaving unbounded.
  app.use("/api/auth/verify-email", authLimiter);
  // Changing a password means guessing the current one; that is brute force
  // against a credential, whoever is signed in.
  app.use("/api/auth/me/password", authLimiter);
  app.use("/api/auth/resend-verification", authLimiter);
  /* Accepting a team invitation is public and creates an account with a
   * password, so it belongs under the same ceiling as registering — and
   * reading one guesses a 256-bit token, exactly like confirming an address.
   * Mounted on the invitations path only: the authenticated team endpoints
   * under /api/companies/me are not public and should not share the limit. */
  app.use("/api/companies/invitations", authLimiter);

  // The contact form is public and unauthenticated, and every submission sends
  // an email. Without a limit on it, it is an open relay for whoever finds it.
  //
  // Rejected submissions count too, which keeps the limit meaningful against
  // probing — so the ceiling is set high enough that someone mistyping their
  // own address a few times is not locked out of contacting you for an hour.
  const contactLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: "error",
      message: "Trop de messages envoyés. Réessayez dans une heure.",
    },
  });
  app.use("/api/contact", contactLimiter);

  // Creating a checkout calls Chargily and writes an order row, so it is
  // worth a ceiling. Mounted on the checkout path only — the webhook must
  // never be limited, or a retry Chargily sends after an outage gets dropped
  // and a customer who paid is never credited.
  const checkoutLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: "error",
      message: "Trop de tentatives de paiement. Réessayez dans quelques minutes.",
    },
  });
  app.use("/api/payments/checkout", checkoutLimiter);

  // API Routes
  app.use("/api/auth", authRoutes);
  app.use("/api/jobs", jobRoutes);
  app.use("/api/categories", categoryRoutes);
  // Freelance marketplace, public reads.
  app.use("/api/freelance", freelanceRoutes);
  app.use("/api/applications", applicationRoutes);
  app.use("/api/contact", contactRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/crm", crmRoutes);
  app.use("/api/companies", companyRoutes);
  app.use("/api/payments", paymentRoutes);
  app.use("/api/preselection", preselectionRoutes);
  app.use("/api/oral-presentations", oralPresentationRoutes);
  app.use("/api/quiz", quizRoutes);
  app.use("/api/ai-analysis", aiAnalysisRoutes);
  app.use("/api/candidates", candidateProfileRoutes);
  app.use("/api/candidate-scores", candidateScoreRoutes);
  app.use("/api/notifications", notificationRoutes);

  // Health Check
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Global Error Handler
  app.use(errorHandler);

  return app;
}
