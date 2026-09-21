import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BQQT PO Control",
  description: "CMS preorder BQQT dengan order, shipment, label, keuangan, dan notifikasi.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "BQQT PO" },
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg", apple: "/apple-touch-icon.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="id"><body>{children}</body></html>;
}
