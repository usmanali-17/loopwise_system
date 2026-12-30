import { AutomationForm } from "@/components/app/campaign-form";
import { PageHeader } from "@/components/ui";
import { AUTOMATION_TRIGGERS } from "@/lib/domain";
import { requirePage } from "@/server/access";
import { BLANK, messageOptions } from "@/server/message-options";

export const metadata = { title: "New automation" };
export default async function NewAutomation({ searchParams }: PageProps<"/app/automations/new">) {
  const ctx = await requirePage("campaigns.manage"), { trigger: t } = await searchParams, trigger = typeof t === "string" && t in AUTOMATION_TRIGGERS ? t : "inactive";
  return <><PageHeader back={{ href: "/app/automations", label: "automations" }} title="New automation" description="It starts paused. Switch it on when you are happy with it." /><AutomationForm id={null} options={await messageOptions(ctx)} initial={{ ...BLANK, name: "", trigger, config: {}, delayMinutes: 0 }} /></>;
}
