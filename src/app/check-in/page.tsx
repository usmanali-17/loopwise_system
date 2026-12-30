import Link from "next/link";
import { SignOutButton } from "@/components/auth/forms";
import { Mark } from "@/components/brand";
import { Empty } from "@/components/ui";
import { requirePage } from "@/server/access";
import { myBranches } from "@/server/services/branches";
import { CheckIn } from "./check-in";

export const metadata = { title: "Check-in" };
export default async function CheckInPage() {
  const ctx = await requirePage("checkin.perform");
  const branches = await myBranches(ctx), link = "py-2 text-[15px] font-medium text-white/80 hover:text-white";
  return (
    <div className="min-h-dvh bg-mist">
      <header className="on-dark bg-bottle text-white"><div className="mx-auto flex h-16 max-w-xl items-center gap-3 px-4"><Mark /><h1 className="min-w-0 flex-1 truncate font-semibold">{ctx.business.name}</h1>{ctx.permissions.has("overview.view") ? <Link href="/app" className={link}>Dashboard</Link> : <SignOutButton className={link} />}</div></header>
      <main className="mx-auto max-w-xl px-4 py-5">{branches.length ? <CheckIn business={ctx.business.name} branches={branches} canRedeem={ctx.permissions.has("rewards.redeem")} tz={ctx.business.timezone} /> : <Empty title="No branch assigned">Ask your manager to assign you to a branch, then reload this page.</Empty>}</main>
    </div>
  );
}
