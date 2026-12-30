"use client";
import { saveBranchAction } from "@/app/actions/merchant";
import { Input, Select } from "@/components/ui";
import { Dialog, Field, Form, Submit } from "@/components/ui/form";
import { COUNTRIES } from "@/lib/domain";
type B = { id: string; name: string; address: string | null; city: string; country: string; phone: string | null };
export const BranchDialog = ({ branch, country, city }: { branch?: B; country: string; city?: string }) => (
  <Dialog variant={branch ? "outline" : "primary"} size={branch ? "sm" : "md"} trigger={branch ? "Edit" : "Add branch"} title={branch ? `Edit ${branch.name}` : "Add a branch"}>{(close) => <Form action={saveBranchAction} extra={{ id: branch?.id ?? null }} onSuccess={close} success={branch ? "Branch saved" : "Branch added"}>
    <Field label="Name"><Input name="name" defaultValue={branch?.name} placeholder="DHA Phase 5" /></Field><Field label="Address" optional><Input name="address" defaultValue={branch?.address ?? ""} /></Field>
    <div className="grid gap-5 sm:grid-cols-2"><Field label="City"><Input name="city" defaultValue={branch?.city ?? city} /></Field><Field label="Country"><Select name="country" defaultValue={branch?.country ?? country}>{COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</Select></Field></div>
    <Field label="Phone" optional><Input name="phone" type="tel" defaultValue={branch?.phone ?? ""} /></Field><Submit>{branch ? "Save branch" : "Add branch"}</Submit></Form>}</Dialog>
);
