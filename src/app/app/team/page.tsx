import { revokeInvite, setMemberActive } from "@/app/actions/merchant";
import { InviteDialog, MemberDialog } from "@/components/app/team-forms";
import { PageHeader, Panel, Status, Table } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { describeActivity } from "@/lib/activity";
import { ROLES } from "@/lib/domain";
import { fmtDate, fmtDateTime, num } from "@/lib/format";
import { requirePage } from "@/server/access";
import { myBranches } from "@/server/services/branches";
import { listTeam, staffActivity } from "@/server/services/team";

export const metadata = { title: "Team" };
export default async function Team() {
  const ctx = await requirePage("team.view"), [{ members, invites }, log, branches] = await Promise.all([listTeam(ctx), staffActivity(ctx), myBranches(ctx)]), manage = ctx.permissions.has("team.manage"), tz = ctx.business.timezone, rank = ROLES[ctx.roleKey]?.rank ?? 0;
  return (<>
    <PageHeader title="Team" description="Staff only see Check-in. Managers see their own branches.">{manage && <InviteDialog branches={branches} mine={ctx.roleKey} />}</PageHeader>
    <Panel flush title="Members"><Table caption="Team members" head={["Name", "Role", "Branches", ["Visits, 30 days", "right"], ["Redemptions, 30 days", "right"], ""]}>{members.map((m) => <tr key={m.id}><td><p className="font-medium">{m.name}{m.userId === ctx.userId && " (you)"}</p><p className="text-sm text-soft">{m.email}</p></td><td><span className="flex items-center gap-2 whitespace-nowrap">{ROLES[m.roleKey]!.name}{m.status !== "active" && <Status value={m.status} />}</span>{Object.keys(m.overrides).length > 0 && <p className="text-sm text-soft">Custom permissions</p>}</td><td>{m.roleKey === "owner" || m.roleKey === "administrator" ? "All" : m.branches.map((b) => b.name).join(", ") || "None"}</td><td className="tnum text-right">{num(m.visits30)}</td><td className="tnum text-right">{num(m.redemptions30)}</td><td>{manage && m.userId !== ctx.userId && ROLES[m.roleKey]!.rank < rank && <span className="flex justify-end gap-1">{m.status === "active" ? <><MemberDialog member={m} branches={branches} mine={ctx.roleKey} granted={[...ctx.permissions]} /><ActionButton variant="ghost" action={setMemberActive} input={{ id: m.id, active: false }} success="Access removed" confirm={{ title: `Remove ${m.name}'s access?`, body: "They are locked out at once. Their past activity is kept.", label: "Remove access" }}>Remove</ActionButton></> : <ActionButton action={setMemberActive} input={{ id: m.id, active: true }} success="Access restored">Restore</ActionButton>}</span>}</td></tr>)}</Table></Panel>
    {invites.length > 0 && <Panel flush title="Waiting to join" className="mt-6"><Table caption="Invitations" head={["Email", "Role", "Expires", ""]}>{invites.map((i) => <tr key={i.id}><td>{i.email}</td><td>{ROLES[i.roleKey]!.name}</td><td>{fmtDate(i.expiresAt, tz)}</td><td className="text-right">{manage && <ActionButton variant="ghost" action={revokeInvite} input={{ id: i.id }} success="Invitation withdrawn">Withdraw</ActionButton>}</td></tr>)}</Table></Panel>}
    <Panel flush title="Activity log" className="mt-6">{log.length ? <Table caption="Activity log" head={["When", "Who", "What", "Branch"]}>{log.map((l) => <tr key={l.id}><td className="whitespace-nowrap">{fmtDateTime(l.createdAt, tz)}</td><td>{l.actorType === "customer" ? "Customer" : l.actorType === "support" ? "Loopwise support" : l.actorType === "system" ? "System" : (l.actor ?? "Former member")}</td><td>{describeActivity(l.action, l.metadata)}</td><td>{l.branch ?? "–"}</td></tr>)}</Table> : <p className="px-5 py-10 text-center text-soft">Nothing yet.</p>}</Panel>
  </>);
}
