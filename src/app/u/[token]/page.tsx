import { confirmUnsubscribe } from "@/app/actions/public";
import { Logo } from "@/components/brand";
import { ActionButton } from "@/components/ui/form";
import { CHANNELS } from "@/lib/domain";
import { readUnsubscribe } from "@/server/services/messages";

export const metadata = { title: "Stop messages", robots: { index: false } };
/** Opening the link changes nothing, because mail scanners open links too. The person confirms. */
export default async function Unsubscribe({ params, searchParams }: PageProps<"/u/[token]">) {
  const { token } = await params, done = (await searchParams).done === "1", p = readUnsubscribe(token);
  return <main className="mx-auto max-w-md px-5 py-10"><Logo className="mb-12" />{!p ? <><h1 className="text-3xl font-bold tracking-tight">This link does not work</h1><p className="mt-2 text-soft">Open your loyalty card to change which messages you get.</p></>
    : done ? <><h1 className="text-3xl font-bold tracking-tight">You are unsubscribed</h1><p className="mt-2 text-soft">You will get no more offers by {CHANNELS[p.ch]}. Your loyalty card still works.</p></>
    : <><h1 className="text-3xl font-bold tracking-tight">Stop these messages?</h1><p className="mt-2 mb-6 text-soft">You will get no more offers by {CHANNELS[p.ch]}. Your loyalty card keeps working.</p><ActionButton size="lg" variant="primary" action={confirmUnsubscribe} input={{ token }} redirectTo={`/u/${token}?done=1`}>Stop messages</ActionButton></>}</main>;
}
