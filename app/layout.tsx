import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BQQT PO Control v2.1",
  description: "CMS preorder Batch 4 hybrid, order manual, recap, dan keuangan manual BQQT.",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
