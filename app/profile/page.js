import Link from "next/link";
import PageShell from "@/components/PageShell";
import { PlaceholderBanner } from "@/components/Placeholder";
import { btnPrimary } from "@/lib/ui";

// PLACEHOLDER: a traveler's public profile, from the design.
export default function ProfilePage() {
  return (
    <PageShell>
      <PlaceholderBanner>Traveler profiles need accounts. This is the layout with placeholders.</PlaceholderBanner>
      <section className="flex flex-wrap items-center gap-6">
        <span className="flex h-28 w-28 items-center justify-center rounded-full bg-marigold font-display text-4xl font-black text-[#132238]">[ ]</span>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none">[TRAVELER NAME]</h1>
          <p className="mt-2 text-ink-muted">Based in [CITY]. Joined [YEAR].</p>
          <p className="mt-2 max-w-[60ch]">[SHORT BIO]</p>
        </div>
        <button type="button" disabled className={btnPrimary}>Follow</button>
      </section>
      <ul className="mt-8 flex flex-wrap gap-8">
        {["trips posted", "recommendations", "followers"].map((l) => (
          <li key={l}>
            <strong className="block font-display text-4xl font-extrabold">[N]</strong>
            <span className="text-ink-muted">{l}</span>
          </li>
        ))}
      </ul>
      <h2 className="mt-12 font-display text-[clamp(32px,4.5vw,40px)] font-extrabold">Trips</h2>
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
        {[1, 2, 3, 4].map((n) => (
          <Link key={n} href="/community/trip" className="block rounded-md bg-lagoon p-6 text-[#F1F4F2] no-underline">
            <p className="text-sm">[N] days, [MONTH YEAR]</p>
            <p className="mt-12 font-display text-5xl font-black uppercase leading-[0.85]">[CITY]</p>
          </Link>
        ))}
      </div>
    </PageShell>
  );
}
