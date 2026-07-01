import { ClerkProvider } from "@clerk/nextjs";

// Clerk powers admin authentication only. Wrapping just the (admin) route group
// keeps it isolated from the Supabase-authenticated rest of the app.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <ClerkProvider>{children}</ClerkProvider>;
}
