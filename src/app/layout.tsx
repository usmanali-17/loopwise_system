import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Special_Gothic_Expanded_One } from "next/font/google";
import { ProductAnalytics } from "@/components/product-analytics";
import { Toaster } from "@/components/ui/toast";
import "./globals.css";

const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin", "latin-ext"] });
const gothic = Special_Gothic_Expanded_One({ adjustFontFallback: false, variable: "--font-gothic", weight: "400", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "Loopwise: digital loyalty cards that bring customers back", template: "%s | Loopwise" },
  description: "Loopwise helps local businesses build lasting customer relationships through digital loyalty cards, customer intelligence and automated engagement.",
  openGraph: { siteName: "Loopwise", type: "website" },
};
export const viewport: Viewport = { themeColor: "#0e3b2e" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${hanken.variable} ${gothic.variable} antialiased`}>
      <body>
        {children}
        <Toaster />
        <ProductAnalytics />
      </body>
    </html>
  );
}
