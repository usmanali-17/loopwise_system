import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Filters } from "@/components/app/filters";
import { Mark } from "@/components/brand";
import { PrintButton } from "@/components/app/print-button";
import { LinkButton, Notice, PageHeader } from "@/components/ui";
import { CopyButton } from "@/components/ui/form";
import { requirePage } from "@/server/access";
import { myBranches } from "@/server/services/branches";
import { patchDashboardConfig } from "@/server/services/businesses";
import { enrollUrl } from "@/server/services/enrollment";
import { getProgram } from "@/server/services/programs";

export const metadata = { title: "Enrollment QR code" };
export default async function Qr({ params, searchParams }: PageProps<"/app/programs/[id]/qr">) {
  const ctx = await requirePage("programs.view"), p = await getProgram(ctx, (await params).id);
  if (!p) notFound();
  const branches = await myBranches(ctx), chosen = (await searchParams).branch, at = branches.find((b) => b.id === chosen);
  const url = enrollUrl(p.enrollCode) + (at ? `?b=${at.id}` : "");
  const [svg, png] = await Promise.all([QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "Q", color: { dark: "#0c1613", light: "#ffffff" } }), QRCode.toDataURL(url, { width: 1200, margin: 2, errorCorrectionLevel: "Q" })]);
  if (!ctx.support && !ctx.business.dashboardConfig.qrViewedAt) await patchDashboardConfig(ctx, { qrViewedAt: new Date().toISOString() });
  return (<>
    <div className="no-print"><PageHeader back={{ href: `/app/programs/${p.id}`, label: p.name }} title="Enrollment QR code" description="Print it for the counter, tables or receipts. Customers scan it with their phone camera." />
      {p.status !== "active" && <div className="mb-6"><Notice tone="warn">This program is {p.status}, so the code will not accept new customers.</Notice></div>}
      {branches.length > 1 && <Filters selects={[{ name: "branch", label: "Branch", all: "Any branch", options: branches.map((b) => ({ value: b.id, label: b.name })) }]} />}
      <div className="mb-6 flex flex-wrap items-center gap-2"><PrintButton /><a download={`loopwise-qr-${p.enrollCode}.png`} href={png} className="inline-flex h-11 items-center rounded-control border border-field bg-paper px-4 font-semibold hover:border-ink">Download PNG</a><CopyButton value={url} /><LinkButton variant="ghost" href={url} target="_blank">Preview the sign-up page</LinkButton></div></div>
    <div className="mx-auto max-w-md rounded-2xl border border-line bg-paper p-8 text-center print:border-0">
      <p className="text-lg font-bold">{ctx.business.name}</p><p className="display mt-3 text-3xl">Collect {p.stampsRequired}, get {p.rewardTitle}</p>
      <div className="mx-auto my-7 w-60 max-w-full" role="img" aria-label="QR code that opens the sign-up page" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="font-semibold">Scan to get your card</p><p className="text-soft">No app needed.{at && ` ${at.name}`}</p><p className="mt-6 flex items-center justify-center gap-2 text-sm text-soft"><Mark className="h-4 text-bottle" />Loopwise</p>
    </div>
  </>);
}
