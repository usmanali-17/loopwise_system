import { notFound } from "next/navigation";
import { deleteAutomation, setAutomationActive } from "@/app/actions/merchant";
import { AutomationForm } from "@/components/app/campaign-form";
import { PageHeader, Panel, Status, Table, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { fmtDateTime } from "@/lib/format";
import { requirePage } from "@/server/access";
import { messageOptions } from "@/server/message-options";
import { getAutomation } from "@/server/services/campaigns";

export const metadata = { title: "Automation" };
export default async function Automation({ params }: PageProps<"/app/automations/[id]">) {
  const ctx = await requirePage("campaigns.view"), d = await getAutomation(ctx, (await params).id);
  if (!d) notFound();
  const { automation: a } = d, on = a.status === "active", manage = ctx.permissions.has("campaigns.manage"), tz = ctx.business.timezone;
  return (<>
    <PageHeader back={{ href: "/app/automations", label: "automations" }} title={<span className="flex flex-wrap items-center gap-3">{a.name}<Status value={a.status} /></span>}>{manage && <><ActionButton size="md" variant={on ? "outline" : "primary"} action={setAutomationActive} input={{ id: a.id, active: !on }} success={on ? "Paused" : "Switched on"}>{on ? "Pause" : "Switch on"}</ActionButton><ActionButton size="md" variant="ghost" action={deleteAutomation} input={{ id: a.id }} redirectTo="/app/automations" success="Automation deleted" confirm={{ title: `Delete ${a.name}?`, body: "Its history is deleted too. Messages already sent are not affected.", label: "Delete automation" }}>Delete</ActionButton></>}</PageHeader>
    <Panel title="Recent runs" flush className="mb-6">{d.executions.length ? <Table caption="Recent runs" head={["Customer", "Result", "Due"]}>{d.executions.map((e) => <tr key={e.id}><td><TextLink href={`/app/customers/${e.customerId}`}>{e.customer}</TextLink></td><td><Status value={e.status} />{e.detail && <p className="mt-1 text-sm text-soft">{e.detail}</p>}</td><td className="whitespace-nowrap">{fmtDateTime(e.runAt, tz)}</td></tr>)}</Table> : <p className="px-5 py-10 text-center text-soft">{on ? "Nothing has triggered this yet." : "Switch it on to start."}</p>}</Panel>
    {manage && <AutomationForm id={a.id} options={await messageOptions(ctx)} initial={a} />}
  </>);
}
