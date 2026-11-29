import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Manas Hospital — Addiction Rehabilitation and Mental Illness Prevention Center",
  description: "A thoughtful workspace for appointments, payments, and private patient care.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en"><body>{children}</body></html>;
}
