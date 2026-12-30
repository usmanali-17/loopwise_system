import { notFound } from "next/navigation";
import { changeProgramStatus } from "@/app/actions/merchant";
import { LoyaltyCard } from "@/components/loyalty-card";
import { Stats } from "@/components/app/stats";
import { Dl, LinkButton, Notice, PageHeader, Panel, Status } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { num, pct, plural } from "@/lib/format";
import { requirePage } from "@/server/access";
import { listBranches } from "@/server/services/branches";
import { getProgram, listPrograms } from "@/server/services/programs";
import { appleConfig } from "@/server/wallet/apple";
import { googleConfig } from "@/server/wallet/google";

export const metadata = { title: "Program" };
export default async function Program({ params }: PageProps<"/app/programs/[id]">) {
  const ctx = await requirePage("programs.view"), p = await getProgram(ctx, (await params).id);
  if (!p) notFound();
  const [rows, branches] = await Promise.all([listPrograms(ctx), listBranches(ctx)]), s = rows.find((r) => r.program.id === p.id)!, manage = ctx.permissions.has("programs.manage");
  const wait = p.minMinutesBetweenVisits, wallets = [appleConfig() && "Apple Wallet", googleConfig() && "Google Wallet"].filter(Boolean);
  return (<>
    <PageHeader back={{ href: "/app/programs", label: "programs" }} title={<span className="flex flex-wrap items-center gap-3">{p.name}<Status value={p.status} /></span>} description={p.description}>
      {p.status === "active" && <LinkButton variant="accent" href={`/app/programs/${p.id}/qr`}>QR code</LinkButton>}
      {manage && p.status !== "archived" && <><LinkButton variant="outline" href={`/app/programs/${p.id}/edit`}>Edit</LinkButton>
        {p.status === "active" ? <ActionButton size="md" action={changeProgramStatus} input={{ id: p.id, status: "paused" }} confirm={{ title: "Pause this program?", body: "New customers cannot join and stamps stop. Rewards already earned can still be redeemed. You can resume at any time.", label: "Pause program" }} success="Program paused">Pause</ActionButton> : <ActionButton size="md" variant="primary" action={changeProgramStatus} input={{ id: p.id, status: "active" }} success="Program is live">{p.status === "draft" ? "Activate" : "Resume"}</ActionButton>}
        <ActionButton size="md" variant="ghost" action={changeProgramStatus} input={{ id: p.id, status: "archived" }} confirm={{ title: "Archive this program?", body: "Cards stop working for good, and wallet cards are marked as expired. History stays in your reports. This cannot be undone.", label: "Archive program" }} success="Program archived">Archive</ActionButton></>}
    </PageHeader>
    {p.status === "draft" && <div className="mb-6"><Notice>This is a draft. Activate it to get the QR code and let customers join.</Notice></div>}
    <Stats className="mb-6" items={[{ label: "Members", value: num(s.members) }, { label: "Visits, last 30 days", value: num(s.visits30) }, { label: "Rewards earned", value: num(s.rewards) }, { label: "Rewards redeemed", value: pct(s.rewards ? s.redeemed / s.rewards : null), hint: `${num(s.redeemed)} so far` }]} />
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_22rem]">
      <Panel title="How it works"><Dl items={[
        ["Earns a stamp", p.type === "purchase" ? "A qualifying purchase" : "A visit"], ["Stamps needed", p.stampsRequired], ["Reward", p.rewardTitle], ...(p.rewardDescription ? [["Details", p.rewardDescription] as [string, string]] : []), ...(p.rewardEligibility ? [["Who can use it", p.rewardEligibility] as [string, string]] : []),
        ["Reward expiry", p.rewardExpiryDays ? plural(p.rewardExpiryDays, "day") : "Never"], ["Stamp expiry", p.stampExpiryDays ? `${plural(p.stampExpiryDays, "day")} after the last visit` : "Never"], ["Limits", `${wait ? `${wait >= 60 ? plural(wait / 60, "hour") : plural(wait, "minute")} between visits, ` : ""}${plural(p.maxVisitsPerDay, "visit")} a day, ${plural(p.maxStampsPerVisit, "stamp")} a visit`],
        ["Branches", p.allBranches ? "All branches" : branches.filter((b) => p.branchIds.includes(b.branch.id)).map((b) => b.branch.name).join(", ")], ["Card formats", ["Web card", ...wallets].join(", ")], ...(p.terms ? [["Terms", <span key="t" className="whitespace-pre-line">{p.terms}</span>] as [string, React.ReactNode]] : []),
      ]} /></Panel>
      <LoyaltyCard design={p.design} business={ctx.business.name} stamps={Math.min(3, p.stampsRequired)} required={p.stampsRequired} reward={p.rewardTitle} member="Ayesha" />
    </div>
  </>);
}
