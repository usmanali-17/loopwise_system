import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/forms";
import { TextLink } from "@/components/ui";
import { getSession } from "@/server/access";

export const metadata: Metadata = { title: "Sign in" };
export default async function Login({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  // Same-site paths only, so this cannot send anyone elsewhere.
  const target = typeof next === "string" && /^\/[a-z]/.test(next) ? next : "/app";
  if (await getSession()) redirect(target);
  return (<><h1 className="mb-6 text-3xl font-bold tracking-tight">Sign in</h1><LoginForm next={target} /><p className="mt-6 text-soft">New to Loopwise? <TextLink href="/register">Create an account</TextLink></p></>);
}
