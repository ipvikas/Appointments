import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Wellnest — Care, made clear",
  description: "A thoughtful workspace for appointments, payments, and private patient care.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en"><body>{children}</body></html>;
}
