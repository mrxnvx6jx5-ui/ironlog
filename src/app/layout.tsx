import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Rokkitt, Poppins, Space_Mono } from "next/font/google";
import "./globals.css";

/* RI Digital's three families, self-hosted by next/font. The design system
   pulls these from the Google CDN; serving them from our own origin keeps the
   brand identical without the third-party request or the layout shift.
   Rokkitt is variable, so it needs no weight list. */
const rokkitt = Rokkitt({
  subsets: ["latin"],
  variable: "--font-rokkitt",
  display: "swap",
});

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "GymClub.app",
  description: "Personal workout tracking",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ClerkProvider>
      <html
        lang="en"
        className={`${rokkitt.variable} ${poppins.variable} ${spaceMono.variable}`}
      >
        <body className="antialiased">{children}</body>
      </html>
    </ClerkProvider>
  );
}
