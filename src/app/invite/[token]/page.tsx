import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { Logo } from "@/components/brand";
import { LoginForm, RegisterForm, SignOutButton } from "@/components/auth/forms";
import { buttonClass, LinkButton } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { acceptInvitation } from "@/app/actions/account";
import { ROLES } from "@/lib/domain";
import { getSession } from "@/server/access";
import { db, t } from "@/server/db";
import { getInvite } from "@/server/services/team";

export const metadata: Metadata = { title: "Join your team", robots: { index: false } };
export default async function Invite({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const [found, session] = await Promise.all([getInvite(token), getSession()]);
  let body;
  if (!found) body = (<><h1 className="text-3xl font-bold tracking-tight">This invitation is no longer valid</h1><p className="mt-2 mb-6 text-soft">It may have expired, been withdrawn or been used. Ask whoever invited you to send a new one.</p><LinkButton href="/login">Go to sign in</LinkButton></>);
  else {
    const { email, roleKey } = found.invite, here = `/invite/${token}`;
    const [account] = await db().select({ id: t.users.id }).from(t.users).where(eq(t.users.email, email));
    body = (<>
      <h1 className="text-3xl font-bold tracking-tight">Join {found.business.name}</h1>
      <p className="mt-2 mb-6 text-soft">You are invited as {ROLES[roleKey]!.name.toLowerCase()}, using {email}.</p>
      {!session ? (account ? <LoginForm next={here} /> : <RegisterForm email={email} next={here} />)
        : session.user.email === email ? <ActionButton action={acceptInvitation} input={{ token }} size="md" variant="primary" redirectTo="/app">Accept invitation</ActionButton>
        : <><p className="mb-4">You are signed in as {session.user.email}. Sign out, then open this link again.</p><SignOutButton className={buttonClass({ variant: "outline" })} /></>}
    </>);
  }
  return <main className="mx-auto max-w-md px-5 py-10"><Logo className="mb-12" />{body}</main>;
}
