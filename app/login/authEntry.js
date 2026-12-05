import { redirect } from "next/navigation";
import AuthPage from "@/components/AuthPage";
import { getCurrentUser } from "@/lib/supabase/server";
import { safeNext, supabaseConfigured } from "@/lib/supabase/config";
import LoginForm from "./LoginForm";

// Which sign-in buttons to show, in order: NEXT_PUBLIC_AUTH_PROVIDERS in
// .env.local, e.g. "google,apple,github". Each must also be switched on in
// Supabase → Authentication → Sign In / Providers.
const PROVIDERS = (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "google")
  .split(",")
  .map((p) => p.trim())
  .filter(Boolean);

// Shared by /login and /signup: with Google, Apple and email links, signing
// up and logging in are the same step.
export async function renderAuthPage(mode, searchParams) {
  const params = await searchParams;
  const next = safeNext(params?.next);
  if (await getCurrentUser()) redirect(next);

  return (
    <AuthPage mode={mode}>
      {supabaseConfigured ? (
        <LoginForm
          providers={PROVIDERS}
          next={next}
          initialError={typeof params?.error === "string" ? params.error : null}
        />
      ) : null}
    </AuthPage>
  );
}
