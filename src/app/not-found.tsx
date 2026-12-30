import { Logo } from "@/components/brand";
import { LinkButton } from "@/components/ui";
export default function NotFound() {
  return <main className="mx-auto flex min-h-dvh max-w-lg flex-col items-start justify-center px-5"><Logo className="mb-10" /><h1 className="display text-4xl">This page is not here</h1><p className="mt-4 text-soft">The link may be old, or you may not have access to it.</p><LinkButton href="/" className="mt-8">Go to the home page</LinkButton></main>;
}
