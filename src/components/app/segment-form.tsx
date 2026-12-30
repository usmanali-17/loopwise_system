"use client";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { saveCustomSegment } from "@/app/actions/merchant";
import { Button, Input, Select } from "@/components/ui";
import { Field, FieldError, Form, Submit } from "@/components/ui/form";
import { SEGMENT_FIELDS, SEGMENT_OPS, type SegmentCondition, type SegmentField, type SegmentOp, type SegmentRules } from "@/lib/domain";

export function SegmentForm({ id, initial, onDone }: { id: string | null; initial?: { name: string; description: string | null; rules: SegmentRules }; onDone?: () => void }) {
  const [rules, setRules] = useState<SegmentCondition[]>(initial?.rules.conditions ?? [{ field: "visits_total", op: "gte", value: 5 }]);
  const upd = (i: number, patch: Partial<SegmentCondition>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Form action={saveCustomSegment} success="Segment saved" onSuccess={onDone} build={(v) => ({ id, segment: { name: v.name, description: v.description, rules: { match: v.match, conditions: rules } } })}>
      <Field label="Name" name="segment.name"><Input name="name" defaultValue={initial?.name} placeholder="Weekend regulars" /></Field>
      <Field label="Description" name="segment.description" optional><Input name="description" defaultValue={initial?.description ?? ""} /></Field>
      <Field label="Customers must match"><Select name="match" defaultValue={initial?.rules.match ?? "all"}><option value="all">Every rule</option><option value="any">At least one rule</option></Select></Field>
      <div className="space-y-3">{rules.map((r, i) => <div key={i} className="rounded-panel bg-mist p-3"><Select aria-label={`Rule ${i + 1}: what to look at`} value={r.field} onChange={(e) => upd(i, { field: e.target.value as SegmentField })}>{Object.entries(SEGMENT_FIELDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><div className="mt-2 flex gap-2"><Select aria-label="Comparison" value={r.op} onChange={(e) => upd(i, { op: e.target.value as SegmentOp })}>{Object.entries(SEGMENT_OPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Input aria-label="Number" type="number" min={0} value={r.value} onChange={(e) => upd(i, { value: Number(e.target.value) })} className="w-28" /><Button variant="ghost" aria-label={`Remove rule ${i + 1}`} className="w-11 px-0" disabled={rules.length === 1} onClick={() => setRules(rules.filter((_, j) => j !== i))}><X aria-hidden className="size-4" /></Button></div></div>)}</div>
      <FieldError name="segment.rules.conditions" />
      <div className="flex justify-between gap-2"><Button variant="outline" disabled={rules.length >= 8} onClick={() => setRules([...rules, { field: "days_since_visit", op: "lte", value: 30 }])}><Plus aria-hidden className="size-4" />Add a rule</Button><Submit>Save segment</Submit></div>
    </Form>
  );
}
