const TAMIL_REGEX = /[\u0B80-\u0BFF]/;
const DEVANAGARI_REGEX = /[\u0900-\u097F]/;

const HINGLISH_MARKERS = [
  'haan', 'han', 'ha ', 'nahi', 'nahin', 'naa', 'kal', 'parso', 'parson', 'aaj',
  'subah', 'dopahar', 'dopaher', 'shaam', 'sham', 'bhej', 'bhejo', 'bhejna',
  'chahiye', 'chahie', 'ghar', 'galat', 'sahi', 'paas', 'ke paas', 'theek', 'thik',
  'bhaiya', 'bhai', 'mat', 'khao', 'dimaag', 'dimag', 'bekaar', 'bekar', 'pagal',
  'kya', 'kyun', 'kyu', 'kaun', 'jeeta', 'accha', 'acha', 'batao', 'lunga', 'lungi',
  'karo', 'karta', 'karti', 'sakta', 'sakti', 'tha', 'thi', 'hain', 'hai', 'mein',
  'wapas', 'mera', 'maine', 'hi', 'band', 'abhi', 'le jao', 'toh', 'do', 'pehle',
  'pe ', 'se ', 'ko ', 'ka ', 'ki ', 'ho ', 'de ', 'rakh', 'diya', 'kiya', 'aao',
  'aa jao', 'rupay', 'paisa', 'paise', 'baad', 'baar', 'mujhe', 'apna', 'dedo',
];

const ENGLISH_STRONG_MARKERS = [
  'please', 'tomorrow', 'afternoon', 'morning', 'evening', 'deliver', 'delivery',
  'address', 'wrong', 'missing', 'house', 'flat', 'apartment', 'street', 'landmark',
  'pincode', 'travelling', 'traveling', 'missed', 'sorry', 'want', 'anymore', 'return',
  'cancel', 'never', 'ordered', 'online', 'instead', 'discount', 'refund', 'cricket',
  'score', 'recommend', 'phone', 'useless', 'idiots', 'worst', 'company', 'hell',
  'correct', 'yes', 'works', 'come', 'send', 'today', 'day after',
];

/**
 * Detects language among: 'en' | 'hi' | 'hinglish' | 'ta'.
 */
export function detectLanguage(text, fallback = 'en') {
  const raw = String(text || '').trim();
  if (!raw) return fallback;

  // Bare STOP token preserves existing conversation language
  if (/^stop[.!\s]*$/i.test(raw)) return fallback;

  if (TAMIL_REGEX.test(raw)) return 'ta';
  if (DEVANAGARI_REGEX.test(raw)) return 'hi';

  const lower = ` ${raw.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  let hinglishScore = 0;
  for (const m of HINGLISH_MARKERS) {
    if (m.includes(' ')) {
      if (lower.includes(m)) hinglishScore += 2;
    } else if (new RegExp(`\\b${m}\\b`).test(lower)) {
      hinglishScore += 1.2;
    }
  }

  let englishScore = 0;
  for (const m of ENGLISH_STRONG_MARKERS) {
    if (new RegExp(`\\b${m}\\b`).test(lower)) englishScore += 1.1;
  }

  // Hinglish often mixes "address", "pincode", "landmark", "stop", "UPI" with Hindi grammar words
  if (hinglishScore >= 2.2) return 'hinglish';
  if (hinglishScore >= 1.1 && hinglishScore >= englishScore * 0.6) return 'hinglish';
  if (englishScore > 0) return 'en';
  return fallback || 'en';
}

export function normalizeLangCode(lang) {
  const l = String(lang || '').toLowerCase();
  if (l === 'hindi' || l === 'hi') return 'hi';
  if (l === 'hinglish' || l === 'hi-en') return 'hinglish';
  if (l === 'tamil' || l === 'ta') return 'ta';
  return 'en';
}

export function displayLanguageName(lang) {
  switch (normalizeLangCode(lang)) {
    case 'hi':
      return 'Hindi';
    case 'hinglish':
      return 'Hinglish';
    case 'ta':
      return 'Tamil';
    default:
      return 'English';
  }
}
