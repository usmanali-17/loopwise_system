/** Domain constants and types shared by server and client. No server imports here. */

export const CATEGORIES = [
  ["cafe", "Cafe or coffee shop"], ["restaurant", "Restaurant"], ["bakery", "Bakery"], ["dessert", "Dessert shop"],
  ["salon", "Salon or barbershop"], ["fitness", "Gym or fitness studio"], ["retail", "Retail store"], ["other", "Other"],
] as const;

export const COUNTRIES = [
  { code: "PK", name: "Pakistan", currency: "PKR", locale: "en-PK", timezone: "Asia/Karachi", dial: "92" },
  { code: "AE", name: "United Arab Emirates", currency: "AED", locale: "en-AE", timezone: "Asia/Dubai", dial: "971" },
  { code: "SA", name: "Saudi Arabia", currency: "SAR", locale: "en-SA", timezone: "Asia/Riyadh", dial: "966" },
  { code: "GB", name: "United Kingdom", currency: "GBP", locale: "en-GB", timezone: "Europe/London", dial: "44" },
  { code: "US", name: "United States", currency: "USD", locale: "en-US", timezone: "America/New_York", dial: "1" },
  { code: "CA", name: "Canada", currency: "CAD", locale: "en-CA", timezone: "America/Toronto", dial: "1" },
  { code: "AU", name: "Australia", currency: "AUD", locale: "en-AU", timezone: "Australia/Sydney", dial: "61" },
  { code: "IN", name: "India", currency: "INR", locale: "en-IN", timezone: "Asia/Kolkata", dial: "91" },
] as const;

export const REWARD_TYPES = [
  ["free_item", "Free item"], ["discount", "Discount"], ["service", "Free service"], ["gift", "Gift"], ["other", "Other"],
] as const;

export const STAMP_ICONS = ["ring", "coffee", "scissors", "dumbbell", "bag", "slice", "star", "heart"] as const;
export type StampIcon = (typeof STAMP_ICONS)[number];

export type CardDesign = {
  title: string;
  description: string;
  background: string;
  foreground: string;
  accent: string;
  icon: StampIcon;
  logoKey?: string | null;
  fields: { label: string; value: string }[];
};

export const DEFAULT_DESIGN: CardDesign = {
  title: "Loyalty card", description: "", background: "#0E3B2E", foreground: "#FFFFFF", accent: "#FFB51F", icon: "ring", fields: [],
};

/* Permissions */

export const PERMISSIONS = {
  "overview.view": "See the overview dashboard",
  "programs.view": "See loyalty programs",
  "programs.manage": "Create and change loyalty programs",
  "customers.view": "Browse customers and their history",
  "customers.manage": "Edit customers, notes and consent",
  "customers.export": "Export customer data",
  "customers.delete": "Deactivate and delete customers",
  "checkin.perform": "Look up a customer and verify a visit",
  "rewards.redeem": "Redeem a reward",
  "rewards.view": "See rewards and redemptions",
  "rewards.manage": "Cancel rewards",
  "stamps.adjust": "Correct stamps and void visits",
  "campaigns.view": "See campaigns and automations",
  "campaigns.manage": "Create and send campaigns and automations",
  "analytics.view": "See analytics",
  "analytics.export": "Export reports",
  "branches.view": "See branches",
  "branches.manage": "Create and change branches",
  "team.view": "See team members and activity",
  "team.manage": "Invite and manage team members",
  "settings.manage": "Change business settings",
} as const;
export type Permission = keyof typeof PERMISSIONS;

const ALL = Object.keys(PERMISSIONS) as Permission[];
export const ROLES: Record<string, { name: string; description: string; rank: number; permissions: Permission[] }> = {
  owner: { name: "Business owner", description: "Full access to the business.", rank: 100, permissions: ALL },
  administrator: { name: "Business administrator", description: "Runs the business day to day. Cannot change the owner.", rank: 80, permissions: ALL },
  branch_manager: {
    name: "Branch manager", description: "Manages customers, staff activity and results for assigned branches.", rank: 50,
    permissions: ["overview.view", "programs.view", "customers.view", "customers.manage", "checkin.perform", "rewards.redeem", "rewards.view", "stamps.adjust", "analytics.view", "branches.view", "team.view"],
  },
  staff: { name: "Staff member", description: "Checks customers in and redeems rewards at assigned branches.", rank: 10, permissions: ["checkin.perform", "rewards.redeem"] },
};

/* Plans */

export type PlanLimits = { branches: number | null; programs: number | null; team: number | null; members: number | null; messagesPerMonth: number | null };
export const PLAN_LIMIT_LABELS: Record<keyof PlanLimits, string> = {
  branches: "Business locations", programs: "Live loyalty programs", team: "Team members", members: "Enrolled customers", messagesPerMonth: "Campaign messages a month",
};
export const PLAN_FEATURES = {
  wallet_cards: "Apple Wallet, Google Wallet and web cards",
  analytics: "Customer and loyalty analytics",
  campaigns: "Targeted campaigns",
  automations: "Automated re-engagement",
  custom_segments: "Custom customer segments",
  exports: "Data exports",
  branch_analytics: "Branch comparison and staff activity",
} as const;
export type PlanFeature = keyof typeof PLAN_FEATURES;

/* Segments */

export type SegmentSettings = { newDays: number; activeDays: number; inactiveDays: number; loyalVisits: number; vipVisits: number };
export const DEFAULT_SEGMENT_SETTINGS: SegmentSettings = { newDays: 14, activeDays: 30, inactiveDays: 60, loyalVisits: 8, vipVisits: 20 };

