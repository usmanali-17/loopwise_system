import { ContactForm } from "@/components/app/admin-forms";
import { PageHeader, Panel } from "@/components/ui";
import { requireAdminPage } from "@/server/access";
import { getContact } from "@/server/services/platform";

export const metadata = { title: "Settings" };
export default async function Settings() {
  await requireAdminPage();
  return <><PageHeader title="Settings" /><Panel title="Public contact details" className="max-w-3xl"><p className="mb-5 text-soft">Shown in the website footer, on the contact page and in the legal pages. Empty details are left out.</p><ContactForm c={await getContact()} /></Panel></>;
}
