import { initials } from "@/lib/travelers";

// A person's picture, or their initials on marigold when they have none.
export default function Avatar({ profile, size = 40, className = "" }) {
  const name = profile?.display_name || profile?.username || "";
  const style = { width: size, height: size };
  if (profile?.avatar_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={profile.avatar_url} alt="" style={style} referrerPolicy="no-referrer" className={`shrink-0 rounded-full object-cover ${className}`} />;
  }
  return (
    <span
      aria-hidden="true"
      style={{ ...style, fontSize: Math.round(size * 0.38) }}
      className={`flex shrink-0 items-center justify-center rounded-full bg-marigold font-bold text-[#132238] ${className}`}
    >
      {initials(name) || "?"}
    </span>
  );
}
