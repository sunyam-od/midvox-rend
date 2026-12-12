import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/components/auth-provider";

// Self-hosted variable fonts. Keeping the files in the repository removes the
// build-time request to fonts.googleapis.com, which occasionally fails on
// Render with "An error occurred in `next/font`" and blocks the deploy.
const spaceGrotesk = localFont({
  src: "./fonts/space-grotesk-latin.woff2",
  variable: "--font-space-grotesk",
  display: "swap",
  weight: "300 700",
});
const plusJakarta = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  variable: "--font-plus-jakarta",
  display: "swap",
  weight: "200 800",
});
const jetbrainsMono = localFont({
  src: "./fonts/jetbrains-mono-latin.woff2",
  variable: "--font-mono",
  display: "swap",
  weight: "100 800",
});

const brandName = process.env.NEXT_PUBLIC_BRAND_NAME || "MidVox";

export const metadata: Metadata = {
  title: `${brandName} — Discord Bot`,
  description: "Security, leveling, tickets, and more. One dashboard — no commands required.",
  openGraph: {
    title: `${brandName} — Discord Bot`,
    description: "Security, leveling, tickets, and more. One dashboard — no commands required.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-[var(--bg)] font-sans text-[var(--ink)] antialiased">
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('midvox-theme')==='dark'){document.documentElement.classList.add('theme-dark')}}catch(e){}",
          }}
        />
        {/* Subtle grid background */}
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 -z-20 opacity-40"
          style={{
            backgroundImage:
              "linear-gradient(rgba(138,154,91,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(138,154,91,0.05) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
            maskImage: "radial-gradient(ellipse 90% 70% at 50% 0%, black 20%, transparent 80%)",
          }}
        />
        {/* Soft dashboard accent glow */}
        <div
          aria-hidden
          className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 -z-10"
          style={{
            width: "900px",
            height: "500px",
            background: "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(168,189,109,0.10) 0%, transparent 70%)",
          }}
        />
        <AuthProvider>
          {children}
          <Toaster />
        </AuthProvider>
      </body>
    </html>
  );
}
