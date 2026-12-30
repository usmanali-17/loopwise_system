import { sql } from "drizzle-orm";
import {
  boolean, check, date, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text,
  timestamp, uniqueIndex, uuid, bigint, type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { CardDesign, PlanFeature, PlanLimits, SegmentRules, SegmentSettings } from "@/lib/domain";

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () => ts("updated_at").notNull().defaultNow().$onUpdate(() => new Date());
/** Tenant ownership. Present on every business-owned row and first in every composite index. */
const tenant = () => uuid("business_id").notNull().references(() => businesses.id, { onDelete: "cascade" });

/* ───────────── Identity (Better Auth) ───────────── */

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  phone: text("phone"),
  platformRole: text("platform_role").notNull().default("user"), // user | super_admin; never settable from client input
  disabledAt: ts("disabled_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: ts("expires_at").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("accounts_user_idx").on(t.userId)]);

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("verifications_identifier_idx").on(t.identifier)]);

export const authRateLimits = pgTable("auth_rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ───────────── Tenancy ───────────── */

export const businessStatus = pgEnum("business_status", ["active", "suspended"]);

export const businesses = pgTable("businesses", {
  id: id(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  category: text("category").notNull(),
  description: text("description"),
  website: text("website"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  logoKey: text("logo_key"),
  country: text("country").notNull().default("PK"),
  currency: text("currency").notNull().default("PKR"),
  locale: text("locale").notNull().default("en-PK"),
  timezone: text("timezone").notNull().default("Asia/Karachi"),
  status: businessStatus("status").notNull().default("active"),
  suspendedReason: text("suspended_reason"),
  segmentSettings: jsonb("segment_settings").$type<SegmentSettings>().notNull(),
  dashboardConfig: jsonb("dashboard_config").$type<{ defaultRange: string; checklistDismissed?: boolean; qrViewedAt?: string }>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts("deleted_at"),
}, (t) => [index("businesses_status_idx").on(t.status), index("businesses_created_idx").on(t.createdAt)]);

export const roles = pgTable("roles", {
  key: text("key").primaryKey(), // owner | administrator | branch_manager | staff
  name: text("name").notNull(),
  description: text("description").notNull(),
  rank: integer("rank").notNull(), // members may only manage people of a strictly lower rank
});

export const permissions = pgTable("permissions", {
  key: text("key").primaryKey(),
  description: text("description").notNull(),
});

export const rolePermissions = pgTable("role_permissions", {
  roleKey: text("role_key").notNull().references(() => roles.key, { onDelete: "cascade" }),
  permissionKey: text("permission_key").notNull().references(() => permissions.key, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.roleKey, t.permissionKey] })]);

export const businessMembers = pgTable("business_members", {
  id: id(),
  businessId: tenant(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  roleKey: text("role_key").notNull().references(() => roles.key),
  status: text("status").notNull().default("active"), // active | deactivated
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("members_business_user_uq").on(t.businessId, t.userId),
  index("members_user_idx").on(t.userId),
]);

/** Per-person grants and denials layered over the role, e.g. a trusted barista who may adjust stamps. */
export const memberPermissionOverrides = pgTable("member_permission_overrides", {
  memberId: uuid("member_id").notNull().references(() => businessMembers.id, { onDelete: "cascade" }),
  permissionKey: text("permission_key").notNull().references(() => permissions.key, { onDelete: "cascade" }),
  allowed: boolean("allowed").notNull(),
}, (t) => [primaryKey({ columns: [t.memberId, t.permissionKey] })]);

export const branches = pgTable("branches", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  address: text("address"),
  city: text("city").notNull(),
  country: text("country").notNull().default("PK"),
  phone: text("phone"),
  status: text("status").notNull().default("active"), // active | inactive
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("branches_business_idx").on(t.businessId, t.status)]);

export const memberBranches = pgTable("member_branches", {
  memberId: uuid("member_id").notNull().references(() => businessMembers.id, { onDelete: "cascade" }),
  branchId: uuid("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.memberId, t.branchId] }), index("member_branches_branch_idx").on(t.branchId)]);

export const invitations = pgTable("invitations", {
  id: id(),
  businessId: tenant(),
  email: text("email").notNull(),
  roleKey: text("role_key").notNull().references(() => roles.key),
  branchIds: jsonb("branch_ids").$type<string[]>().notNull().default([]),
  tokenHash: text("token_hash").notNull().unique(),
  invitedBy: text("invited_by").references(() => users.id, { onDelete: "set null" }),
  expiresAt: ts("expires_at").notNull(),
  acceptedAt: ts("accepted_at"),
  revokedAt: ts("revoked_at"),
  createdAt: createdAt(),
}, (t) => [index("invitations_business_idx").on(t.businessId, t.createdAt)]);

export const onboardingDrafts = pgTable("onboarding_drafts", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  step: integer("step").notNull().default(1),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: updatedAt(),
});

/* ───────────── Subscriptions ───────────── */

export const subscriptionPlans = pgTable("subscription_plans", {
  key: text("key").primaryKey(), // launch | growth | scale
  name: text("name").notNull(),
  tagline: text("tagline").notNull(),
  priceAmount: numeric("price_amount", { precision: 12, scale: 2 }), // null: price not published yet
  priceCurrency: text("price_currency").notNull().default("PKR"),
  priceInterval: text("price_interval").notNull().default("month"),
  limits: jsonb("limits").$type<PlanLimits>().notNull(),
  features: jsonb("features").$type<PlanFeature[]>().notNull(),
  trialDays: integer("trial_days").notNull().default(30),
  isPublic: boolean("is_public").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  updatedAt: updatedAt(),
});

export const subscriptions = pgTable("subscriptions", {
  id: id(),
  businessId: tenant(),
  planKey: text("plan_key").notNull().references(() => subscriptionPlans.key),
  status: text("status").notNull().default("trialing"), // trialing | active | past_due | cancelled
  trialEndsAt: ts("trial_ends_at"),
  currentPeriodEnd: ts("current_period_end"),
  limitOverrides: jsonb("limit_overrides").$type<Partial<PlanLimits>>().notNull().default({}),
  provider: text("provider").notNull().default("manual"), // a payment provider adapter fills these later
  providerRef: text("provider_ref"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("subscriptions_business_uq").on(t.businessId), index("subscriptions_plan_idx").on(t.planKey, t.status)]);

/* ───────────── Customers ───────────── */

export const customers = pgTable("customers", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"), // E.164
  birthday: date("birthday", { mode: "string" }),
  status: text("status").notNull().default("active"), // active | deactivated | deleted
  homeBranchId: uuid("home_branch_id").references(() => branches.id, { onDelete: "set null" }),
  // Derived from `visits`, maintained in the same transaction that writes a visit.
  visitCount: integer("visit_count").notNull().default(0),
  firstVisitAt: ts("first_visit_at"),
  lastVisitAt: ts("last_visit_at"),
  deletionRequestedAt: ts("deletion_requested_at"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: ts("deleted_at"),
}, (t) => [
  uniqueIndex("customers_business_phone_uq").on(t.businessId, t.phone).where(sql`${t.deletedAt} is null and ${t.phone} is not null`),
  uniqueIndex("customers_business_email_uq").on(t.businessId, t.email).where(sql`${t.deletedAt} is null and ${t.email} is not null`),
  index("customers_business_created_idx").on(t.businessId, t.createdAt),
  index("customers_business_last_visit_idx").on(t.businessId, t.lastVisitAt),
  check("customers_visit_count_ck", sql`${t.visitCount} >= 0`),
]);

/** Append-only consent ledger. The newest row per (customer, channel) is the current state. */
export const customerConsents = pgTable("customer_consents", {
  id: id(),
  businessId: tenant(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(), // privacy | email | sms | whatsapp | wallet
  granted: boolean("granted").notNull(),
  source: text("source").notNull(), // enrollment | unsubscribe | staff | customer
  wording: text("wording"),
  createdAt: createdAt(),
}, (t) => [index("consents_customer_idx").on(t.businessId, t.customerId, t.channel, t.createdAt.desc())]);

export const customerNotes = pgTable("customer_notes", {
  id: id(),
  businessId: tenant(),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  authorId: text("author_id").references(() => users.id, { onDelete: "set null" }),
  body: text("body").notNull(),
  createdAt: createdAt(),
}, (t) => [index("notes_customer_idx").on(t.businessId, t.customerId, t.createdAt)]);

/* ───────────── Loyalty ───────────── */

export const loyaltyPrograms = pgTable("loyalty_programs", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  description: text("description"),
  type: text("type").notNull().default("visit"), // visit | purchase: what one stamp stands for
  status: text("status").notNull().default("draft"), // draft | active | paused | archived
  stampsRequired: integer("stamps_required").notNull(),
  rewardType: text("reward_type").notNull(), // free_item | discount | gift | service | other
  rewardTitle: text("reward_title").notNull(),
  rewardDescription: text("reward_description"),
  rewardEligibility: text("reward_eligibility"),
  rewardExpiryDays: integer("reward_expiry_days"),
  stampExpiryDays: integer("stamp_expiry_days"), // unspent stamps lapse after this many days without a visit
  minMinutesBetweenVisits: integer("min_minutes_between_visits").notNull().default(240),
  maxVisitsPerDay: integer("max_visits_per_day").notNull().default(1),
  maxStampsPerVisit: integer("max_stamps_per_visit").notNull().default(1),
  terms: text("terms"),
  allBranches: boolean("all_branches").notNull().default(true),
  design: jsonb("design").$type<CardDesign>().notNull(),
  enrollCode: text("enroll_code").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("programs_business_idx").on(t.businessId, t.status),
  check("programs_stamps_ck", sql`${t.stampsRequired} between 1 and 30`),
]);

export const programBranches = pgTable("program_branches", {
  programId: uuid("program_id").notNull().references(() => loyaltyPrograms.id, { onDelete: "cascade" }),
  branchId: uuid("branch_id").notNull().references(() => branches.id, { onDelete: "cascade" }),
}, (t) => [primaryKey({ columns: [t.programId, t.branchId] })]);

export const loyaltyMemberships = pgTable("loyalty_memberships", {
  id: id(),
  businessId: tenant(),
  programId: uuid("program_id").notNull().references(() => loyaltyPrograms.id, { onDelete: "restrict" }),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
  cardToken: text("card_token").notNull().unique(), // capability for the customer's own card URL
  memberCode: text("member_code").notNull().unique(), // what the QR encodes; grants nothing without a staff session
  currentStamps: integer("current_stamps").notNull().default(0),
  lifetimeStamps: integer("lifetime_stamps").notNull().default(0),
  lastStampAt: ts("last_stamp_at"),
  version: integer("version").notNull().default(1), // bumped on every visible change; drives wallet sync
  walletMessage: text("wallet_message"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("memberships_program_customer_uq").on(t.programId, t.customerId),
  index("memberships_business_idx").on(t.businessId, t.createdAt),
  index("memberships_customer_idx").on(t.customerId),
  check("memberships_stamps_ck", sql`${t.currentStamps} >= 0`),
]);

export const visits = pgTable("visits", {
  id: id(),
  businessId: tenant(),
  branchId: uuid("branch_id").notNull().references(() => branches.id, { onDelete: "restrict" }),
  programId: uuid("program_id").notNull().references(() => loyaltyPrograms.id, { onDelete: "restrict" }),
  membershipId: uuid("membership_id").notNull().references(() => loyaltyMemberships.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  staffUserId: text("staff_user_id").references(() => users.id, { onDelete: "set null" }),
  status: text("status").notNull().default("verified"), // verified | voided
  flagged: boolean("flagged").notNull().default(false),
  idempotencyKey: text("idempotency_key").notNull(),
  occurredAt: ts("occurred_at").notNull().defaultNow(),
  voidedAt: ts("voided_at"),
}, (t) => [
  uniqueIndex("visits_idempotency_uq").on(t.businessId, t.idempotencyKey),
  index("visits_business_time_idx").on(t.businessId, t.occurredAt),
  index("visits_customer_time_idx").on(t.businessId, t.customerId, t.occurredAt),
  index("visits_branch_time_idx").on(t.branchId, t.occurredAt),
  index("visits_staff_time_idx").on(t.staffUserId, t.occurredAt),
  index("visits_membership_time_idx").on(t.membershipId, t.occurredAt),
]);

/** Append-only ledger. `loyalty_memberships.current_stamps` always equals the sum of deltas. */
export const stampTransactions = pgTable("stamp_transactions", {
  id: id(),
  seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity(),
  businessId: tenant(),
  membershipId: uuid("membership_id").notNull().references(() => loyaltyMemberships.id, { onDelete: "cascade" }),
  visitId: uuid("visit_id").references(() => visits.id, { onDelete: "set null" }),
  rewardId: uuid("reward_id").references((): AnyPgColumn => rewards.id, { onDelete: "set null" }),
  type: text("type").notNull(), // earn | adjust | reward | void | expire
  delta: integer("delta").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  reason: text("reason"),
  actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [
  index("stamps_membership_idx").on(t.membershipId, t.seq),
  index("stamps_business_time_idx").on(t.businessId, t.createdAt),
  check("stamps_balance_ck", sql`${t.balanceAfter} >= 0`),
]);

export const rewards = pgTable("rewards", {
  id: id(),
  businessId: tenant(),
  programId: uuid("program_id").notNull().references(() => loyaltyPrograms.id, { onDelete: "restrict" }),
  membershipId: uuid("membership_id").notNull().references(() => loyaltyMemberships.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  visitId: uuid("visit_id").references(() => visits.id, { onDelete: "set null" }),
  title: text("title").notNull(), // snapshot: later program edits never change an earned reward
  description: text("description"),
  status: text("status").notNull().default("available"), // available | redeemed | expired | cancelled
  earnedAt: ts("earned_at").notNull().defaultNow(),
  expiresAt: ts("expires_at"),
  closedAt: ts("closed_at"),
}, (t) => [
  index("rewards_business_status_idx").on(t.businessId, t.status, t.earnedAt),
  index("rewards_membership_idx").on(t.membershipId, t.status),
  index("rewards_customer_idx").on(t.customerId),
  index("rewards_expiry_idx").on(t.expiresAt).where(sql`${t.status} = 'available'`),
]);

/** Immutable. The unique reward_id makes a second redemption impossible at the database level. */
export const rewardRedemptions = pgTable("reward_redemptions", {
  id: id(),
  businessId: tenant(),
  rewardId: uuid("reward_id").notNull().unique().references(() => rewards.id, { onDelete: "cascade" }),
  branchId: uuid("branch_id").notNull().references(() => branches.id, { onDelete: "restrict" }),
  staffUserId: text("staff_user_id").references(() => users.id, { onDelete: "set null" }),
  idempotencyKey: text("idempotency_key").notNull(),
  redeemedAt: ts("redeemed_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("redemptions_idempotency_uq").on(t.businessId, t.idempotencyKey),
  index("redemptions_business_time_idx").on(t.businessId, t.redeemedAt),
]);

/* ───────────── Wallets ───────────── */

export const walletPasses = pgTable("wallet_passes", {
  id: id(),
  businessId: tenant(),
  membershipId: uuid("membership_id").notNull().references(() => loyaltyMemberships.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(), // apple | google
  serial: text("serial").notNull().unique(), // Apple serial number, or Google object id
  status: text("status").notNull().default("issued"), // issued | installed | removed
  syncedVersion: integer("synced_version").notNull().default(0),
  lastSyncedAt: ts("last_synced_at"),
  lastError: text("last_error"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  uniqueIndex("passes_membership_platform_uq").on(t.membershipId, t.platform),
  index("passes_business_idx").on(t.businessId, t.platform, t.status),
]);

export const appleDeviceRegistrations = pgTable("apple_device_registrations", {
  deviceId: text("device_id").notNull(),
  passId: uuid("pass_id").notNull().references(() => walletPasses.id, { onDelete: "cascade" }),
  pushToken: text("push_token").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [primaryKey({ columns: [t.deviceId, t.passId] }), index("apple_reg_pass_idx").on(t.passId)]);

/* ───────────── Segments, campaigns, automations ───────────── */

export const segments = pgTable("segments", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  description: text("description"),
  rules: jsonb("rules").$type<SegmentRules>().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("segments_business_name_uq").on(t.businessId, t.name)]);

export const campaigns = pgTable("campaigns", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  description: text("description"),
  type: text("type").notNull(),
  segmentKey: text("segment_key").notNull(), // "all", a system segment key, or a custom segment id
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
  programId: uuid("program_id").references(() => loyaltyPrograms.id, { onDelete: "set null" }),
  channel: text("channel").notNull(), // email | sms | whatsapp | wallet
  subject: text("subject"),
  body: text("body").notNull(),
  ctaLabel: text("cta_label"),
  ctaUrl: text("cta_url"),
  offerExpiresOn: date("offer_expires_on", { mode: "string" }),
  whatsappTemplate: text("whatsapp_template"),
  status: text("status").notNull().default("draft"), // draft | scheduled | sending | sent | cancelled | failed
  scheduledAt: ts("scheduled_at"),
  startedAt: ts("started_at"),
  completedAt: ts("completed_at"),
  lastError: text("last_error"),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("campaigns_business_idx").on(t.businessId, t.createdAt),
  index("campaigns_due_idx").on(t.scheduledAt).where(sql`${t.status} = 'scheduled'`),
]);

/** Who was in the audience when the campaign ran, and why anyone was left out. */
export const campaignAudiences = pgTable("campaign_audiences", {
  campaignId: uuid("campaign_id").notNull().references(() => campaigns.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  businessId: tenant(),
  exclusion: text("exclusion"), // null: messaged. no_consent | no_address | no_wallet_pass | allowance
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.campaignId, t.customerId] }), index("audiences_customer_idx").on(t.customerId)]);

export const automations = pgTable("automations", {
  id: id(),
  businessId: tenant(),
  name: text("name").notNull(),
  trigger: text("trigger").notNull(), // first_visit | milestone | reward_available | inactive | birthday
  config: jsonb("config").$type<{ days?: number; stamps?: number }>().notNull().default({}),
  segmentKey: text("segment_key").notNull().default("all"),
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
  programId: uuid("program_id").references(() => loyaltyPrograms.id, { onDelete: "set null" }),
  delayMinutes: integer("delay_minutes").notNull().default(0),
  channel: text("channel").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  ctaLabel: text("cta_label"),
  ctaUrl: text("cta_url"),
  whatsappTemplate: text("whatsapp_template"),
  status: text("status").notNull().default("paused"), // active | paused
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("automations_business_idx").on(t.businessId, t.status, t.trigger)]);

export const automationExecutions = pgTable("automation_executions", {
  id: id(),
  businessId: tenant(),
  automationId: uuid("automation_id").notNull().references(() => automations.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  dedupeKey: text("dedupe_key").notNull(), // one execution per automation, customer and occurrence
  status: text("status").notNull().default("pending"), // pending | sent | skipped | failed
  detail: text("detail"),
  runAt: ts("run_at").notNull(),
  finishedAt: ts("finished_at"),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("executions_dedupe_uq").on(t.automationId, t.dedupeKey),
  index("executions_business_idx").on(t.businessId, t.createdAt),
]);

/** Every message to a customer, from a campaign or an automation. */
export const campaignMessages = pgTable("campaign_messages", {
  id: id(),
  businessId: tenant(),
  campaignId: uuid("campaign_id").references(() => campaigns.id, { onDelete: "cascade" }),
  executionId: uuid("execution_id").references(() => automationExecutions.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(),
  recipient: text("recipient").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  ctaLabel: text("cta_label"),
  ctaUrl: text("cta_url"),
  whatsappTemplate: text("whatsapp_template"),
  trackToken: text("track_token").notNull().unique(),
  status: text("status").notNull().default("queued"), // queued | sending | sent | delivered | failed | suppressed
  provider: text("provider"),
  providerMessageId: text("provider_message_id"),
  error: text("error"),
  costAmount: numeric("cost_amount", { precision: 12, scale: 5 }), // only when the provider reports it
  costCurrency: text("cost_currency"),
  sentAt: ts("sent_at"),
  deliveredAt: ts("delivered_at"),
  clickedAt: ts("clicked_at"),
  createdAt: createdAt(),
}, (t) => [
  uniqueIndex("messages_campaign_customer_uq").on(t.campaignId, t.customerId).where(sql`${t.campaignId} is not null`),
  uniqueIndex("messages_execution_uq").on(t.executionId).where(sql`${t.executionId} is not null`),
  index("messages_business_time_idx").on(t.businessId, t.createdAt),
  index("messages_customer_idx").on(t.customerId),
  index("messages_provider_idx").on(t.provider, t.providerMessageId),
]);

export const campaignEvents = pgTable("campaign_events", {
  id: id(),
  businessId: tenant(),
  messageId: uuid("message_id").notNull().references(() => campaignMessages.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // sent | delivered | failed | clicked | unsubscribed
  providerEventId: text("provider_event_id").unique(), // webhook replay protection
  detail: text("detail"),
  createdAt: createdAt(),
}, (t) => [index("events_message_idx").on(t.messageId, t.createdAt)]);

/* ───────────── Platform ───────────── */

export const auditLogs = pgTable("audit_logs", {
  id: id(),
  businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }), // null: platform-level
  actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
  actorType: text("actor_type").notNull().default("user"), // user | support | customer | system
  action: text("action").notNull(),
  entityType: text("entity_type"),
  entityId: text("entity_id"),
  branchId: uuid("branch_id").references(() => branches.id, { onDelete: "set null" }),
  metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
  ipAddress: text("ip_address"),
  createdAt: createdAt(),
}, (t) => [
  index("audit_business_idx").on(t.businessId, t.createdAt),
  index("audit_time_idx").on(t.createdAt),
  index("audit_entity_idx").on(t.entityType, t.entityId),
]);

export const notifications = pgTable("notifications", {
  id: id(),
  businessId: tenant(),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  readAt: ts("read_at"),
  createdAt: createdAt(),
}, (t) => [index("notifications_business_idx").on(t.businessId, t.createdAt)]);

/** Last observed health of each integration. Credentials live in environment variables, never here. */
export const integrationSettings = pgTable("integration_settings", {
  key: text("key").primaryKey(), // apple_wallet | google_wallet | email | whatsapp | sms | storage
  lastCheckAt: ts("last_check_at"),
  lastCheckOk: boolean("last_check_ok"),
  lastCheckDetail: text("last_check_detail"),
  updatedAt: updatedAt(),
});

export const platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: updatedAt(),
});

export const backgroundJobs = pgTable("background_jobs", {
  id: id(),
  type: text("type").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("queued"), // queued | running | succeeded | dead
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(6),
  runAt: ts("run_at").notNull().defaultNow(),
  lockedAt: ts("locked_at"),
  lastError: text("last_error"),
  dedupeKey: text("dedupe_key"),
  createdAt: createdAt(),
  finishedAt: ts("finished_at"),
}, (t) => [
  index("jobs_due_idx").on(t.runAt).where(sql`${t.status} = 'queued'`),
  index("jobs_status_idx").on(t.status, t.createdAt),
  // Collapses repeated requests for the same work while one is still waiting.
  uniqueIndex("jobs_dedupe_uq").on(t.dedupeKey).where(sql`${t.dedupeKey} is not null and ${t.status} = 'queued'`),
]);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
});

export const leads = pgTable("leads", {
  id: id(),
  kind: text("kind").notNull(), // demo | sales
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  company: text("company").notNull(),
  category: text("category"),
  locations: text("locations"),
  message: text("message"),
  status: text("status").notNull().default("new"), // new | contacted | closed
  createdAt: createdAt(),
}, (t) => [index("leads_status_idx").on(t.status, t.createdAt)]);

export const supportSessions = pgTable("support_sessions", {
  id: id(),
  adminUserId: text("admin_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  businessId: tenant(),
  reason: text("reason").notNull(),
  expiresAt: ts("expires_at").notNull(),
  endedAt: ts("ended_at"),
  createdAt: createdAt(),
}, (t) => [index("support_admin_idx").on(t.adminUserId, t.expiresAt)]);
