import Link from "next/link";
import { Logo } from "@/components/brand";
import { ProductCardDemo } from "@/components/auth/demo-card";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_minmax(24rem,42%)]">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" aria-label="Loopwise home" className="self-start"><Logo /></Link>
        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</main>
      </div>
      <aside className="on-dark hidden flex-col justify-center gap-10 bg-bottle px-12 text-white lg:flex">
        <ProductCardDemo />
        <p className="display max-w-md text-3xl">Turn every visit into a reason to return.</p>
      </aside>
    </div>
  );
}
