import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Baseline security headers — there were none at all before this. A full
  // Content-Security-Policy is deliberately NOT here yet: Clerk's hosted
  // sign-in loads its own scripts and frames from clerk.com domains, and
  // getting a script-src/frame-src allowlist wrong breaks sign-in itself,
  // not just degrades something cosmetic. These four have no such risk —
  // none of them change what the app is allowed to load or render, only how
  // a browser treats the response.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Clickjacking: without this, any site can iframe a signed-in
          // athlete's session and trick them into clicking through it.
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          // Stops a browser guessing a response's MIME type from its
          // content and executing it as something other than what the
          // server declared (e.g. treating a JSON response as HTML/JS).
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Full URL only to our own origin; cross-origin requests get the
          // origin alone, not the path (which can carry ids).
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // This app uses none of these browser features — deny them
          // outright rather than leaving the default (allowed for same-origin).
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: "ri-digital",

  project: "javascript-nextjs",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  tunnelRoute: "/monitoring",

  webpack: {
    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,

    // Tree-shaking options for reducing bundle size
    treeshake: {
      // Automatically tree-shake Sentry logger statements to reduce bundle size
      removeDebugLogging: true,
    },
  }
});
