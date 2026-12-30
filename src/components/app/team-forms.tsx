"use client";
import { useState } from "react";
import { inviteMember, updateMember } from "@/app/actions/merchant";
import { Input, Select } from "@/components/ui";
import { Check, Dialog, Field, FieldError, Form, Submit } from "@/components/ui/form";
import { PERMISSIONS, ROLES, type Permission } from "@/lib/domain";

type Branch = { id: string; name: string };
function RoleFields({ role, setRole, branches, selected = [], prefix = "", mine }: { role: string; setRole: (r: string) => void; branches: Branch[]; selected?: string[]; prefix?: string; mine: string }) {
  const options = Object.entries(ROLES).filter(([k, r]) => k !== "owner" && r.rank < ROLES[mine]!.rank);
  return (<>
    <Field label="Role" name={`${prefix}roleKey`} hint={ROLES[role]?.description}><Select value={role} onChange={(e) => setRole(e.target.value)}>{options.map(([k, r]) => <option key={k} value={k}>{r.name}</option>)}</Select></Field>
    {(role === "staff" || role === "branch_manager") && <fieldset><legend className="mb-2 text-[15px] font-medium">Branches</legend><div className="space-y-2.5">{branches.map((b) => <Check key={b.id} name="branchIds[]" value={b.id} label={b.name} defaultChecked={selected.includes(b.id) || branches.length === 1} />)}</div><FieldError name={`${prefix}branchIds`} /></fieldset>}
  </>);
}
export function InviteDialog({ branches, mine }: { branches: Branch[]; mine: string }) {
  const [role, setRole] = useState("staff");
  return <Dialog variant="primary" trigger="Invite someone" title="Invite someone">{(close) => <Form action={inviteMember} build={(v) => ({ ...v, roleKey: role })} onSuccess={close} success="Invitation sent"><Field label="Email"><Input name="email" type="email" autoComplete="off" /></Field><RoleFields role={role} setRole={setRole} branches={branches} mine={mine} /><Submit busy="Sending…">Send invitation</Submit></Form>}</Dialog>;
}
export function MemberDialog({ member, branches, mine, granted }: { member: { id: string; name: string; roleKey: string; branches: Branch[]; overrides: Partial<Record<Permission, boolean>> }; branches: Branch[]; mine: string; granted: Permission[] }) {
  const [role, setRole] = useState(member.roleKey), base = ROLES[role]!.permissions;
  return <Dialog size="sm" trigger="Change access" title={`${member.name}'s access`}>{(close) => <Form action={updateMember} onSuccess={close} success="Access updated" build={(v) => ({ id: member.id, member: { roleKey: role, branchIds: v.branchIds ?? [], overrides: Object.fromEntries(granted.map((k) => [k, (v.perms as string[]).includes(k)])) } })}>
    <RoleFields prefix="member." role={role} setRole={setRole} branches={branches} selected={member.branches.map((b) => b.id)} mine={mine} />
    <details className="rounded-panel border border-line p-4"><summary className="font-medium">Fine-tune permissions</summary><div key={role} className="mt-4 space-y-2.5">{granted.map((k) => <Check key={k} name="perms[]" value={k} label={PERMISSIONS[k]} defaultChecked={(role === member.roleKey ? member.overrides[k] : undefined) ?? base.includes(k)} />)}</div></details>
    <Submit>Save access</Submit></Form>}</Dialog>;
}
