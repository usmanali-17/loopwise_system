import { PasswordForm, ProfileForm, ResendButton, SignOutOthers } from "@/components/app/settings-forms";
import { settingsTabs } from "@/components/app/tabs";
import { Badge, PageHeader, Panel, Tabs } from "@/components/ui";
import { getSession, requirePage } from "@/server/access";

export const metadata = { title: "Your account" };
export default async function Account() {
  const ctx = await requirePage(), { user } = (await getSession())!;
  return (<><PageHeader title="Your account" />{ctx.permissions.has("settings.manage") && <Tabs items={settingsTabs} current="account" />}
    <div className="grid max-w-4xl items-start gap-6 lg:grid-cols-2"><Panel title="Profile"><div className="mb-5 flex flex-wrap items-center justify-between gap-2"><p>{user.email}</p>{user.emailVerified ? <Badge tone="good">Confirmed</Badge> : <ResendButton />}</div><ProfileForm name={user.name} phone={user.phone ?? ""} /></Panel><Panel title="Password" action={<SignOutOthers />}><PasswordForm /></Panel></div></>);
}
