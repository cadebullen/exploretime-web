// Practical facts per country, matched from the last part of a trip's
// destination ("Miami, FL, USA" → USA). Used for the currency converter's
// default and the Good to know card. Tipping is a short, general guide.

const COUNTRIES = [
  { names: ["usa", "united states", "united states of america", "us"], currency: "USD", languages: "English", plugs: "A, B", voltage: "120 V", tipping: "Expected: 15–20% at restaurants, $1–2 per drink at bars", emergency: "911", drives: "right" },
  { names: ["canada"], currency: "CAD", languages: "English, French", plugs: "A, B", voltage: "120 V", tipping: "Expected: 15–20% at restaurants", emergency: "911", drives: "right" },
  { names: ["mexico", "méxico"], currency: "MXN", languages: "Spanish", plugs: "A, B", voltage: "127 V", tipping: "10–15% at restaurants", emergency: "911", drives: "right" },
  { names: ["united kingdom", "uk", "england", "scotland", "wales", "northern ireland"], currency: "GBP", languages: "English", plugs: "G", voltage: "230 V", tipping: "Around 10–12.5% at restaurants if service isn't included", emergency: "999 or 112", drives: "left" },
  { names: ["ireland"], currency: "EUR", languages: "English, Irish", plugs: "G", voltage: "230 V", tipping: "Around 10% at restaurants if service isn't included", emergency: "112 or 999", drives: "left" },
  { names: ["france"], currency: "EUR", languages: "French", plugs: "C, E", voltage: "230 V", tipping: "Service is included; rounding up is a nice extra", emergency: "112", drives: "right" },
  { names: ["spain", "españa"], currency: "EUR", languages: "Spanish (plus Catalan, Galician, Basque regionally)", plugs: "C, F", voltage: "230 V", tipping: "Not expected; rounding up or 5–10% for good service", emergency: "112", drives: "right" },
  { names: ["portugal"], currency: "EUR", languages: "Portuguese", plugs: "C, F", voltage: "230 V", tipping: "Not expected; 5–10% for good service", emergency: "112", drives: "right" },
  { names: ["italy", "italia"], currency: "EUR", languages: "Italian", plugs: "C, F, L", voltage: "230 V", tipping: "Not expected; a cover charge (coperto) is common", emergency: "112", drives: "right" },
  { names: ["germany", "deutschland"], currency: "EUR", languages: "German", plugs: "C, F", voltage: "230 V", tipping: "Round up or add 5–10% at restaurants", emergency: "112", drives: "right" },
  { names: ["netherlands", "the netherlands", "holland"], currency: "EUR", languages: "Dutch", plugs: "C, F", voltage: "230 V", tipping: "Not expected; rounding up is common", emergency: "112", drives: "right" },
  { names: ["belgium"], currency: "EUR", languages: "Dutch, French, German", plugs: "C, E", voltage: "230 V", tipping: "Service is included; rounding up is fine", emergency: "112", drives: "right" },
  { names: ["switzerland"], currency: "CHF", languages: "German, French, Italian, Romansh", plugs: "C, J", voltage: "230 V", tipping: "Service is included; rounding up is common", emergency: "112", drives: "right" },
  { names: ["austria", "österreich"], currency: "EUR", languages: "German", plugs: "C, F", voltage: "230 V", tipping: "Round up or add 5–10%", emergency: "112", drives: "right" },
  { names: ["greece"], currency: "EUR", languages: "Greek", plugs: "C, F", voltage: "230 V", tipping: "Round up or add 5–10%", emergency: "112", drives: "right" },
  { names: ["czechia", "czech republic"], currency: "CZK", languages: "Czech", plugs: "C, E", voltage: "230 V", tipping: "Around 10% at restaurants", emergency: "112", drives: "right" },
  { names: ["poland"], currency: "PLN", languages: "Polish", plugs: "C, E", voltage: "230 V", tipping: "Around 10% at restaurants", emergency: "112", drives: "right" },
  { names: ["hungary"], currency: "HUF", languages: "Hungarian", plugs: "C, F", voltage: "230 V", tipping: "10–15% unless service is included", emergency: "112", drives: "right" },
  { names: ["sweden"], currency: "SEK", languages: "Swedish", plugs: "C, F", voltage: "230 V", tipping: "Not expected; rounding up is fine", emergency: "112", drives: "right" },
  { names: ["norway"], currency: "NOK", languages: "Norwegian", plugs: "C, F", voltage: "230 V", tipping: "Not expected; rounding up is fine", emergency: "112", drives: "right" },
  { names: ["denmark"], currency: "DKK", languages: "Danish", plugs: "C, E, F, K", voltage: "230 V", tipping: "Service is included", emergency: "112", drives: "right" },
  { names: ["finland"], currency: "EUR", languages: "Finnish, Swedish", plugs: "C, F", voltage: "230 V", tipping: "Not expected", emergency: "112", drives: "right" },
  { names: ["iceland"], currency: "ISK", languages: "Icelandic", plugs: "C, F", voltage: "230 V", tipping: "Not expected", emergency: "112", drives: "right" },
  { names: ["croatia"], currency: "EUR", languages: "Croatian", plugs: "C, F", voltage: "230 V", tipping: "Around 10% for good service", emergency: "112", drives: "right" },
  { names: ["turkey", "türkiye"], currency: "TRY", languages: "Turkish", plugs: "C, F", voltage: "230 V", tipping: "Around 10% at restaurants", emergency: "112", drives: "right" },
  { names: ["japan"], currency: "JPY", languages: "Japanese", plugs: "A, B", voltage: "100 V", tipping: "Not done; it can cause confusion", emergency: "110 police, 119 fire/ambulance", drives: "left" },
  { names: ["south korea", "korea", "republic of korea"], currency: "KRW", languages: "Korean", plugs: "C, F", voltage: "220 V", tipping: "Not expected", emergency: "112 police, 119 fire/ambulance", drives: "right" },
  { names: ["china"], currency: "CNY", languages: "Mandarin Chinese", plugs: "A, C, I", voltage: "220 V", tipping: "Not expected", emergency: "110 police, 120 ambulance, 119 fire", drives: "right" },
  { names: ["hong kong"], currency: "HKD", languages: "Cantonese, English", plugs: "G", voltage: "220 V", tipping: "A 10% service charge is common; extra is optional", emergency: "999", drives: "left" },
  { names: ["taiwan"], currency: "TWD", languages: "Mandarin Chinese", plugs: "A, B", voltage: "110 V", tipping: "Not expected; restaurants may add 10%", emergency: "110 police, 119 fire/ambulance", drives: "right" },
  { names: ["thailand"], currency: "THB", languages: "Thai", plugs: "A, B, C, O", voltage: "220 V", tipping: "Not expected; small tips appreciated", emergency: "191 police, 1669 ambulance", drives: "left" },
  { names: ["vietnam", "viet nam"], currency: "VND", languages: "Vietnamese", plugs: "A, C", voltage: "220 V", tipping: "Not expected; small tips appreciated", emergency: "113 police, 115 ambulance", drives: "right" },
  { names: ["singapore"], currency: "SGD", languages: "English, Malay, Mandarin, Tamil", plugs: "G", voltage: "230 V", tipping: "Not expected; a 10% service charge is common", emergency: "999 police, 995 ambulance", drives: "left" },
  { names: ["malaysia"], currency: "MYR", languages: "Malay, English", plugs: "G", voltage: "240 V", tipping: "Not expected", emergency: "999", drives: "left" },
  { names: ["indonesia"], currency: "IDR", languages: "Indonesian", plugs: "C, F", voltage: "230 V", tipping: "Not expected; 5–10% in tourist areas", emergency: "112", drives: "left" },
  { names: ["philippines"], currency: "PHP", languages: "Filipino, English", plugs: "A, B, C", voltage: "220 V", tipping: "Around 10% if no service charge", emergency: "911", drives: "right" },
  { names: ["india"], currency: "INR", languages: "Hindi, English and many regional languages", plugs: "C, D, M", voltage: "230 V", tipping: "Around 10% at restaurants", emergency: "112", drives: "left" },
  { names: ["united arab emirates", "uae"], currency: "AED", languages: "Arabic, English widely used", plugs: "G", voltage: "230 V", tipping: "10–15% if service isn't included", emergency: "999 police, 998 ambulance", drives: "right" },
  { names: ["israel"], currency: "ILS", languages: "Hebrew, Arabic", plugs: "C, H", voltage: "230 V", tipping: "Expected: 10–15% at restaurants", emergency: "100 police, 101 ambulance", drives: "right" },
  { names: ["egypt"], currency: "EGP", languages: "Arabic", plugs: "C, F", voltage: "220 V", tipping: "Expected in many situations; 10–15% at restaurants", emergency: "122 police, 123 ambulance", drives: "right" },
  { names: ["morocco"], currency: "MAD", languages: "Arabic, Berber, French", plugs: "C, E", voltage: "220 V", tipping: "Around 10% at restaurants", emergency: "19 police, 15 ambulance", drives: "right" },
  { names: ["south africa"], currency: "ZAR", languages: "11 official languages incl. English, Zulu, Xhosa, Afrikaans", plugs: "C, D, M, N", voltage: "230 V", tipping: "Expected: 10–15% at restaurants", emergency: "10111 police, 112 from mobiles", drives: "left" },
  { names: ["kenya"], currency: "KES", languages: "Swahili, English", plugs: "G", voltage: "240 V", tipping: "Around 10% at restaurants", emergency: "999 or 112", drives: "left" },
  { names: ["australia"], currency: "AUD", languages: "English", plugs: "I", voltage: "230 V", tipping: "Not expected; 10% for great service", emergency: "000", drives: "left" },
  { names: ["new zealand"], currency: "NZD", languages: "English, Māori", plugs: "I", voltage: "230 V", tipping: "Not expected", emergency: "111", drives: "left" },
  { names: ["brazil", "brasil"], currency: "BRL", languages: "Portuguese", plugs: "C, N", voltage: "127 V or 220 V (varies by city)", tipping: "A 10% service charge is usually added", emergency: "190 police, 192 ambulance", drives: "right" },
  { names: ["argentina"], currency: "ARS", languages: "Spanish", plugs: "C, I", voltage: "220 V", tipping: "Around 10% at restaurants", emergency: "911", drives: "right" },
  { names: ["chile"], currency: "CLP", languages: "Spanish", plugs: "C, L", voltage: "220 V", tipping: "10% is customary (often suggested on the bill)", emergency: "133 police, 131 ambulance", drives: "right" },
  { names: ["colombia"], currency: "COP", languages: "Spanish", plugs: "A, B", voltage: "110 V", tipping: "A 10% service charge is often suggested", emergency: "123", drives: "right" },
  { names: ["peru", "perú"], currency: "PEN", languages: "Spanish, Quechua", plugs: "A, C", voltage: "220 V", tipping: "Around 10% at restaurants", emergency: "105 police, 116 fire", drives: "right" },
  { names: ["costa rica"], currency: "CRC", languages: "Spanish", plugs: "A, B", voltage: "120 V", tipping: "A 10% service charge is included by law", emergency: "911", drives: "right" },
];

