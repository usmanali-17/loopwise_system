import { setUserDisabled } from "@/app/actions/admin";
import { Filters } from "@/components/app/filters";
import { Badge, Empty, PageHeader, Pagination, Panel, Table, TextLink } from "@/components/ui";
import { ActionButton } from "@/components/ui/form";
import { ROLES } from "@/lib/domain";
import { fmtDate } from "@/lib/format";
import { requireAdminPage } from "@/server/access";
import { listUsers } from "@/server/services/admin";

export const metadata = { title: "Users" };
export default async function Users({ searchParams }: PageProps<"/admin/users">) {
  const me = await requireAdminPage(), q = (await searchParams) as Record<string, string | undefined>, d = await listUsers({ q: q.q, page: Number(q.page) || 1 });
  return (<><PageHeader title="Users" description="People who sign in. Loyalty card customers are not listed here." /><Filters search="Name or email" /><Panel flush>{!d.rows.length ? <Empty title="No users found" /> : <><Table caption="Users" head={["User", "Businesses", "Joined", ""]}>{d.rows.map((u) => <tr key={u.id}><td><span className="flex flex-wrap items-center gap-2 font-medium">{u.name}{u.platformRole === "super_admin" && <Badge tone="warn">Admin</Badge>}{u.disabledAt && <Badge tone="bad">Disabled</Badge>}{!u.emailVerified && <Badge>Email not confirmed</Badge>}</span><p className="text-sm text-soft">{u.email}</p></td><td>{u.memberships.map((m) => <p key={m.id}><TextLink href={`/admin/businesses/${m.id}`}>{m.name}</TextLink> <span className="text-sm text-soft">{ROLES[m.role]?.name}</span></p>)}</td><td className="whitespace-nowrap">{fmtDate(u.createdAt, "UTC")}</td><td className="text-right">{u.id !== me.id && (u.disabledAt ? <ActionButton action={setUserDisabled} input={{ id: u.id, disabled: false }} success="User enabled">Enable</ActionButton> : <ActionButton variant="ghost" action={setUserDisabled} input={{ id: u.id, disabled: true }} success="User disabled" confirm={{ title: `Disable ${u.name}?`, body: "They are signed out everywhere and cannot sign in again until you enable them.", label: "Disable user" }}>Disable</ActionButton>)}</td></tr>)}</Table><Pagination {...d} href={(p) => `/admin/users?${new URLSearchParams({ ...(q.q && { q: q.q }), page: String(p) })}`} /></>}</Panel></>);
}
