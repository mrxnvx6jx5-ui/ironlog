import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { Rokkitt, Poppins, Space_Mono } from "next/font/google";
import { SpeedInsights } from "@vercel/speed-insights/next";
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

/**
 * #16: no viewport export meant no `viewport-fit=cover` — Next already
 * defaults width/initialScale (see node_modules/next/dist/docs/app/api-reference/functions/generate-viewport.md),
 * so this adds only what was missing. Without `cover`, env(safe-area-inset-*)
 * resolves to 0 everywhere, which is what let the workout log's bottom bar
 * (Step 2) ignore the home indicator in the first place.
 */
export const viewport: Viewport = {
  viewportFit: "cover",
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
        <body className="antialiased">
          {children}
          {/* Real-user Core Web Vitals. Inert outside Vercel — the script only
              loads on a Vercel deployment, so local dev and tests are unaffected. */}
          <SpeedInsights />
        </body>
      </html>
    </ClerkProvider>
  );
}
