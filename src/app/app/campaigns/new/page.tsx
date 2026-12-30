import { CampaignForm } from "@/components/app/campaign-form";
import { PageHeader } from "@/components/ui";
import { CAMPAIGN_TYPES } from "@/lib/domain";
import { requirePage } from "@/server/access";
import { BLANK, messageOptions } from "@/server/message-options";

export const metadata = { title: "New campaign" };
export default async function NewCampaign({ searchParams }: PageProps<"/app/campaigns/new">) {
  const ctx = await requirePage("campaigns.manage"), q = await searchParams, options = await messageOptions(ctx);
  const type = typeof q.type === "string" && q.type in CAMPAIGN_TYPES ? q.type : "custom", segmentKey = options.segments.find((s) => s.key === q.segment)?.key ?? "all";
  return <><PageHeader back={{ href: "/app/campaigns", label: "campaigns" }} title="New campaign" description="Nothing is sent until you review and confirm it." /><CampaignForm id={null} options={options} initial={{ ...BLANK, name: "", description: null, type, offerExpiresOn: null, segmentKey }} /></>;
}
