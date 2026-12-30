import { LoyaltyCard } from "@/components/loyalty-card";
import { Empty, LinkButton, PageHeader, Panel, Status } from "@/components/ui";
import { num, pct } from "@/lib/format";
import { requirePage } from "@/server/access";
import { listPrograms } from "@/server/services/programs";

export const metadata = { title: "Loyalty programs" };
export default async function Programs() {
  const ctx = await requirePage("programs.view"), rows = await listPrograms(ctx), manage = ctx.permissions.has("programs.manage");
  return (<>
    <PageHeader title="Loyalty programs" description="Each program has its own card, reward and QR code.">{manage && <LinkButton href="/app/programs/new">New program</LinkButton>}</PageHeader>
    {!rows.length ? <Panel><Empty title="No programs yet" action={manage && <LinkButton href="/app/programs/new">Create a program</LinkButton>}>Set how many stamps earn a reward, then share the QR code.</Empty></Panel> :
      <ul className="space-y-5">{rows.map(({ program: p, members, visits30, rewards, redeemed }) => (
        <li key={p.id} className="grid gap-6 rounded-panel border border-line bg-paper p-5 sm:grid-cols-[17rem_1fr]">
          <LoyaltyCard design={{ ...p.design, description: "", fields: [] }} business={ctx.business.name} stamps={Math.min(3, p.stampsRequired)} required={p.stampsRequired} reward={p.rewardTitle} />
          <div className="flex min-w-0 flex-col"><div className="flex flex-wrap items-center gap-3"><h2 className="text-xl font-bold">{p.name}</h2><Status value={p.status} /></div><p className="mt-1 text-soft">{p.stampsRequired} stamps for: {p.rewardTitle}</p>
            <dl className="my-5 grid grid-cols-2 gap-4 sm:grid-cols-4">{([["Members", num(members)], ["Visits, 30 days", num(visits30)], ["Rewards earned", num(rewards)], ["Redeemed", pct(rewards ? redeemed / rewards : null)]]).map(([k, v]) => <div key={k}><dt className="text-sm text-soft">{k}</dt><dd className="text-lg font-bold">{v}</dd></div>)}</dl>
            <div className="mt-auto flex flex-wrap gap-2"><LinkButton size="sm" href={`/app/programs/${p.id}`}>Open</LinkButton>{p.status === "active" && <LinkButton size="sm" variant="outline" href={`/app/programs/${p.id}/qr`}>QR code</LinkButton>}{manage && p.status !== "archived" && <LinkButton size="sm" variant="outline" href={`/app/programs/${p.id}/edit`}>Edit</LinkButton>}</div></div>
        </li>))}</ul>}
  </>);
}
