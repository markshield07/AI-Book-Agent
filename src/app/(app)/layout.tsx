import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { WorkspaceSwitch, WorkspaceLinks, SocialTabBar } from "@/components/WorkspaceNav";
import { SignOutButton } from "@/components/SignOutButton";
import { passwordRequired } from "@/lib/security/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-[var(--color-line)] bg-white/60 px-4 py-6 md:flex">
        <Link href="/dashboard" className="mb-5 px-2 font-serif text-xl leading-tight">The Editorial Studio</Link>
        <WorkspaceSwitch />
        <WorkspaceLinks />
        <div className="mt-auto px-2 text-sm">
          <p className="truncate font-medium">{user.name}</p>
          {passwordRequired() && <SignOutButton />}
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-[var(--color-line)] px-4 py-3 md:hidden">
          <div className="flex items-center justify-between gap-3">
            <Link href="/dashboard" className="shrink-0 font-serif">The Editorial Studio</Link>
            <div className="w-56"><WorkspaceSwitch compact /></div>
          </div>
          <WorkspaceLinks className="mt-2 flex flex-wrap gap-3 text-sm" itemClass="" hideOnSocial />
        </header>
        {children}
        <SocialTabBar />
      </div>
    </div>
  );
}
