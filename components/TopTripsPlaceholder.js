import Link from "next/link";
import PageShell from "@/components/PageShell";
import { PlaceholderBanner } from "@/components/Placeholder";
import { h1 } from "@/lib/ui";

// PLACEHOLDER: the design's top trips ranking. Needs community ratings.
export default function TopTripsPlaceholder() {
  return (
    <PageShell width="max-w-[1000px]">
      <Link href="/community" className="font-semibold text-link">Back to Community</Link>
      <h1 className={`${h1} mt-4`}>Top trips</h1>
      <p className="mt-2 text-ink-muted">Trip plans ranked by what travelers thought after following them.</p>
      <div className="mt-6">
        <PlaceholderBanner>Rankings need ratings from other travelers, so these rows are placeholders.</PlaceholderBanner>
      </div>
      <ol className="border-t border-line">
        {[1, 2, 3, 4, 5].map((n) => (
          <li key={n} className="flex flex-wrap items-center gap-5 border-b border-line py-5">
            <span className="w-12 font-display text-5xl font-black">{n}</span>
            <div className="min-w-0 flex-1">
              <p className="text-xl font-bold">[TRIP TITLE]</p>
              <p className="text-ink-muted">
                by <Link href="/profile" className="text-link">[TRAVELER NAME]</Link>, [WHEN]
              </p>
            </div>
            {[["[RATING]", "Plan"], ["[RATING]", "Average stop"], ["[N]", "Copies"]].map(([v, l]) => (
              <p key={l} className="w-28 text-center">
                <strong className="block font-display text-3xl font-extrabold">{v}</strong>
                <span className="text-sm text-ink-muted">{l}</span>
              </p>
            ))}
            <Link href="/community/trip" className="font-semibold text-link">View trip</Link>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-sm text-ink-muted">
        Plans need at least 5 reviews to be ranked. Ratings are weighted by how
        many people reviewed, so a plan with two perfect reviews doesn&apos;t
        jump ahead of one with forty strong ones.
      </p>
    </PageShell>
  );
}
