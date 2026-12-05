// Shared helpers for the tests.
export function resetStorage() {
  localStorage.clear();
}

// A trip starting `offset` days from today, `length` days long.
export function tripFields({ city = "Lisbon, Portugal", offset = 10, length = 3, placeId = "place-lisbon" } = {}) {
  const start = new Date();
  start.setHours(12, 0, 0, 0);
  start.setDate(start.getDate() + offset);
  const end = new Date(start);
  end.setDate(end.getDate() + length - 1);
  return { destination: city, placeId, startDate: start.toISOString(), endDate: end.toISOString() };
}

export const stop = (id, timeBlock = "Morning", extra = {}) => ({ id, name: `Place ${id}`, address: `${id} Street`, timeBlock, category: "Culture", ...extra });
