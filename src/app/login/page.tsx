import { redirect } from "next/navigation";
import { passwordRequired } from "@/lib/security/session";
import { LoginForm } from "./LoginForm";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (!passwordRequired()) redirect("/dashboard");
  const { next } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm p-6">
        <h1 className="font-serif text-2xl">The Editorial Studio</h1>
        <p className="mt-1 text-sm muted">Enter the password to open your books and social desk.</p>
        <LoginForm next={next ?? "/dashboard"} />
      </div>
    </main>
  );
}
