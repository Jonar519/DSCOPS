import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

// IBM Plex: tipografía de ingeniería, una sola familia para texto y código.
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-sans",
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
});

const DESCRIPTION =
  "Compilador declarativo de infraestructura con análisis de seguridad. Genera Docker Compose, Kubernetes, GitHub Actions y Terraform.";

// Vercel define VERCEL_PROJECT_PRODUCTION_URL sin protocolo.
const SITE_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "DSCOPS", template: "%s · DSCOPS" },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "DSCOPS", locale: "es_ES", title: "DSCOPS", description: DESCRIPTION },
  twitter: { card: "summary", title: "DSCOPS", description: DESCRIPTION },
};

export const viewport: Viewport = { themeColor: "#0b2340" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${plexSans.variable} ${plexMono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
