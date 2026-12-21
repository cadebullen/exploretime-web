// A few useful phrases by language, with a pronunciation for non-Latin
// scripts. Keyed by the first language listed for a country in
// lib/countries.js (lower case).

const P = ["Hello", "Thank you", "Please", "Excuse me", "Do you speak English?", "The bill, please", "How much is it?"];

const row = (...pairs) => pairs.map((p, i) => (Array.isArray(p) ? { en: P[i], say: p[0], sound: p[1] } : { en: P[i], say: p }));

export const PHRASES = {
  spanish: row("Hola", "Gracias", "Por favor", "Disculpe", "¿Habla inglés?", "La cuenta, por favor", "¿Cuánto cuesta?"),
  french: row("Bonjour", "Merci", "S'il vous plaît", "Excusez-moi", "Parlez-vous anglais ?", "L'addition, s'il vous plaît", "C'est combien ?"),
  italian: row("Buongiorno", "Grazie", "Per favore", "Mi scusi", "Parla inglese?", "Il conto, per favore", "Quanto costa?"),
  german: row("Guten Tag", "Danke", "Bitte", "Entschuldigung", "Sprechen Sie Englisch?", "Die Rechnung, bitte", "Wie viel kostet das?"),
  portuguese: row("Olá", "Obrigado (Obrigada if you're a woman)", "Por favor", "Com licença", "Fala inglês?", "A conta, por favor", "Quanto custa?"),
  dutch: row("Hallo", "Dank u wel", "Alstublieft", "Pardon", "Spreekt u Engels?", "De rekening, alstublieft", "Hoeveel kost het?"),
  swedish: row("Hej", "Tack", "Snälla", "Ursäkta", "Pratar du engelska?", "Kan jag få notan?", "Hur mycket kostar det?"),
  czech: row("Dobrý den", "Děkuji", "Prosím", "Promiňte", "Mluvíte anglicky?", "Zaplatím, prosím", "Kolik to stojí?"),
  polish: row("Dzień dobry", "Dziękuję", "Proszę", "Przepraszam", "Mówi pan/pani po angielsku?", "Poproszę rachunek", "Ile to kosztuje?"),
  croatian: row("Dobar dan", "Hvala", "Molim", "Oprostite", "Govorite li engleski?", "Račun, molim", "Koliko košta?"),
  turkish: row("Merhaba", "Teşekkür ederim", "Lütfen", "Affedersiniz", "İngilizce biliyor musunuz?", "Hesap, lütfen", "Ne kadar?"),
  vietnamese: row("Xin chào", "Cảm ơn", "Làm ơn", "Xin lỗi", "Bạn có nói tiếng Anh không?", "Tính tiền", "Bao nhiêu tiền?"),
  indonesian: row("Halo", "Terima kasih", "Tolong", "Permisi", "Bisa bahasa Inggris?", "Minta bonnya", "Berapa harganya?"),
  greek: row(
    ["Γειά σας", "YAH-sas"],
    ["Ευχαριστώ", "ef-kha-ree-STOH"],
    ["Παρακαλώ", "pa-ra-ka-LOH"],
    ["Συγγνώμη", "see-GNOH-mee"],
    ["Μιλάτε αγγλικά;", "mee-LA-teh ang-lee-KA"],
    ["Τον λογαριασμό, παρακαλώ", "ton lo-ghar-yaz-MOH, pa-ra-ka-LOH"],
    ["Πόσο κάνει;", "POH-so KA-nee"],
  ),
  japanese: row(
    ["こんにちは", "Konnichiwa"],
    ["ありがとうございます", "Arigatō gozaimasu"],
    ["お願いします", "Onegaishimasu"],
    ["すみません", "Sumimasen"],
    ["英語を話せますか？", "Eigo o hanasemasu ka?"],
    ["お会計お願いします", "Okaikei onegaishimasu"],
    ["いくらですか？", "Ikura desu ka?"],
  ),
  mandarin: row(
    ["你好", "Nǐ hǎo"],
    ["谢谢", "Xièxie"],
    ["请", "Qǐng"],
    ["不好意思", "Bù hǎoyìsi"],
    ["你会说英语吗？", "Nǐ huì shuō Yīngyǔ ma?"],
    ["买单", "Mǎidān"],
    ["多少钱？", "Duōshao qián?"],
  ),
  korean: row(
    ["안녕하세요", "Annyeonghaseyo"],
    ["감사합니다", "Gamsahamnida"],
    ["부탁합니다", "Butakamnida"],
    ["저기요", "Jeogiyo"],
    ["영어 하세요?", "Yeongeo haseyo?"],
    ["계산서 주세요", "Gyesanseo juseyo"],
    ["얼마예요?", "Eolmayeyo?"],
  ),
  thai: row(
    ["สวัสดีครับ / ค่ะ", "Sawasdee khrap (men) / kha (women)"],
    ["ขอบคุณครับ / ค่ะ", "Khop khun khrap / kha"],
    ["กรุณา", "Karuna"],
    ["ขอโทษครับ / ค่ะ", "Kho thot khrap / kha"],
    ["พูดภาษาอังกฤษได้ไหม", "Phut phasa angkrit dai mai?"],
    ["เช็คบิล", "Chek bin"],
    ["เท่าไหร่", "Thao rai?"],
  ),
  arabic: row(
    ["مرحبا", "Marhaban"],
    ["شكرا", "Shukran"],
    ["من فضلك", "Min fadlak"],
    ["لو سمحت", "Law samaht"],
    ["هل تتكلم الإنجليزية؟", "Hal tatakallam al-ingliziyya?"],
    ["الحساب من فضلك", "Al-hisab min fadlak"],
    ["بكم؟", "Bikam?"],
  ),
  hebrew: row(
    ["שלום", "Shalom"],
    ["תודה", "Toda"],
    ["בבקשה", "Bevakasha"],
    ["סליחה", "Slicha"],
    ["אתה מדבר אנגלית?", "Ata medaber anglit?"],
    ["חשבון, בבקשה", "Cheshbon, bevakasha"],
    ["כמה זה עולה?", "Kama ze ole?"],
  ),
  hindi: row(
    ["नमस्ते", "Namaste"],
    ["धन्यवाद", "Dhanyavaad"],
    ["कृपया", "Kripya"],
    ["माफ़ कीजिए", "Maaf kijiye"],
    ["क्या आप अंग्रेज़ी बोलते हैं?", "Kya aap angrezi bolte hain?"],
    ["बिल दीजिए", "Bill dijiye"],
    ["कितना है?", "Kitna hai?"],
  ),
};

const CODES = { spanish: "es", french: "fr", italian: "it", german: "de", portuguese: "pt", dutch: "nl", swedish: "sv", czech: "cs", polish: "pl", croatian: "hr", turkish: "tr", vietnamese: "vi", indonesian: "id", greek: "el", japanese: "ja", mandarin: "zh", korean: "ko", thai: "th", arabic: "ar", hebrew: "he", hindi: "hi" };

const ALIASES = { chinese: "mandarin", "standard chinese": "mandarin", castilian: "spanish", flemish: "dutch", bahasa: "indonesian" };

// { language, phrases } for a country's main language, null for English
// or a language we don't have.
export function phrasesFor(languages) {
  if (!languages) return null;
  const first = String(languages).split(/[,(/]/)[0].trim().toLowerCase();
  if (!first || first === "english") return null;
  const key = ALIASES[first] ?? first;
  if (!PHRASES[key]) return null;
  return { language: first.charAt(0).toUpperCase() + first.slice(1), code: CODES[key], phrases: PHRASES[key] };
}
