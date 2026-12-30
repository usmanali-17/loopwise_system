import type { Metadata } from "next";
import { Legal } from "@/components/site/legal";
import { TextLink } from "@/components/ui";
import { siteContact } from "@/server/site";

export const metadata: Metadata = { title: "Terms of service", alternates: { canonical: "/terms" } };
export default async function Terms() {
  const c = await siteContact(), us = c.legalName ?? "Loopwise";
  return <Legal title="Terms of service" updated="30 December 2026" sections={[
    ["About these terms", <p key="a">These terms apply between {us} and any business that uses Loopwise. By creating an account you accept them for your business and confirm that you are allowed to do so.</p>],
    ["Your account", <p key="b">Give accurate details, keep passwords private and give each team member their own login. You are responsible for what your team does with the access you grant. Tell us quickly if you think an account has been misused.</p>],
    ["Your loyalty program", <><p>You decide the rewards, conditions and expiry dates, and you must honour the rewards your customers earn. The agreement about a reward is between you and your customer.</p><p>Keep your program terms clear and follow the consumer rules that apply to you.</p></>],
    ["Customer data and messages", <><p>You decide why and how your customers’ data is used. We process it for you, as the <TextLink href="/privacy">privacy policy</TextLink> describes.</p><p>You may message only people who agreed, and only on the channels they chose. You may not import or record consent that a person did not give.</p></>],
    ["Plans and payment", <p key="c">Paid plans are subscriptions with the limits shown on the pricing page or agreed with you. We do not charge per stamp, scan, visit or card update. We will tell you before a price change takes effect, and you can cancel before it does.</p>],
    ["Fair use", <ul key="d"><li>Do not try to reach another business’s data or get around plan limits or security.</li><li>Do not send unlawful, misleading or unwanted messages.</li><li>Do not use automated tools to overload the service.</li></ul>],
    ["Other companies’ services", <p key="e">Some functions depend on other companies, such as Apple, Google, Meta and mobile networks. They can change or refuse a service, and we cannot guarantee that a message or wallet update arrives.</p>],
    ["Suspension and ending", <><p>We may suspend an account that breaks these terms or puts others at risk, and we will give the reason. You can stop at any time.</p><p>After your account ends you can ask for an export of your customer data for 30 days. We then delete it, except for records we must keep by law.</p></>],
    ["Availability and liability", <p key="f">We work to keep Loopwise available and correct, but we do not promise that it will never be interrupted. As far as the law allows, neither side is liable for indirect losses, and our total liability in a year is limited to the fees you paid us in that year. Nothing here limits liability that cannot be limited by law.</p>],
    ["Changes and law", <p key="g">We will tell account owners by email before an important change to these terms.{c.jurisdiction && ` These terms are governed by the law of ${c.jurisdiction}.`} Questions: <TextLink href="/contact">contact us</TextLink>.</p>],
  ]} />;
}
