import type { ReactNode } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { AuthGuard } from "@/components/auth-guard";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <AuthGuard>
      <AppShell>
        <div className="mb-5 flex justify-end">
          <Link
            href="/workspace"
            className="rounded-xl border border-app-border bg-app-surface px-4 py-2 text-sm font-bold text-app-text"
          >
            Workspace dan Pengaturan
          </Link>
        </div>
        {children}
      </AppShell>
    </AuthGuard>
  );
}
