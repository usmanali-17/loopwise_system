import { setLeadStatus } from "@/app/actions/admin";
import { Empty, PageHeader, Panel, Status } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { fmtDateTime } from "@/lib/format";
import { requireAdminPage } from "@/server/access";
import { listLeads } from "@/server/services/admin";

export const metadata = { title: "Enquiries" };
export default async function Leads() {
  await requireAdminPage();
  const rows = await listLeads();
  return (<><PageHeader title="Enquiries" description="Demo requests and messages from the website." /><Panel flush>{!rows.length ? <Empty title="No enquiries yet" /> : <ul className="divide-y divide-line">{rows.map((l) => <li key={l.id} className="flex flex-wrap items-start justify-between gap-4 p-5"><div className="min-w-0 max-w-2xl"><p className="flex flex-wrap items-center gap-2 font-semibold">{l.name}, {l.company}<Status value={l.status} /></p><p className="text-soft">{l.kind === "demo" ? "Demo request" : "Message"}, {fmtDateTime(l.createdAt, "Asia/Karachi")}</p><p className="mt-2"><a className="font-medium text-leaf hover:underline" href={`mailto:${l.email}`}>{l.email}</a>{l.phone && <>, <a className="font-medium text-leaf hover:underline" href={`tel:${l.phone}`}>{l.phone}</a></>}</p>{(l.category || l.locations) && <p className="text-soft">{[l.category, l.locations && `${l.locations} locations`].filter(Boolean).join(", ")}</p>}{l.message && <p className="mt-2 break-words whitespace-pre-line">{l.message}</p>}</div><div className="flex gap-2">{l.status === "new" && <ActionButton action={setLeadStatus} input={{ id: l.id, status: "contacted" }}>Mark contacted</ActionButton>}{l.status !== "closed" ? <ActionButton variant="ghost" action={setLeadStatus} input={{ id: l.id, status: "closed" }}>Close</ActionButton> : <ActionButton variant="ghost" action={setLeadStatus} input={{ id: l.id, status: "new" }}>Reopen</ActionButton>}</div></li>)}</ul>}</Panel></>);
}
