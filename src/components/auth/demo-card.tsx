import { LoyaltyCard } from "@/components/loyalty-card";
export const ProductCardDemo = () => (
  <LoyaltyCard className="w-full max-w-sm" business="Your cafe" stamps={5} required={8} reward="Free coffee" member="Ayesha" design={{ title: "Coffee card", description: "", background: "#FFB51F", foreground: "#0C1613", accent: "#0E3B2E", icon: "coffee", fields: [] }} />
);
