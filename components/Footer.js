import Link from "next/link";

// Site footer from the design. Links are added as their pages are built.
export default function Footer() {
  return (
    <footer className="mt-auto bg-header font-sans text-[#C7D2DD] print:hidden">
      <div className="mx-auto flex max-w-[1280px] flex-wrap justify-between gap-10 px-8 pb-9 pt-11">
        <div className="flex-[1_1_260px]">
          <p className="font-display text-4xl font-black text-[#F1F4F2]">ExploreTime</p>
          <p className="mt-2 max-w-[36ch] leading-normal">
            Plan the trip day by day, check the practical details, and keep
            everything in one place.
          </p>
        </div>
        <nav aria-label="Plan" className="flex flex-col gap-2.5">
          <strong className="text-[#F1F4F2]">Plan</strong>
          <Link href="/home" className="text-[#C7D2DD] underline hover:text-[#F1F4F2]">
            Your trips
          </Link>
          <Link href="/onboarding" className="text-[#C7D2DD] underline hover:text-[#F1F4F2]">
            Add a trip
          </Link>
        </nav>
      </div>
      <div className="mx-auto flex max-w-[1280px] flex-wrap justify-between gap-3 border-t border-[#2B3E5C] px-8 pb-7 pt-4 text-sm">
        <span>© {new Date().getFullYear()} ExploreTime</span>
      </div>
    </footer>
  );
}
