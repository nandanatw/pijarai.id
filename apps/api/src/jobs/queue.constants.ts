export const JOBS_QUEUE = "pijarai-jobs";

export enum JobName {
  RECONCILE = "reconcile",
  EXPIRE_HOLDS = "expire-holds",
  BACKUP = "backup",
  RETENTION = "retention",
  STAFF_SESSION_CLEANUP = "staff-session-cleanup",
}

export interface JobPayloads {
  [JobName.RECONCILE]: { periodStart?: string; periodEnd?: string; upstreamPeriod?: string };
  [JobName.EXPIRE_HOLDS]: Record<string, never>;
  [JobName.BACKUP]: Record<string, never>;
  [JobName.RETENTION]: Record<string, never>;
  [JobName.STAFF_SESSION_CLEANUP]: Record<string, never>;
}
