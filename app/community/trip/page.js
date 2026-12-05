import Link from "next/link";
import PageShell from "@/components/PageShell";
import { PlaceholderBanner } from "@/components/Placeholder";
import { btnPrimary, card, h2 } from "@/lib/ui";

// PLACEHOLDER: someone else's trip with ratings by stop, from the design.
export default function CommunityTripPage() {
  const days = [1, 2, 3];
  return (
    <PageShell>
      <PlaceholderBanner>This is the layout for a trip shared in Community. It needs accounts and a server.</PlaceholderBanner>
      <Link href="/community" className="font-semibold text-link">Back to Community</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h1 className="font-display text-[clamp(64px,10vw,120px)] font-black uppercase leading-[0.8]">[CITY]</h1>
          <p className="mt-3 text-lg">
            [N] days in [MONTH] by <Link href="/profile" className="font-bold text-link">[TRAVELER NAME]</Link>. Plan rated [RATING] by [N] travelers.
          </p>
        </div>
        <button type="button" disabled className={btnPrimary}>Copy to my trips</button>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-2 md:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="flex h-40 items-center justify-center rounded-md bg-lagoon-tint text-sm text-ink-muted">[PHOTO]</div>
        ))}
      </div>
      <div className="mt-10 flex flex-wrap items-start gap-10">
        <section className="min-w-0 flex-[999_1_560px]">
          <h2 className="font-display text-[clamp(32px,4.5vw,40px)] font-extrabold leading-tight">The plan, rated stop by stop</h2>
          <ol className="mt-4 space-y-6">
            {days.map((d) => (
              <li key={d} className={card}>
                <p className="text-sm text-ink-muted">Day {d}</p>
                <h3 className="text-xl font-bold">[DAY TITLE]</h3>
                <ul className="mt-2">
                  {[1, 2, 3].map((s) => (
                    <li key={s} className="flex justify-between border-b border-line py-2.5 last:border-0">
                      <span>[STOP NAME]</span>
                      <strong>[RATING] ([N])</strong>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>
        <aside className={`${card} flex-[1_1_300px]`}>
          <h2 className={h2}>How this trip rates</h2>
          <p className="mt-3 font-display text-6xl font-extrabold">[RATING]</p>
          <p className="text-ink-muted">The plan overall, [N] reviews</p>
        </aside>
      </div>
    </PageShell>
  );
}
