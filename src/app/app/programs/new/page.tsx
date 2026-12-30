import { ProgramForm } from "@/components/app/program-form";
import { PageHeader } from "@/components/ui";
import { requirePage } from "@/server/access";
import { myBranches } from "@/server/services/branches";

export const metadata = { title: "New program" };
export default async function NewProgram() {
  const ctx = await requirePage("programs.manage");
  return <><PageHeader back={{ href: "/app/programs", label: "programs" }} title="New program" description="Saved as a draft. Customers can join once you activate it." /><ProgramForm id={null} business={ctx.business.name} businessLogo={ctx.business.logoKey} branches={await myBranches(ctx)} /></>;
}
