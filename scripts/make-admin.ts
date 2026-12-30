/** Grants platform administration to an existing, verified account: npm run admin:grant -- someone@example.com */
import { eq } from "drizzle-orm";
import { audit } from "../src/server/audit";
import { db, pool, t } from "../src/server/db";

const email = process.argv[2]?.toLowerCase();
const [user] = email ? await db().select().from(t.users).where(eq(t.users.email, email)) : [];
const [member] = user ? await db().select().from(t.businessMembers).where(eq(t.businessMembers.userId, user.id)) : [];
if (!user) console.error("No account with that email. Register it first, then run this again."), (process.exitCode = 1);
else if (!user.emailVerified) console.error("Confirm the email address first."), (process.exitCode = 1);
else if (member) console.error("This account belongs to a business. Use a separate account for platform administration."), (process.exitCode = 1);
else {
  await db().update(t.users).set({ platformRole: "super_admin" }).where(eq(t.users.id, user.id));
  await audit(db(), { actorType: "system", action: "admin.granted", entityType: "user", entityId: user.id });
  console.log(`${email} is now a platform administrator.`);
}
await pool().end();
