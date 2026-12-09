import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/spectral/500.css";
import "@fontsource/spectral/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Street Match CRM",
  description: "Leo Falkovsky's private CRM",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-CA" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
