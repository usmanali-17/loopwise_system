import type { Metadata } from "next";
import { ForgotForm } from "@/components/auth/forms";
import { TextLink } from "@/components/ui";

export const metadata: Metadata = { title: "Reset your password" };
export default function Forgot() {
  return (<><h1 className="text-3xl font-bold tracking-tight">Reset your password</h1><p className="mt-2 mb-6 text-soft">We will email you a link that works for one hour.</p><ForgotForm /><p className="mt-6"><TextLink href="/login">Back to sign in</TextLink></p></>);
}
