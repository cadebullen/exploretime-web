import Link from "next/link";

// Site footer from the design.
const GROUPS = [
  ["Plan", [["/trips", "Your trips"], ["/trips/new", "Add a trip"], ["/recommendations", "Recommendations"], ["/flights", "Flights"]]],
  ["Share", [["/community", "Community"], ["/top-trips", "Top trips"], ["/explore", "Explore map"]]],
  ["ExploreTime", [["/settings", "Settings"], ["/notifications", "Notifications"], ["/search", "Search"]]],
];

export default function Footer() {
  return (
    <footer className="mt-auto bg-header font-sans text-[#C7D2DD] print:hidden">
      <div className="mx-auto flex max-w-[1280px] min-[1800px]:max-w-[1600px] flex-wrap justify-between gap-10 px-4 sm:px-8 pb-9 pt-11">
        <div className="flex-[1_1_260px]">
          <p className="font-display text-4xl font-black text-[#F1F4F2]">ExploreTime</p>
          <p className="mt-2 max-w-[36ch] leading-normal">
            Plan the trip, share what you found, and pick up ideas from people
            who&apos;ve been.
          </p>
        </div>
        {GROUPS.map(([name, links]) => (
          <nav key={name} aria-label={name} className="flex flex-col gap-2.5">
            <strong className="text-[#F1F4F2]">{name}</strong>
            {links.map(([href, text]) => (
              <Link key={href} href={href} className="text-[#C7D2DD] underline hover:text-[#F1F4F2]">
                {text}
              </Link>
            ))}
          </nav>
        ))}
      </div>
      <div className="mx-auto flex max-w-[1280px] min-[1800px]:max-w-[1600px] flex-wrap justify-between gap-3 border-t border-[#2B3E5C] px-4 sm:px-8 pb-7 pt-4 text-sm">
        <span>© {new Date().getFullYear()} ExploreTime</span>
        <span className="flex gap-5">
          <Link href="/privacy" className="text-[#C7D2DD] underline hover:text-[#F1F4F2]">
            Privacy policy
          </Link>
          <Link href="/terms" className="text-[#C7D2DD] underline hover:text-[#F1F4F2]">
            Terms of service
          </Link>
        </span>
      </div>
    </footer>
  );
}
