// Payment provider placeholder: to-do, see docs/PRODUCT-PLANS.md section 6. Until one is chosen the platform
// admin sets plans by hand (PUT /admin/members/:id/plan) and nothing here is wired to a route.
export interface BillingProvider {
  id: string;
  checkoutUrl(userId: string, planId: string): Promise<string | null>;
  portalUrl(userId: string): Promise<string | null>;
}

export const manualProvider: BillingProvider = {
  id: "manual",
  checkoutUrl: async () => null,
  portalUrl: async () => null,
};
