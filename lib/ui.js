// Shared class names for the ExploreTime design system, so pages stay
// consistent: pill buttons at least 44px tall, token colors, field styles.

export const btnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-lagoon px-5 font-bold text-white no-underline hover:opacity-90 disabled:opacity-40";
export const btnInk =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-ink-surface px-5 font-bold text-[#F1F4F2] no-underline hover:opacity-90 disabled:opacity-40";
export const btnMarigold =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-marigold px-5 font-bold text-[#132238] no-underline hover:opacity-90 disabled:opacity-40";
export const btnOutline =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-link px-5 font-bold text-link no-underline hover:bg-lagoon-tint disabled:opacity-40 disabled:hover:bg-transparent";
export const btnQuiet =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line px-5 font-semibold text-ink no-underline hover:border-ink disabled:opacity-40";

export const input =
  "w-full rounded-sm border border-field-border bg-surface px-3 py-2.5 text-base text-ink placeholder-ink-muted";
export const label = "text-sm font-semibold";

export const card = "rounded-md border border-line bg-surface p-[22px]";
export const inkCard = "rounded-md bg-ink-surface p-[22px] text-[#F1F4F2]";

export const h1 = "font-display text-[clamp(44px,6vw,64px)] font-extrabold leading-none";
export const h2 = "text-lg font-bold";

export const chipOn = "border-marigold bg-marigold text-[#132238]";
export const chipOff = "border-line bg-surface text-ink hover:border-ink";
export const chip = (on) =>
  `min-h-11 rounded-full border px-4 text-[15px] font-semibold ${on ? chipOn : chipOff}`;

export const bookedChip =
  "inline-flex items-center gap-1.5 rounded-full bg-booked-tint px-2.5 py-1 text-sm font-bold text-lagoon-deep";
export const toBookChip =
  "inline-flex items-center rounded-full bg-marigold-tint px-2.5 py-1 text-sm font-bold text-marigold-ink";
