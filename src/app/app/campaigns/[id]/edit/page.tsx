import { notFound, redirect } from "next/navigation";
import { CampaignForm } from "@/components/app/campaign-form";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/server/access";
import { messageOptions } from "@/server/message-options";
import { getCampaign } from "@/server/services/campaigns";

export const metadata = { title: "Edit campaign" };
export default async function EditCampaign({ params }: PageProps<"/app/campaigns/[id]/edit">) {
  const ctx = await requirePage("campaigns.manage"), d = await getCampaign(ctx, (await params).id);
  if (!d) notFound();
  if (d.campaign.status !== "draft") redirect(`/app/campaigns/${d.campaign.id}`);
  return <><PageHeader back={{ href: `/app/campaigns/${d.campaign.id}`, label: d.campaign.name }} title="Edit campaign" /><CampaignForm id={d.campaign.id} options={await messageOptions(ctx)} initial={d.campaign} /></>;
}
