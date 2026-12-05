import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { PlaceholderTag } from "@/components/Placeholder";
import { btnPrimary, btnQuiet, input, label } from "@/lib/ui";

// PLACEHOLDER: log in and create account, from the design. Accounts aren't
// built yet, so the forms are disabled and trips stay in this browser.
export default function AuthPage({ mode }) {
  const signup = mode === "signup";
  const fields = signup
    ? [["Your name", "text"], ["Email", "email"], ["Password", "password"]]
    : [["Email", "email"], ["Password", "password"]];
  return (
    <div className="flex min-h-screen flex-col bg-paper font-sans text-ink">
      <Navbar />
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-wrap items-stretch gap-0 px-8 py-10">
        <section className="flex flex-[1_1_380px] flex-col justify-end rounded-l-md bg-lagoon p-10 text-[#F1F4F2]">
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
        <section className="flex-[1_1_420px] rounded-r-md border border-line bg-surface p-10">
          <PlaceholderTag className="mb-4">Accounts are coming later</PlaceholderTag>
          <h1 className="font-display text-[48px] font-extrabold leading-none">{signup ? "Create an account" : "Log in"}</h1>
          <p className="mt-3 text-ink-muted">
            For now your trips are saved in this browser, no account needed.
          </p>
          <form className="mt-6 space-y-4" aria-disabled="true">
            {fields.map(([l, type]) => (
              <div key={l} className="flex flex-col gap-1.5">
                <label className={label}>{l}</label>
                <input type={type} disabled className={`${input} opacity-60`} />
              </div>
            ))}
            <button type="button" disabled className={`${btnPrimary} w-full`}>{signup ? "Create account" : "Log in"}</button>
            <button type="button" disabled className={`${btnQuiet} w-full`}>Continue with Google</button>
            <button type="button" disabled className={`${btnQuiet} w-full`}>Continue with Apple</button>
          </form>
          <p className="mt-6">
            <Link href="/home" className="font-bold text-link">Keep planning without an account</Link>
          </p>
          <p className="mt-2 text-ink-muted">
            {signup ? "Already have an account? " : "New to ExploreTime? "}
            <Link href={signup ? "/login" : "/signup"} className="font-semibold text-link">
              {signup ? "Log in" : "Create an account"}
            </Link>
          </p>
        </section>
      </main>
      <Footer />
    </div>
  );
}
