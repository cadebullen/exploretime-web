import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { btnPrimary, btnQuiet, input, label } from "@/lib/ui";

// Log in and create account, from the design. Pass the working sign-in form
// as `children` (app/login/LoginForm.js). Without it (Supabase not set up),
// the disabled placeholder form is shown and trips stay in this browser.
export default function AuthPage({ mode, children }) {
  const signup = mode === "signup";
  const fields = signup
    ? [["Your name", "text"], ["Email", "email"], ["Password", "password"]]
    : [["Email", "email"], ["Password", "password"]];
  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <main className="mx-auto w-full max-w-[1280px] min-[1800px]:max-w-[1600px] flex-1 px-4 py-6 sm:px-8 sm:py-10">
        <div className="flex flex-wrap items-stretch overflow-hidden rounded-md border border-line">
        <section className="flex flex-[1_1_380px] flex-col justify-end bg-lagoon p-6 sm:p-10 text-[#F1F4F2]">
          <p className="font-display text-[clamp(56px,8vw,96px)] font-black uppercase leading-[0.82]">
            {signup ? "Keep your plans" : "Welcome back"}
          </p>
          {signup ? (
            <ul className="mt-6 list-disc space-y-2 pl-5 text-lg">
              <li>Save trips and open them on any device</li>
              <li>Follow travelers and copy trips you like</li>
              <li>Post your own trips and recommendations</li>
            </ul>
          ) : (
            <p className="mt-6 max-w-[40ch] text-lg">Your trips, plans and the travelers you follow, right where you left them.</p>
          )}
        </section>
        <section className="flex-[1_1_420px] bg-surface p-6 sm:p-10">
          {children ? (
            <>
              <h1 className="font-display text-[clamp(36px,5.5vw,48px)] font-extrabold leading-none">{signup ? "Create an account" : "Log in"}</h1>
              <p className="mt-3 text-ink-muted">
                {signup
                  ? "Pick how you'd like to sign in. No password needed."
                  : "Use the same option you signed up with."}
              </p>
              {children}
              <p className="mt-5 text-sm text-ink-muted">
                By {signup ? "creating an account" : "logging in"} you agree to the{" "}
                <Link href="/terms" className="font-semibold text-link">terms of service</Link> and{" "}
                <Link href="/privacy" className="font-semibold text-link">privacy policy</Link>.
              </p>
            </>
          ) : (
            <>
            <p className="mb-4 inline-block rounded-full bg-marigold-tint px-3 py-1 text-sm font-semibold text-marigold-ink">Accounts aren&apos;t set up on this copy of ExploreTime</p>
            <h1 className="font-display text-[clamp(36px,5.5vw,48px)] font-extrabold leading-none">{signup ? "Create an account" : "Log in"}</h1>
            <p className="mt-3 text-ink-muted">
              For now your trips are saved in this browser, no account needed.
            </p>
            <form className="mt-6 space-y-4" aria-disabled="true">
              {fields.map(([l, type], i) => (
                <div key={l} className="flex flex-col gap-1.5">
                  <label htmlFor={`off-${i}`} className={label}>{l}</label>
                  <input id={`off-${i}`} type={type} disabled className={`${input} opacity-60`} />
                </div>
              ))}
              <button type="button" disabled className={`${btnPrimary} w-full`}>{signup ? "Create account" : "Log in"}</button>
              <button type="button" disabled className={`${btnQuiet} w-full`}>Continue with Google</button>
              <button type="button" disabled className={`${btnQuiet} w-full`}>Continue with Apple</button>
            </form>
            </>
          )}
          <p className="mt-6">
            <Link href="/trips" className="font-bold text-link">Keep planning without an account</Link>
          </p>
          <p className="mt-2 text-ink-muted">
            {signup ? "Already have an account? " : "New to ExploreTime? "}
            <Link href={signup ? "/login" : "/signup"} className="font-semibold text-link">
              {signup ? "Log in" : "Create an account"}
            </Link>
          </p>
        </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