const BY_NAME = new Map(COUNTRIES.flatMap((c) => c.names.map((n) => [n, c])));

const CURRENCY_NAMES = {
  USD: "US dollar", CAD: "Canadian dollar", MXN: "Mexican peso", GBP: "British pound",
  EUR: "euro", CHF: "Swiss franc", CZK: "Czech koruna", PLN: "Polish złoty",
  HUF: "Hungarian forint", SEK: "Swedish krona", NOK: "Norwegian krone",
  DKK: "Danish krone", ISK: "Icelandic króna", TRY: "Turkish lira", JPY: "Japanese yen",
  KRW: "South Korean won", CNY: "Chinese yuan", HKD: "Hong Kong dollar",
  TWD: "New Taiwan dollar", THB: "Thai baht", VND: "Vietnamese đồng",
  SGD: "Singapore dollar", MYR: "Malaysian ringgit", IDR: "Indonesian rupiah",
  PHP: "Philippine peso", INR: "Indian rupee", AED: "UAE dirham",
  ILS: "Israeli shekel", EGP: "Egyptian pound", MAD: "Moroccan dirham",
  ZAR: "South African rand", KES: "Kenyan shilling", AUD: "Australian dollar",
  NZD: "New Zealand dollar", BRL: "Brazilian real", ARS: "Argentine peso",
  CLP: "Chilean peso", COP: "Colombian peso", PEN: "Peruvian sol",
  CRC: "Costa Rican colón",
};

export const CURRENCY_CODES = Object.keys(CURRENCY_NAMES);

export function currencyName(code) {
  return CURRENCY_NAMES[code] ?? code;
}

// The country facts for a destination, or null when the country isn't known.
export function countryFor(destination) {
  const parts = String(destination ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    const hit = BY_NAME.get(parts[i]);
    if (hit) return { ...hit, name: destination.split(",")[i].trim() };
  }
  return null;
}
