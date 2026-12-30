"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { authClient } from "@/lib/auth-client";
import { zEmail } from "@/lib/validation";
import { Input } from "@/components/ui";
import { Field, Form, Submit } from "@/components/ui/form";

const fail = (error: string, fields?: Record<string, string>): ActionResult<null> => ({ ok: false, error, fields });
const ok: ActionResult<null> = { ok: true, data: null };
const explain = (e: { status?: number; message?: string }) => (e.status === 429 ? "Too many attempts. Wait a few minutes and try again." : e.status && e.status < 500 ? (e.message ?? "That did not work.") : "We could not reach the server. Try again.");

export function LoginForm({ next }: { next: string }) {
  const router = useRouter();
  return (
    <Form action={async (v: { email: string; password: string }) => {
      const { error } = await authClient.signIn.email(v);
      return error ? fail(error.status === 401 ? "That email and password do not match." : explain(error)) : ok;
    }} onSuccess={() => { router.replace(next); router.refresh(); }} redirectTo={next}>
      <Field label="Email"><Input name="email" type="email" autoComplete="email" autoFocus required /></Field>
      <Field label="Password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
      <p className="text-[15px]"><Link href="/forgot-password" className="font-medium text-leaf underline-offset-4 hover:underline">Forgot your password?</Link></p>
      <Submit className="w-full" busy="Signing in…">Sign in</Submit>
    </Form>
  );
}
export function RegisterForm({ email, next }: { email?: string; next: string }) {
  return (
    <Form action={async (v: { name: string; email: string; phone: string; password: string }) => {
      const fields: Record<string, string> = {};
      if (!v.name.trim()) fields.name = "Enter your full name.";
      if (!zEmail.safeParse(v.email).success) fields.email = "Enter a valid email address.";
      if (v.phone.replace(/\D/g, "").length < 7) fields.phone = "Enter a valid phone number.";
      if (v.password.length < 10) fields.password = "Use at least 10 characters.";
      if (Object.keys(fields).length) return fail("Check the highlighted fields.", fields);
      const { error } = await authClient.signUp.email({ ...v, callbackURL: "/app" } as Parameters<typeof authClient.signUp.email>[0]);
      return error ? fail(error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ? "That email already has an account. Sign in instead." : explain(error)) : ok;
    }} redirectTo={next}>
      <Field label="Full name"><Input name="name" autoComplete="name" autoFocus /></Field>
      <Field label="Email"><Input name="email" type="email" autoComplete="email" defaultValue={email} readOnly={!!email} /></Field>
      <Field label="Phone number"><Input name="phone" type="tel" autoComplete="tel" placeholder="0300 1234567" /></Field>
      <Field label="Password" hint="At least 10 characters."><Input name="password" type="password" autoComplete="new-password" /></Field>
      <Submit className="w-full" busy="Creating your account…">Create account</Submit>
      <p className="text-sm text-soft">By creating an account you accept the <Link className="underline" href="/terms">terms</Link> and <Link className="underline" href="/privacy">privacy policy</Link>.</p>
    </Form>
  );
}
export function ForgotForm() {
  return (
    <Form success="If that address has an account, a reset link is on its way." action={async (v: { email: string }) => {
      if (!zEmail.safeParse(v.email).success) return fail("Check the highlighted fields.", { email: "Enter a valid email address." });
      const { error } = await authClient.requestPasswordReset({ email: v.email, redirectTo: "/reset-password" });
      return error ? fail(explain(error)) : ok;
    }}>
      <Field label="Email"><Input name="email" type="email" autoComplete="email" autoFocus /></Field>
      <Submit className="w-full" busy="Sending…">Send reset link</Submit>
    </Form>
  );
}
export function ResetForm({ token }: { token: string }) {
  return (
    <Form success="Password changed. Sign in with the new one." redirectTo="/login" action={async (v: { password: string }) => {
      if (v.password.length < 10) return fail("Check the highlighted fields.", { password: "Use at least 10 characters." });
      const { error } = await authClient.resetPassword({ newPassword: v.password, token });
      return error ? fail("This link has expired or was already used. Ask for a new one.") : ok;
    }}>
      <Field label="New password" hint="At least 10 characters. You will be signed out on other devices."><Input name="password" type="password" autoComplete="new-password" autoFocus /></Field>
      <Submit className="w-full">Save new password</Submit>
    </Form>
  );
}
export function SignOutButton({ className, children = "Sign out" }: { className?: string; children?: React.ReactNode }) {
  const router = useRouter();
  return <button type="button" className={className} onClick={() => authClient.signOut().then(() => { router.replace("/login"); router.refresh(); })}>{children}</button>;
}
