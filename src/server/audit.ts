import { t, type Executor } from "./db";

export type AuditEntry = {
  businessId?: string | null; actorUserId?: string | null; actorType?: "user" | "support" | "customer" | "system";
  action: string; entityType?: string; entityId?: string; branchId?: string | null; metadata?: Record<string, unknown>; ipAddress?: string | null;
};
/** Takes the caller's executor so the entry commits or rolls back with the change it describes. */
export const audit = (ex: Executor, entry: AuditEntry) => ex.insert(t.auditLogs).values(entry);
