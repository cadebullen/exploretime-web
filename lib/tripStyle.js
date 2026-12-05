// Trip style: the four questions that shape suggestions (vibe, budget,
// social, interests), shared by trip setup, the day page and Recommendations.

export const TOTAL_STEPS = 4;
export const BUDGET_OPTIONS = [
  {
    value: "ultra-low",
    label: "The Backpacker",
    description:
      "Prioritizes free activities, and the minimum spend; every dollar counts.",
  },
  {
    value: "low",
    label: "The Practical",
    description:
      "Leans towards budget-friendly options but open to occasional splurges. Willing to pay for safety, privacy, unique experiences, and basic comforts but avoids needless luxury or tourist traps.",
  },
  {
    value: "hybrid",
    label: "The Balanced",
    description:
      "Values a mix of budget and premium experiences, seeking good value but open to spending more for memorable or unique activities. The idea is also to spend massive amounts on specific / unforgettable experiences while being budget conscious for the rest.",
  },
  {
    value: "high",
    label: "The Luxury Seeker",
    description:
      "Prioritizes high-end experiences, fine dining, and premium activities. Willing to spend more for exclusivity, comfort, and unique offerings that enhance the overall travel experience.",
  },
  {
    value: "ultra-high",
    label: "The Extravagant",
    description:
      "Seeks out the most luxurious and exclusive experiences, often with a focus on status and indulgence. Willing to spend lavishly for once-in-a-lifetime activities, private tours, and top-tier services that epitomize opulence.",
  },
];

export const SOCIAL_OPTIONS = [
  {
    value: "solo",
    label: "The Lone Wolf",
    description:
      "Prioritizes deep isolation, quiet self-reflection, and avoiding crowds. Ideal for complete digital detoxes, empty trails, and silent cabins.",
  },
  {
    value: "low",
    label: "The Quiet Observer",
    description:
      "Enjoys being around a local atmosphere but prefers private accommodations and independent exploration without enforced interactions.",
  },
  {
    value: "moderate",
    label: "The Balanced Mingler",
    description:
      "Comfortable navigating public spaces and open to casual chats with locals or fellow travelers, but values having a private retreat at night.",
  },
  {
    value: "high",
    label: "The Social Butterfly",
    description:
      "Thrives on group dynamics. Prefers lively hostels, shared tours, busy walking streets, and experiences where meeting new people is part of the itinerary.",
  },
  {
    value: "ultra-high",
    label: "The Festival Head",
    description:
      "Seeks maximum energy, massive crowds, and non-stop collective experiences. Built for concert weeks, rowdy nightlife, and high-density events.",
  },
];

export const INTEREST_OPTIONS = [
  // CULTURE & HISTORY
  { id: "museums", label: "Museums & Galleries", cat: "culture" },
  { id: "history", label: "Castles & Ruins", cat: "culture" },
  { id: "architecture", label: "Architecture Walks", cat: "culture" },
  { id: "religion", label: "Shrines & Temples", cat: "culture" },
  { id: "literature", label: "Bookstores & Libraries", cat: "culture" },
  { id: "theatre", label: "Plays & Live Theater", cat: "culture" },
  { id: "cemeteries", label: "Historic Cemeteries", cat: "culture" },

  // NATURE & ADVENTURE
  { id: "hiking", label: "Mountain Hiking", cat: "nature" },
  { id: "national_parks", label: "National Parks", cat: "nature" },
  { id: "wildlife", label: "Safaris & Wildlife", cat: "nature" },
  { id: "caves", label: "Caves & Canyons", cat: "nature" },
  { id: "extreme", label: "Skydiving & Bungee", cat: "nature" },
  { id: "camping", label: "Off-Grid Camping", cat: "nature" },
  { id: "stargazing", label: "Dark-Sky Stargazing", cat: "nature" },
  { id: "roadtrips", label: "Scenic Byways", cat: "nature" },

  // COASTAL & WELLNESS
  { id: "beaches", label: "Beach Lounging", cat: "leisure" },
  { id: "surfing", label: "Surfing & Watersports", cat: "leisure" },
  { id: "diving", label: "Scuba & Snorkeling", cat: "leisure" },
  { id: "cruises", label: "Boat Charters", cat: "leisure" },
  { id: "hot_springs", label: "Natural Hot Springs", cat: "leisure" },
  { id: "spa", label: "Luxury Spa Treatment", cat: "leisure" },
  { id: "yoga", label: "Yoga & Meditation", cat: "leisure" },
  { id: "gardens", label: "Botanical Gardens", cat: "leisure" },

  // FOOD & ENTERTAINMENT
  { id: "fine_dining", label: "Michelin & Fine Dining", cat: "social" },
  { id: "street_food", label: "Local Street Markets", cat: "social" },
  { id: "wine", label: "Vineyard Tastings", cat: "social" },
  { id: "cafes", label: "Specialty Cafe Hopping", cat: "social" },
  { id: "clubs", label: "Nightclubs & Techno", cat: "social" },
  { id: "concerts", label: "Live Music & Gigs", cat: "social" },
  { id: "festivals", label: "Cultural Festivals", cat: "social" },
  { id: "shopping", label: "Vintage & Boutiques", cat: "social" },
];

