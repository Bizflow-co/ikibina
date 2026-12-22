import type { ReactNode } from "react";

// Signed-in pages. Each area (/org, /my, /orgs, /admin) sets its own frame.
export default function AppLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
