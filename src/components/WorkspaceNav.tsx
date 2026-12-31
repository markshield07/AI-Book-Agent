"use client";
// The workspace switcher: one app, two desks. "Editor" is The Master Editor (books, review,
// publishing); "Social Media" is the marketing desk (drafts, approvals, ads, results).
import Link from "next/link";
import { usePathname } from "next/navigation";

const EDITOR = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/projects/new", label: "New project" },
  { href: "/exports", label: "Export history" },
  { href: "/settings", label: "Settings" },
];
// Shorter labels for the phone tab bar.
const EDITOR_TABS = [
  { href: "/dashboard", label: "Books" },
  { href: "/projects/new", label: "New" },
  { href: "/exports", label: "Exports" },
  { href: "/settings", label: "Settings" },
];
const SOCIAL = [
  { href: "/social", label: "Approve" },
  { href: "/social/studio", label: "Studio" },
  { href: "/social/queue", label: "Queue" },
  { href: "/social/library", label: "Library" },
  { href: "/social/ads", label: "Ads" },
  { href: "/social/results", label: "Results" },
];

export function useWorkspace() {
  const path = usePathname() ?? "";
  return path === "/social" || path.startsWith("/social/") ? "social" : "editor";
}

function isActive(path: string, href: string) {
  if (href === "/social" || href === "/dashboard") return path === href;
  return path === href || path.startsWith(`${href}/`);
}

export function WorkspaceSwitch({ compact = false }: { compact?: boolean }) {
  const ws = useWorkspace();
  const base = "flex-1 rounded-md px-2 py-1.5 text-center text-sm font-medium transition-colors";
  return (
    <nav aria-label="Workspace" className={`flex gap-1 rounded-lg border border-[var(--color-line)] bg-stone-100 p-1 ${compact ? "" : "mb-6"}`}>
      <Link href="/dashboard" aria-current={ws === "editor" ? "page" : undefined} className={`${base} ${ws === "editor" ? "bg-white shadow-sm" : "text-stone-600 hover:text-stone-900"}`}>
        Editor
      </Link>
      <Link href="/social" aria-current={ws === "social" ? "page" : undefined} className={`${base} ${ws === "social" ? "bg-white shadow-sm" : "text-stone-600 hover:text-stone-900"}`}>
        Social Media
      </Link>
    </nav>
  );
}

export function WorkspaceLinks({
  className = "flex flex-col gap-1 text-sm",
  itemClass = "rounded-md px-2 py-1.5 hover:bg-stone-100",
}: { className?: string; itemClass?: string }) {
  const ws = useWorkspace();
  const path = usePathname() ?? "";
  const items = ws === "social" ? SOCIAL : EDITOR;
  return (
    <nav aria-label={ws === "social" ? "Social media" : "Editor"} className={className}>
      {items.map((n) => (
        <Link key={n.href} href={n.href} aria-current={isActive(path, n.href) ? "page" : undefined} className={`${itemClass} ${isActive(path, n.href) ? "bg-stone-100 font-medium" : ""}`}>
          {n.label}
        </Link>
      ))}
    </nav>
  );
}

/** True on a book's own screens (review, publish...), which use the full phone height. */
function inBook(path: string) {
  return /^\/projects\/(?!new(\/|$))[^/]+/.test(path);
}

/**
 * Phone-only bottom tab bar, the same in both workspaces so the Editor and the Social desk
 * feel like one app. Hidden inside a book (the review screen fills the phone).
 */
export function WorkspaceTabBar() {
  const ws = useWorkspace();
  const path = usePathname() ?? "";
  if (ws === "editor" && inBook(path)) return null;
  const items = ws === "social" ? SOCIAL : EDITOR_TABS;
  return (
    <>
      <div aria-hidden className="h-16 md:hidden" />
      <nav aria-label={ws === "social" ? "Social media tabs" : "Editor tabs"} style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }} className="fixed inset-x-0 bottom-0 z-20 grid border-t border-[var(--color-line)] bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        {items.map((n) => (
          <Link key={n.href} href={n.href} aria-current={isActive(path, n.href) ? "page" : undefined} className={`flex min-h-[56px] items-center justify-center text-xs font-semibold ${isActive(path, n.href) ? "text-[var(--color-accent)]" : "text-stone-500"}`}>
            {n.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
