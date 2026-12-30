import type { Metadata } from "next";
import { ResetForm } from "@/components/auth/forms";
import { LinkButton } from "@/components/ui";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };
export default async function Reset({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  if (typeof token !== "string") return (<><h1 className="text-3xl font-bold tracking-tight">This link does not work</h1><p className="mt-2 mb-6 text-soft">It may have expired or been used already.</p><LinkButton href="/forgot-password">Send a new link</LinkButton></>);
  return (<><h1 className="mb-6 text-3xl font-bold tracking-tight">Choose a new password</h1><ResetForm token={token} /></>);
}
