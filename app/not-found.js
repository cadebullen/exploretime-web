import Link from "next/link";
import PageShell from "@/components/PageShell";
import { btnPrimary } from "@/lib/ui";

// Empty state from the design's "Empty, loading and error states".
export default function NotFound() {
  return (
    <PageShell width="max-w-[760px]">
      <p className="font-display text-[clamp(80px,14vw,160px)] font-black uppercase leading-[0.8]">Lost?</p>
      <h1 className="mt-6 text-2xl font-bold">There&apos;s no page at this address.</h1>
      <p className="mt-2 text-ink-muted">It may have moved, or the link has a typo.</p>
      <Link href="/trips" className={`${btnPrimary} mt-6`}>Go to your trips</Link>
    </PageShell>
  );
}
