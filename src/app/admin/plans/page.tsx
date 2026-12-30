import { PlanForm } from "@/components/app/admin-forms";
import { PageHeader, Panel } from "@/components/ui";
import { requireAdminPage } from "@/server/access";
import { getPlans } from "@/server/services/platform";

export const metadata = { title: "Plans" };
export default async function Plans() {
  await requireAdminPage();
  return <><PageHeader title="Plans" description="Changes apply at once, on the pricing page and to every business on the plan." /><div className="grid items-start gap-6 xl:grid-cols-3">{(await getPlans()).map((p) => <Panel key={p.key} title={p.name}><PlanForm p={p} /></Panel>)}</div></>;
}
