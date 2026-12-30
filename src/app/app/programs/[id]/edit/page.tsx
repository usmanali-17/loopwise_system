import { notFound } from "next/navigation";
import { ProgramForm } from "@/components/app/program-form";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/server/access";
import { myBranches } from "@/server/services/branches";
import { getProgram } from "@/server/services/programs";

export const metadata = { title: "Edit program" };
export default async function EditProgram({ params }: PageProps<"/app/programs/[id]/edit">) {
  const ctx = await requirePage("programs.manage"), p = await getProgram(ctx, (await params).id);
  if (!p || p.status === "archived") notFound();
  return <><PageHeader back={{ href: `/app/programs/${p.id}`, label: p.name }} title={`Edit ${p.name}`} description="Changes reach every card, including those already in a wallet. Rewards already earned stay as they are." /><ProgramForm id={p.id} business={ctx.business.name} businessLogo={ctx.business.logoKey} branches={await myBranches(ctx)} initial={p} /></>;
}
