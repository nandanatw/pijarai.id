import { SupportTicketPriority, SupportTicketStatus } from "@pijarai/types";

/** Canonical ticket priorities for dropdowns (single source of truth). */
export const TICKET_PRIORITIES = Object.values(SupportTicketPriority);

/** Canonical ticket statuses for admin actions (single source of truth). */
export const TICKET_STATUSES = Object.values(SupportTicketStatus);

/** Semantic badge variant for a support-ticket status. */
export function ticketStatusVariant(status: string): "success" | "warning" {
  return status === SupportTicketStatus.CLOSED ? "warning" : "success";
}