export const VIBE_OPTIONS = [
  {
    value: "slow-mindful",
    label: "Slow & Mindful",
    description:
      "Focused on resetting, disconnecting, and absorbing local culture at a relaxed pace.",
  },
  {
    value: "fast-electric",
    label: "Fast-Paced & Electric",
    description:
      "Centered around movement, culture, and nightlife with a packed schedule.",
  },
  {
    value: "coastal-sunny",
    label: "Sun-Drenched & Coastal",
    description: "Emphasizes beach, ocean, and sunny outdoor activities.",
  },
  {
    value: "raw-nature",
    label: "Raw Nature",
    description:
      "For travelers drawn to landscapes, hiking, and nature immersion.",
  },
  {
    value: "high-octane",
    label: "High Octane",
    description:
      "Luxury aesthetics with focus on high-end dining, shopping, and nightlife.",
  },
  {
    value: "romantic-cozy",
    label: "Romantic & Cozy",
    description: "Intimate experiences, cozy cafes, and romantic settings.",
  },
];

export const DEFAULT_PROFILE = {
  vibe: "slow-mindful",
  budget: "low",
  social: "moderate",
  interests: ["museums", "cafes"],
};

export const STEP_TITLES = [
  "What is your travel vibe?",
  "What is your budget style?",
  "How social do you want activities to be?",
  "What types of activities do you enjoy?",
];

export function normalizeProfile(profile) {
  const legacyVibeMap = {
    relaxed: "slow-mindful",
    adventurous: "raw-nature",
    balanced: "slow-mindful",
  };
  const legacyBudgetMap = { budget: "low", flexible: "hybrid" };
  const legacySocialMap = { balanced: "moderate", social: "high" };

  const vibe = legacyVibeMap[profile?.vibe] ?? profile?.vibe ?? "slow-mindful";
  const budget = legacyBudgetMap[profile?.budget] ?? profile?.budget ?? "low";
  const social =
    legacySocialMap[profile?.social] ?? profile?.social ?? "moderate";

  const interests = Array.isArray(profile?.interests)
    ? profile.interests
    : ["museums", "cafes"];
  const normalizedInterests = interests.map((item) => {
    if (typeof item === "string") {
      if (INTEREST_OPTIONS.some((opt) => opt.id === item)) return item;
      const byCategory = {
        food: "cafes",
        culture: "museums",
        outdoors: "hiking",
        shopping: "shopping",
        leisure: "beaches",
      };
      return byCategory[item.toLowerCase()] ?? "museums";
    }
    return "museums";
  });

  return { vibe, budget, social, interests: [...new Set(normalizedInterests)] };
}
