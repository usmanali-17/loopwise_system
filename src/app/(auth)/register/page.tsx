import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegisterForm } from "@/components/auth/forms";
import { TextLink } from "@/components/ui";
import { getSession } from "@/server/access";

export const metadata: Metadata = { title: "Create your account" };
export default async function Register() {
  if (await getSession()) redirect("/app");
  return (<><h1 className="text-3xl font-bold tracking-tight">Create your account</h1><p className="mt-2 mb-6 text-soft">Then set up your business and first loyalty card. No card payment needed.</p><RegisterForm next="/onboarding" /><p className="mt-6 text-soft">Already registered? <TextLink href="/login">Sign in</TextLink></p></>);
}
