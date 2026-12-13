// ============================================================================
// Central RBAC permission matrix.
// Every server action / API route checks against this table instead of
// scattering role checks through the codebase. Add rows here as Phase 2
// modules (pricing, scrap) introduce new permission keys.
// ============================================================================

import type { Role } from "@prisma/client";

export const PERMISSIONS = {
  "projects.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "projects.create": ["ADMIN", "MANAGER", "ENGINEER"],
  "projects.edit": ["ADMIN", "MANAGER", "ENGINEER"],
  "projects.delete": ["ADMIN", "MANAGER", "ENGINEER"],

  "customers.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "customers.create": ["ADMIN", "MANAGER"],
  "customers.edit": ["ADMIN", "MANAGER"],
  "customers.delete": ["ADMIN"],

  "documents.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "documents.create": ["ADMIN", "MANAGER", "ENGINEER"],
  "documents.delete": ["ADMIN", "MANAGER"],

  "reports.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],

  "takeoff.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "takeoff.create": ["ADMIN", "MANAGER", "ENGINEER"],
  "takeoff.edit": ["ADMIN", "MANAGER", "ENGINEER"],
  "takeoff.delete": ["ADMIN", "MANAGER", "ENGINEER"],

  // DXF Nesting — mirrors the takeoff permission tiers so anyone who can
  // work with Calculations can also work with the Nesting workflow built
  // on top of it.
  "nesting.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "nesting.create": ["ADMIN", "MANAGER", "ENGINEER"],
  "nesting.edit": ["ADMIN", "MANAGER", "ENGINEER"],
  "nesting.delete": ["ADMIN", "MANAGER", "ENGINEER"],

  // Scrap & Material pricing — everyone can view; exporting stays with ADMIN.
  "scrapPricing.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "scrapPricing.export": ["ADMIN"],

  // Planning & follow-up (Primavera-style schedule). Anyone can view; editing the
  // schedule / recording progress follows the project-edit tiers; deleting a whole
  // schedule is limited to managers and admins.
  "planning.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "planning.edit": ["ADMIN", "MANAGER", "ENGINEER"],
  "planning.delete": ["ADMIN", "MANAGER"],

  // Quotations: everyone can VIEW them (prices and margins included); only managers and admins can edit,
  // and only an admin can approve / reject or delete one.
  "quotations.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "quotations.edit": ["ADMIN", "MANAGER"],
  "quotations.approve": ["ADMIN"],

  // Procurement: everyone can see suppliers and purchase orders; creating them is for managers and admins;
  // engineers can record what arrives on site.
  "procurement.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "procurement.edit": ["ADMIN", "MANAGER"],
  "procurement.receive": ["ADMIN", "MANAGER", "ENGINEER"],

  // Sheet / remnant stock: engineers register the remnants of their nests.
  "stock.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "stock.edit": ["ADMIN", "MANAGER", "ENGINEER"],

  // Production tracking: work orders per part, stage progress (cutting → painting) and the QR scan page.
  "production.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "production.edit": ["ADMIN", "MANAGER", "ENGINEER"], // release parts to the shop, delete an order, link the schedule
  "production.update": ["ADMIN", "MANAGER", "ENGINEER"], // record finished stages
  "quotations.delete": ["ADMIN"],

  // BOQ Pricing: prices and margins are visible to everyone who can see quotations (same as quotations.view);
  // editing a pricing sheet is for managers and admins, and only an admin approves one (mirrors quotations.approve).
  // The Rate Library (reusable rate profiles) is managed by managers and admins.
  "pricing.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "pricing.edit": ["ADMIN", "MANAGER"],
  "pricing.approve": ["ADMIN"],
  "rateLibrary.manage": ["ADMIN", "MANAGER"],

  "users.manage": ["ADMIN"],
  "settings.manage": ["ADMIN"],
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, permission: PermissionKey): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

export function assertCan(role: Role | undefined | null, permission: PermissionKey) {
  if (!can(role, permission)) {
    throw new Error(`Forbidden: role "${role}" lacks permission "${permission}"`);
  }
}
