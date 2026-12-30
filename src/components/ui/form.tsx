"use client";
import { useRouter } from "next/navigation";
import { createContext, useContext, useId, useRef, useState, useTransition, type ComponentProps, type FormEvent, type ReactElement, type ReactNode, cloneElement } from "react";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/format";
import { Button, buttonClass, type ButtonStyle } from ".";
import { toast } from "./toast";

type Values = Record<string, unknown>;
const Ctx = createContext<{ errors: Record<string, string>; pending: boolean }>({ errors: {}, pending: false });

/** name="x[]" collects an array; name="json:x" carries a JSON value from a rich control. */
export function readForm(form: HTMLFormElement): Values {
  const out: Values = {};
  for (const el of form.querySelectorAll<HTMLInputElement>('input[type="checkbox"][name$="[]"]')) out[el.name.slice(0, -2)] ??= [];
  for (const [k, v] of new FormData(form)) {
    if (k.startsWith("json:")) out[k.slice(5)] = JSON.parse(String(v));
    else if (k.endsWith("[]")) ((out[k.slice(0, -2)] ??= []) as unknown[]).push(v);
    else out[k] = v;
  }
  return out;
}

export function Form<I, R>({ action, extra, build, onSuccess, redirectTo, success, children, className, ...rest }: {
  action: (input: I) => Promise<ActionResult<R>>; extra?: Values; build?: (v: Values) => unknown; onSuccess?: (data: R) => void; redirectTo?: string | ((data: R) => string); success?: string; children: ReactNode;
} & Omit<ComponentProps<"form">, "action" | "onSubmit">) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter(), ref = useRef<HTMLFormElement>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending) return;
    const v = { ...readForm(e.currentTarget), ...extra };
    start(async () => {
      const res = await action((build ? build(v) : v) as I).catch((): ActionResult<R> => ({ ok: false, error: "We could not reach the server. Check your connection and try again." }));
      setErrors(res.ok ? {} : (res.fields ?? {}));
      setMessage(res.ok ? null : res.error);
      if (!res.ok) { requestAnimationFrame(() => (ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? ref.current?.querySelector<HTMLElement>("[data-form-error]"))?.focus()); return; }
      if (success) toast(success);
      onSuccess?.(res.data);
      if (redirectTo) router.push(typeof redirectTo === "function" ? redirectTo(res.data) : redirectTo); else router.refresh();
    });
  };
  return (
    <Ctx value={{ errors, pending }}>
      <form ref={ref} noValidate onSubmit={submit} className={cn("space-y-5", className)} {...rest}>
        {message && <p data-form-error tabIndex={-1} role="alert" className="rounded-control bg-danger-tint px-3.5 py-2.5 text-[15px] text-danger">{message}</p>}
        {children}
      </form>
    </Ctx>
  );
}
/** Labels its control and shows that control's error beside it. */
export function Field({ label, hint, name, optional, children, className }: { label: ReactNode; hint?: ReactNode; name?: string; optional?: boolean; children: ReactElement<{ id?: string; name?: string; "aria-describedby"?: string; "aria-invalid"?: boolean }>; className?: string }) {
  const id = useId(), { errors } = useContext(Ctx);
  const error = errors[name ?? children.props.name ?? ""];
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[15px] font-medium">{label}{optional && <span className="font-normal text-soft"> (optional)</span>}</label>
      {cloneElement(children, { id, "aria-describedby": error ? `${id}-e` : hint ? `${id}-h` : undefined, "aria-invalid": error ? true : undefined })}
      {error ? <p id={`${id}-e`} className="mt-1.5 text-sm text-danger">{error}</p> : hint && <p id={`${id}-h`} className="mt-1.5 text-sm text-soft">{hint}</p>}
    </div>
  );
}
export function FieldError({ name }: { name: string }) {
  const { errors } = useContext(Ctx);
  return errors[name] ? <p className="mt-1.5 text-sm text-danger" role="alert">{errors[name]}</p> : null;
}
export const Check = ({ label, hint, className, ...p }: { label: ReactNode; hint?: ReactNode } & ComponentProps<"input">) => (
  <label className={cn("flex cursor-pointer items-start gap-3 text-[15px]", className)}><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-leaf" {...p} /><span>{label}{hint && <span className="block text-sm text-soft">{hint}</span>}</span></label>
);
export function Submit({ children, busy = "Saving…", disabled, ...p }: { busy?: string } & ComponentProps<"button"> & ButtonStyle) {
  const { pending } = useContext(Ctx);
  return <Button type="submit" disabled={pending || disabled} {...p}>{pending ? busy : children}</Button>;
}

const DialogBody = ({ children, close }: { children: ReactNode | ((close: () => void) => ReactNode); close: () => void }) => <>{typeof children === "function" ? children(close) : children}</>;
export function Dialog({ trigger, title, children, variant = "outline", size, triggerClassName }: { trigger: ReactNode; title: string; children: ReactNode | ((close: () => void) => ReactNode); triggerClassName?: string } & ButtonStyle) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  const [open, setOpen] = useState(false);
  const close = () => ref.current?.close();
  return (
    <>
      <button type="button" className={buttonClass({ variant, size }, triggerClassName)} onClick={() => { setOpen(true); ref.current?.showModal(); }}>{trigger}</button>
      <dialog ref={ref} aria-labelledby={id} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) close(); }} className="max-h-[90dvh] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto rounded-panel bg-paper p-0 text-left font-normal whitespace-normal shadow-xl">
        <div className="p-6">
          <h2 id={id} className="mb-4 text-lg font-bold">{title}</h2>
          {open && <DialogBody close={close}>{children}</DialogBody>}
        </div>
      </dialog>
    </>
  );
}
/** A button that runs one action. With `confirm`, it explains the consequence first. */
export function ActionButton<I, R>({ action, input, confirm, success, redirectTo, children, variant = "outline", size = "sm", className, disabled }: {
  action: (input: I) => Promise<ActionResult<R>>; input: Partial<NoInfer<I>>; confirm?: { title: string; body: ReactNode; label: string; reason?: boolean }; success?: string; redirectTo?: string; children: ReactNode; className?: string; disabled?: boolean;
} & ButtonStyle) {
  const [pending, start] = useTransition(), router = useRouter();
  if (confirm) {
    return (
      <Dialog trigger={children} title={confirm.title} variant={variant} size={size} triggerClassName={className}>
        {(close) => (
          <Form action={action} build={(v) => ({ ...input, ...v })} success={success} redirectTo={redirectTo} onSuccess={close}>
            <div className="text-soft">{confirm.body}</div>
            {confirm.reason && <Field label="Reason"><textarea name="reason" rows={2} className="block w-full rounded-control border border-field px-3 py-2 aria-invalid:border-danger" /></Field>}
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={close}>Keep as is</Button><Submit variant={variant === "danger" ? "danger" : "primary"} busy="Working…">{confirm.label}</Submit></div>
          </Form>
        )}
      </Dialog>
    );
  }
  return (
    <Button variant={variant} size={size} className={className} disabled={pending || disabled} onClick={() => start(async () => {
      const res = await action(input as I).catch((): ActionResult<R> => ({ ok: false, error: "We could not reach the server. Try again." }));
      if (!res.ok) { toast(res.error, "error"); return; }
      if (success) toast(success);
      if (redirectTo) router.push(redirectTo); else router.refresh();
    })}>{children}</Button>
  );
}
export function CopyButton({ value, children = "Copy link" }: { value: string; children?: ReactNode }) {
  return <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(value).then(() => toast("Copied"), () => toast("Copying is blocked in this browser. Select the link and copy it.", "error"))}>{children}</Button>;
}
