import type { Metadata } from "next";
import { Legal } from "@/components/site/legal";
import { TextLink } from "@/components/ui";
import { siteContact } from "@/server/site";

export const metadata: Metadata = { title: "Privacy policy", alternates: { canonical: "/privacy" } };
export default async function Privacy() {
  const c = await siteContact(), us = c.legalName ?? "Loopwise", reach = c.email ? <a className="font-medium text-leaf underline" href={`mailto:${c.email}`}>{c.email}</a> : <TextLink href="/contact">our contact page</TextLink>;
  return <Legal title="Privacy policy" updated="30 December 2026" sections={[
    ["Who is responsible", <><p>If you have a loyalty card, the business that issued it decides how your details are used. {us} stores and processes them for that business, on its instructions.</p><p>If you have a business account with us, or write to us through this website, {us} is responsible for your details.</p></>],
    ["What we hold about card holders", <ul key="a"><li>Your name and phone number, and your email address and birthday if you give them.</li><li>Your visits, stamps and rewards at that business, with the branch and time.</li><li>What you agreed to receive, on which channel, and every change you made.</li><li>Messages sent to you by the business, and whether you opened a link in them.</li><li>Notes that the business’s staff write about their service to you.</li></ul>],
    ["What we hold about business users", <ul key="b"><li>Your name, email address, phone number and an encrypted form of your password.</li><li>Your sign-in sessions, with IP address and browser, to protect your account.</li><li>A log of important actions, such as stamps, corrections, exports and permission changes.</li></ul>],
    ["What we use it for", <><p>To run loyalty cards, prevent misuse, send messages people agreed to, provide support, and keep the service working. We do not sell personal data, and we do not use one business’s customer data for another.</p><p>A business sees only its own customers. If you hold cards from two businesses, neither can see the other.</p></>],
    ["Marketing messages", <p key="c">Offers are optional. You choose the channels when you join and can change them on your card at any time. Every marketing email and text has a link to stop. Stopping does not affect your card.</p>],
    ["Who helps us", <p key="d">We use service providers for hosting, databases, file storage, email, text and WhatsApp delivery, wallet cards, error monitoring and usage statistics. They receive only what they need for that task. If you add a card to Apple Wallet or Google Wallet, Apple or Google handles it under its own privacy policy. Providers may process data outside Pakistan.</p>],
    ["Cookies", <p key="e">We use cookies that keep you signed in, remember the business you are working in, and let a phone find its own loyalty card again. Usage statistics, where switched on, never cover card, enrollment or invitation pages.</p>],
    ["How long we keep it", <><p>We keep card holder details while the business runs its program, until you ask to be deleted. When a business erases a customer, the name, contact details, notes and messages are removed for good. Anonymous visit counts stay in the business’s totals.</p><p>Technical job records are removed after a short period.</p></>],
    ["Your choices", <><p>On your card, open “Your details and privacy” to ask for deletion, or “Messages” to change your consent. You can ask the business for a copy of your details or a correction. Staff can do both.</p><p>Business users can change their details in Settings and write to us to close an account.</p></>],
    ["Security", <p key="f">Connections are encrypted. Access depends on role and branch, sensitive actions are logged, and our support staff can view a business account only in a read-only session that the business can see. No system is perfectly secure. If a breach affects you, we will tell the business or you without undue delay.</p>],
    ["Contact", <p key="g">Questions about this policy: {reach}.{c.address && ` ${us}, ${c.address}.`} If we make an important change, we will tell business users by email before it takes effect.</p>],
  ]} />;
}
