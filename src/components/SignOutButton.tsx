"use client";

export function SignOutButton() {
  return (
    <button
      type="button"
      className="text-sm muted hover:underline"
      onClick={async () => {
        await fetch("/api/logout", { method: "POST" });
        window.location.assign("/login");
      }}
    >
      Sign out
    </button>
  );
}