export const SEGMENT_FIELDS = {
  visits_total: "Total visits",
  visits_30: "Visits in the last 30 days",
  visits_90: "Visits in the last 90 days",
  days_since_visit: "Days since last visit (or since enrolling, if none)",
  days_since_enrolled: "Days since enrolling",
  days_to_birthday: "Days until birthday",
  stamps_current: "Stamps on current card",
  rewards_earned: "Rewards earned",
  rewards_available: "Rewards waiting to be used",
  rewards_redeemed: "Rewards redeemed",
} as const;
export type SegmentField = keyof typeof SEGMENT_FIELDS;
export const SEGMENT_OPS = { gte: "is at least", lte: "is at most", eq: "is exactly" } as const;
export type SegmentOp = keyof typeof SEGMENT_OPS;
export type SegmentCondition = { field: SegmentField; op: SegmentOp; value: number };
export type SegmentRules = { match: "all" | "any"; conditions: SegmentCondition[] };

export const SYSTEM_SEGMENTS = {
  new: "New customers", active: "Active customers", loyal: "Loyal customers", vip: "VIP customers",
  at_risk: "At-risk customers", inactive: "Inactive customers", one_time: "One-time visitors",
} as const;
export type SystemSegment = keyof typeof SYSTEM_SEGMENTS;

/** System segments are ordinary rules built from each business's thresholds; there is no second code path. */
export function systemSegmentRules(key: SystemSegment, s: SegmentSettings): SegmentRules {
  const all = (...conditions: SegmentCondition[]): SegmentRules => ({ match: "all", conditions });
  const c = (field: SegmentField, op: SegmentOp, value: number): SegmentCondition => ({ field, op, value });
  switch (key) {
    case "new": return all(c("days_since_enrolled", "lte", s.newDays), c("visits_total", "lte", 2));
    case "active": return all(c("visits_total", "gte", 2), c("days_since_visit", "lte", s.activeDays));
    case "loyal": return all(c("visits_total", "gte", s.loyalVisits), c("days_since_visit", "lte", s.inactiveDays));
    case "vip": return all(c("visits_total", "gte", s.vipVisits), c("days_since_visit", "lte", s.inactiveDays));
    case "at_risk": return all(c("visits_total", "gte", 3), c("days_since_visit", "gte", s.activeDays + 1), c("days_since_visit", "lte", s.inactiveDays));
    case "inactive": return all(c("days_since_enrolled", "gte", s.inactiveDays + 1), c("days_since_visit", "gte", s.inactiveDays + 1));
    case "one_time": return all(c("visits_total", "lte", 1), c("days_since_enrolled", "gte", s.newDays + 1));
  }
}
export function describeSegment(key: SystemSegment, s: SegmentSettings) {
  return {
    new: `Enrolled in the last ${s.newDays} days with two visits or fewer`,
    active: `At least two visits, the latest within ${s.activeDays} days`,
    loyal: `At least ${s.loyalVisits} visits, the latest within ${s.inactiveDays} days`,
    vip: `At least ${s.vipVisits} visits, the latest within ${s.inactiveDays} days`,
    at_risk: `Three or more visits, but none for ${s.activeDays + 1} to ${s.inactiveDays} days`,
    inactive: `No visit for more than ${s.inactiveDays} days`,
    one_time: `Visited once or never, and enrolled more than ${s.newDays} days ago`,
  }[key];
}

export type CustomerMetrics = Record<SegmentField, number | null>;
export function matchesRules(rules: SegmentRules, m: CustomerMetrics): boolean {
  const test = ({ field, op, value }: SegmentCondition) => {
    const v = m[field];
    if (v === null) return false;
    return op === "gte" ? v >= value : op === "lte" ? v <= value : v === value;
  };
  return rules.match === "all" ? rules.conditions.every(test) : rules.conditions.some(test);
}
const LIFECYCLE_ORDER: SystemSegment[] = ["inactive", "at_risk", "vip", "loyal", "one_time", "new", "active"];
/** A customer can be in several segments. Lists show the one the owner most needs to act on. */
export function lifecycle(m: CustomerMetrics, s: SegmentSettings): SystemSegment | null {
  return LIFECYCLE_ORDER.find((k) => matchesRules(systemSegmentRules(k, s), m)) ?? null;
}

/* Campaigns */

export const CHANNELS = { email: "Email", whatsapp: "WhatsApp", sms: "SMS", wallet: "Wallet notification" } as const;
export type Channel = keyof typeof CHANNELS;
export const CAMPAIGN_TYPES = {
  welcome: "Welcome", win_back: "Inactive customers", reward_reminder: "Reward reminder", birthday: "Birthday",
  returning: "Returning customer offer", promotion: "Special promotion", milestone: "Loyalty milestone", custom: "Custom",
} as const;
export const AUTOMATION_TRIGGERS = {
  first_visit: "Completes their first visit", milestone: "Reaches a number of stamps", reward_available: "Earns a reward",
  inactive: "Has not visited for a while", birthday: "Has a birthday coming up",
} as const;
export type AutomationTrigger = keyof typeof AUTOMATION_TRIGGERS;
export const MERGE_FIELDS = {
  customer_name: "Customer's first name", business_name: "Business name", reward: "Reward", stamps: "Current stamps",
  stamps_left: "Stamps still needed", offer_expires: "Offer end date", card_link: "Link to their card",
} as const;
export function renderTemplate(template: string, values: Partial<Record<keyof typeof MERGE_FIELDS, string>>) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => values[k as keyof typeof MERGE_FIELDS] ?? "");
}
export function unknownMergeFields(template: string) {
  return [...template.matchAll(/\{\{\s*([^}]*?)\s*\}\}/g)].map((m) => m[1]!).filter((k) => !(k in MERGE_FIELDS));
}
