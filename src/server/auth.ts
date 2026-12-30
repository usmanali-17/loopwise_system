import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db, t } from "./db";
import { env } from "./env";
import { audit } from "./audit";
import { enqueue } from "./jobs/queue";
import { actionEmail } from "./messaging/templates";

function create() {
  const e = env();
  return betterAuth({
    appName: "Loopwise",
    baseURL: e.APP_URL,
    secret: e.BETTER_AUTH_SECRET,
    trustedOrigins: [e.APP_URL],
    database: drizzleAdapter(db(), {
      provider: "pg",
      schema: { user: t.users, session: t.sessions, account: t.accounts, verification: t.verifications, rateLimit: t.authRateLimits },
    }),
    user: {
      additionalFields: {
        phone: { type: "string", required: false, input: true },
        platformRole: { type: "string", required: false, defaultValue: "user", input: false },
        disabledAt: { type: "date", required: false, input: false },
      },
      changeEmail: { enabled: true },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true, // onboarding starts at once; sending and inviting still require a verified email
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        await enqueue(db(), "email.transactional", {
          to: user.email,
          ...actionEmail({ subject: "Reset your Loopwise password", intro: `Hi ${user.name}, use the button below to choose a new password. The link works for one hour. If you did not ask for this, you can ignore it.`, label: "Choose a new password", url }),
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => {
        await enqueue(db(), "email.transactional", {
          to: user.email,
          ...actionEmail({ subject: "Confirm your email for Loopwise", intro: `Hi ${user.name}, confirm this address to invite your team and send campaigns. The link works for 24 hours.`, label: "Confirm email", url }),
        });
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
    rateLimit: {
      enabled: e.NODE_ENV === "production" && e.ALLOW_LOCAL_DRIVERS !== "true",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 300, max: 10 },
        "/sign-up/email": { window: 3600, max: 10 },
        "/request-password-reset": { window: 3600, max: 5 },
        "/send-verification-email": { window: 3600, max: 5 },
      },
    },
    advanced: { useSecureCookies: e.APP_URL.startsWith("https://"), cookiePrefix: "loopwise" },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const [user] = await db().select({ disabledAt: t.users.disabledAt }).from(t.users).where(eq(t.users.id, session.userId));
            if (user?.disabledAt) throw new APIError("FORBIDDEN", { message: "This account has been disabled. Contact support." });
          },
        },
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        const session = ctx.context.newSession;
        if (session && ctx.path === "/sign-in/email") {
          await audit(db(), { actorUserId: session.user.id, action: "auth.sign_in", ipAddress: session.session.ipAddress ?? null });
        }
      }),
    },
    plugins: [nextCookies()],
  });
}
let instance: ReturnType<typeof create> | undefined;
export const auth = () => (instance ??= create());
