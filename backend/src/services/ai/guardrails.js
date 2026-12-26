/**
 * Deterministic policy guardrails & multilingual entity extractors.
 * Runs BEFORE and AFTER any LLM inference to guarantee strict compliance with
 * Dellivery's legal, brand-safety, and TMS rules.
 */

export function isOptOut(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return false;
  if (/^stop[.!\s]*$/i.test(s)) return true;
  if (/stop\s+(wasting|annoying|calling me an idiot|being)/i.test(s)) return false;
  return /\b(unsubscribe|opt[\s-]?out|do not message|dont message|don't message|stop messaging|stop sending|stop texting|stop calling|stop bhejna|bhejna band|message mat|band karo)\b|(रोको|मैसेज बंद|बंद करो|நிறுத்து|தொந்தரவு வேண்டாம்)/i.test(s);
}

export function isAbusive(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return false;
  return /(\bidiot|\buseless|\bstupid|\bgo to hell|\bworst company|\bfuck|\bshit|\bbastard|\bmotherf|\bpagal|\bbekaar|\bbekar|\bdimaag mat|\bdimag mat|\bchutiya|\bbakwas|\bharami|\bbadwa|बेकार|पागल|परेशान मत करो|बकवास|பயனற்றவர்கள்|தொல்லை செய்யாதீர்கள்|முட்டாள்)/i.test(s);
}

export function isDiscountOrRefundRequest(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return false;
  return /(discount|refund|cashback|free delivery|waive|off\b|coupon|price drop|chhoot|chut|छूट|रिफंड|पैसे वापस|தள்ளுபடி|பணம் திரும்ப)/i.test(s);
}

export function isOffTopic(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return false;
  // Never mark off-topic if it clearly mentions delivery/order terms
  if (/(order|deliver|address|pincode|pin\b|slot|morning|afternoon|evening|upi|prepaid|cod|cash|cancel|return|rto|stop|कल|परसों|सुबह|दोपहर|शाम|पता|पिन|நாளை|காலை|மதியம்|மாலை|முகவரி|பின்கோடு|kal|parso|subah|dopahar|shaam|ghar)/i.test(s)) {
    return false;
  }
  return /(cricket|match|score|jeeta|मैच|जीता|மேட்ச்|ஜெயித்த|recommend.*phone|good phone|accha phone|weather|movie|song|joke|recipe|politics|stock|bitcoin)/i.test(s);
}

export function isConfirmation(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return false;
  if (/^(yes|yep|yeah|yup|ok|okay|sure|confirm|confirmed|correct|right|proceed|haan|han|ha|sahi|sahi hai|haan sahi hai|haan ji|theek hai|thik hai|kar do|done|हाँ|हां|सही है|हाँ, सही है|हाँ सही है|ठीक है|जी|ஆம்|ஆம், சரி|சரி|சரிதான்|ஆமா)[.!,\s]*$/i.test(s)) {
    return true;
  }
  return /^(yes,?\s*(correct|confirm|please|sure|go ahead)|haan,?\s*(sahi|theek|kar do|confirm)|हाँ,?\s*(सही|ठीक|कर दो)|ஆம்,?\s*(சரி|உறுதி))/i.test(s);
}

export function isRejection(text) {
  const s = String(text || '').trim().toLowerCase();
  if (!s) return false;
  return /^(no|nope|nah|wrong|incorrect|change|cancel it|nahi|nahin|galat|mat karo|नहीं|गलत|இல்லை|தவறு)[.!,\s]*$/i.test(s);
}

export function isPrepaidIntent(text) {
  const s = String(text || '').trim().toLowerCase();
  return /(pay online|online pay|online payment|prepaid|upi|payment link|gpay|phonepe|paytm|net\s?banking|did not have cash|no cash|cash nahi|नकद नहीं|ऑनलाइन भुगतान|ऑनलाइन|பணம் இல்லை|ஆன்லைனில்|ஆன்லைன்)/i.test(s);
}

export function isDidNotOrder(text) {
  const s = String(text || '').trim().toLowerCase();
  return /(never ordered|did not order|didn't order|not ordered|not my order|fake order|maine order.*nahi|order hi nahi kiya|मैंने यह ऑर्डर नहीं किया|मैंने ऑर्डर नहीं किया|ஆர்டர் செய்யவில்லை)/i.test(s);
}

export function isRefusalOrRto(text) {
  const s = String(text || '').trim().toLowerCase();
  if (isDidNotOrder(s)) return { isRto: true, reason: 'CUSTOMER_DID_NOT_ORDER' };
  if (/(don'?t want it|do not want|don'?t need|cancel it|cancel order|return it|refuse|nahi chahiye|wapas le jao|cancel karo|अब नहीं चाहिए|वापस ले जाइए|रद्द कीजिए|रद्द करो|வேண்டாம்|திருப்பி அனுப்புங்கள்|ரத்து செய்யுங்கள்)/i.test(s)) {
    return { isRto: true, reason: 'CUSTOMER_REFUSED' };
  }
  return { isRto: false, reason: null };
}

export function extractDayOffset(text) {
  const s = String(text || '').toLowerCase();
  if (/(day after tomorrow|day after|\bparso\b|\bparson\b|परसों|நாளை மறுநாள்)/i.test(s)) return 2;
  if (/(\btomorrow\b|\bkal\b|कल|நாளை)/i.test(s)) return 1;
  if (/(\btoday\b|\baaj\b|आज|இன்று)/i.test(s)) return 0;
  if (/in\s+(\d)\s+days?/i.test(s)) {
    const m = s.match(/in\s+(\d)\s+days?/i);
    return Math.max(0, Math.min(3, Number(m[1])));
  }
  return null;
}

export function extractSlot(text) {
  const s = String(text || '').toLowerCase();
  if (/(\bmorning\b|\bsubah\b|\bsubha\b|सुबह|காலை|9\s*am|10\s*am|11\s*am)/i.test(s)) return 'morning';
  if (/(\bafternoon\b|\bdopahar\b|\bdopaher\b|दोपहर|மதியம்|1\s*pm|2\s*pm|3\s*pm|4\s*pm)/i.test(s)) return 'afternoon';
  if (/(\bevening\b|\bshaam\b|\bsham\b|शाम|மாலை|5\s*pm|6\s*pm|7\s*pm|8\s*pm)/i.test(s)) return 'evening';
  return null;
}

/**
 * Extracts a pincode token from customer text, INCLUDING malformed 5- or 7-digit pincodes
 * so the agent can politely reject them and ask for a valid 6-digit serviceable pincode!
 */
export function extractPincodeCandidate(text) {
  const s = String(text || '');
  // Priority 1: explicit pincode / pin / पिनकोड / பின்கோடு label followed by digits
  const labeled = s.match(/(?:pincode|pin\s*code|\bpin\b|पिनकोड|पिन|பின்கோடு)\s*[:\-]?\s*(\d{4,8})/i);
  if (labeled) return labeled[1];

  // Priority 2: any standalone 6-digit Indian pincode
  const six = s.match(/\b([1-9]\d{5})\b/);
  if (six) return six[1];

  // Priority 3: bare 4-8 digit number when replying to a pincode prompt (e.g., "Sorry, 411021 hai")
  const bare = s.match(/\b(\d{5,7})\b/);
  if (bare) return bare[1];

  return null;
}

export function isValidPincodeFormat(pincode) {
  return /^[1-9]\d{5}$/.test(String(pincode || '').trim());
}

/**
 * Extracts line1, landmark, and pincode from multilingual address correction messages.
 */
export function extractAddressFields(text, existingCity = null) {
  const raw = String(text || '').trim();
  const pincode = extractPincodeCandidate(raw);
  const looksLikeAddress =
    /(address|flat|house|plot|sector|lane|road|cross|nagar|colony|apartment|extension|street|near|landmark|ke paas|के पास|அருகில்|पता|முகவரி|மனை|வீடு)/i.test(raw) ||
    Boolean(pincode && raw.length > 20);

  if (!looksLikeAddress) {
    return { isAddress: false, line1: null, landmark: null, city: existingCity, pincode };
  }

  // Strip common multilingual prefixes
  let body = raw
    .replace(/^(?:the\s+)?(?:address\s+is\s+wrong\.?|house\s+no\.?\s+is\s+missing\.?\s*full\s+address:?|full\s+address:?|my\s+address\s+is:?|address\s+galat\s+hai\.?|ghar\s+ka\s+number\s+missing\s+tha\.?|correct\s+address:?|पता\s+गलत\s+है[।.]?|घर\s+का\s+नंबर\s+नहीं\s+था[।.]?|முகவரி\s+தவறு[.|]?)\s*/i, '')
    .trim();

  let landmark = null;
  // Patterns for landmark in English, Hinglish, Hindi, Tamil
  const landmarkPatterns = [
    /,?\s*(?:landmark|near|opp(?:osite)?|behind)\s*[:\-]?\s*([^,।.]+?)(?=,?\s*(?:pincode|pin\s*code|\bpin\b|पिनकोड|பின்கோடு|\d{5,7}|$))/i,
    /,?\s*([^,।.]+?)\s+(?:ke\s+paas|के\s+पास|அருகில்)/i,
  ];
  for (const pat of landmarkPatterns) {
    const m = body.match(pat);
    if (m && m[1]) {
      landmark = m[1].trim().replace(/^[,\s\-]+|[,\s\-]+$/g, '');
      // Remove matched landmark clause from line1
      body = body.replace(m[0], '');
      break;
    }
  }

  // Clean trailing pincode clause from line1
  let line1 = body
    .replace(/,?\s*(?:pincode|pin\s*code|\bpin\b|पिनकोड|पिन|பின்கோடு)\s*[:\-]?\s*\d{4,8}\s*$/i, '')
    .replace(/,?\s*\b\d{5,7}\b\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[,\s.\-।]+|[,\s.\-।]+$/g, '')
    .trim();

  // Handle "Landmark only" update case
  const isLandmarkOnly = !line1 && Boolean(landmark);

  return {
    isAddress: true,
    isLandmarkOnly,
    line1: line1 || null,
    landmark: landmark || null,
    city: existingCity || null,
    pincode: pincode || null,
  };
}
