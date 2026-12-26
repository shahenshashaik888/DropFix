import { slotLabelLocalized } from '../../utils/dates.js';

export function openingMessage({ reasonCode, brandName, awb, lang = 'en' }) {
  const b = brandName || 'Dellivery';
  const templates = {
    en: {
      CUSTOMER_NOT_REACHABLE: `Hello! We attempted to deliver your ${b} order (${awb}), but couldn't reach you. Would you like to schedule another delivery attempt? Please reply with a day (today to 3 days ahead, no Sundays) and slot (morning, afternoon, or evening).`,
      ADDRESS_ISSUE: `Hello! We couldn't complete delivery of your ${b} order (${awb}) because the address seems incomplete or incorrect. Could you please share your complete delivery address, a nearby landmark, and 6-digit PIN code?`,
      FUTURE_DELIVERY_REQUESTED: `Hello! Your ${b} order (${awb}) delivery was unsuccessful because you were unavailable. Which date (today to 3 days ahead, no Sundays) and time slot (morning, afternoon, or evening) would be convenient for another delivery attempt?`,
      CUSTOMER_REFUSED: `Hello! We noticed that you couldn't accept your ${b} order (${awb}). Would you like to clarify if you still wish to receive it (we can re-attempt), or should we cancel and return it?`,
      COD_NOT_READY: `Hello! We attempted to deliver your Cash-on-Delivery ${b} order (${awb}), but cash wasn't ready. Would you like to switch to prepaid (we'll send a secure payment link from our system) or reschedule for another slot?`,
      DEFAULT: `Hello! We attempted to deliver your ${b} order (${awb}), but it was unsuccessful. How would you like to proceed — reschedule delivery, update your address, switch to prepaid, or return the order?`,
    },
    hinglish: {
      CUSTOMER_NOT_REACHABLE: `Namaste! Humne aapka ${b} order (${awb}) deliver karne ki koshish ki, par aapse sampark nahi ho paya. Kya aap doosri delivery schedule karna chahenge? Kripya din (aaj se 3 din ke andar, Sunday nahi) aur slot (subah, dopahar, ya shaam) batayein.`,
      ADDRESS_ISSUE: `Namaste! Aapke ${b} order (${awb}) ka address galat ya adhoora hone ki wajah se delivery nahi ho payi. Kripya apna poora address, landmark aur 6-digit PIN code share karein.`,
      FUTURE_DELIVERY_REQUESTED: `Namaste! Aap uplabdh nahi the isliye ${b} order (${awb}) deliver nahi ho paya. Doosri delivery ke liye kaunsa din (aaj se 3 din ke andar, Sunday nahi) aur samay (subah, dopahar, ya shaam) theek rahega?`,
      CUSTOMER_REFUSED: `Namaste! Humne dekha ki aapne ${b} order (${awb}) accept nahi kiya. Kya aap is order ko abhi bhi lena chahte hain ya ise return (cancel) karwana chahte hain?`,
      COD_NOT_READY: `Namaste! Aapke COD ${b} order (${awb}) ke liye cash ready nahi tha. Kya aap online/UPI (prepaid) se pay karna chahenge ya koi naya delivery slot schedule karein?`,
      DEFAULT: `Namaste! Aapke ${b} order (${awb}) ki delivery poori nahi ho payi. Kripya batayein: doosra slot, sahi address, online payment, ya return?`,
    },
    hi: {
      CUSTOMER_NOT_REACHABLE: `नमस्ते! हमने आपका ${b} ऑर्डर (${awb}) डिलीवर करने की कोशिश की, लेकिन आपसे संपर्क नहीं हो सका। क्या आप पुनः डिलीवरी शेड्यूल करना चाहते हैं? कृपया दिन (आज से 3 दिनों के अंदर, रविवार को छोड़कर) और समय (सुबह, दोपहर या शाम) बताएं।`,
      ADDRESS_ISSUE: `नमस्ते! पता गलत या अधूरा होने के कारण आपका ${b} ऑर्डर (${awb}) डिलीवर नहीं हो सका। कृपया अपना पूरा पता, नज़दीकी लैंडमार्क और 6 अंकों का पिनकोड साझा करें।`,
      FUTURE_DELIVERY_REQUESTED: `नमस्ते! आपके उपलब्ध न होने के कारण ${b} ऑर्डर (${awb}) की डिलीवरी नहीं हो सकी। अगली डिलीवरी के लिए कौन सा दिन (आज से 3 दिनों में, रविवार छोड़कर) और समय (सुबह, दोपहर या शाम) सुविधाजनक रहेगा?`,
      CUSTOMER_REFUSED: `नमस्ते! हमने देखा कि आप अपना ${b} ऑर्डर (${awb}) स्वीकार नहीं कर सके। क्या आप इसे अभी भी प्राप्त करना चाहते हैं या इसे वापस (रद्द) करना चाहते हैं?`,
      COD_NOT_READY: `नमस्ते! आपके COD ${b} ऑर्डर (${awb}) के लिए नकद तैयार नहीं था। क्या आप ऑनलाइन/UPI से भुगतान करना चाहेंगे या कोई अन्य डिलीवरी स्लॉट चुनना चाहेंगे?`,
      DEFAULT: `नमस्ते! आपके ${b} ऑर्डर (${awb}) की डिलीवरी नहीं हो पाई। कृपया बताएं कि आप पुनः डिलीवरी, पता सुधार, ऑनलाइन भुगतान या रद्दीकरण में से क्या चाहते हैं।`,
    },
    ta: {
      CUSTOMER_NOT_REACHABLE: `வணக்கம்! உங்கள் ${b} ஆர்டரை (${awb}) டெலிவரி செய்ய முயன்றோம், ஆனால் உங்களைத் தொடர்பு கொள்ள முடியவில்லை. மீண்டும் டெலிவரி திட்டமிட விரும்புகிறீர்களா? நாள் (இன்றிலிருந்து 3 நாட்களுக்குள், ஞாயிறு தவிர) மற்றும் நேரம் (காலை, மதியம் அல்லது மாலை) தெரிவிக்கவும்.`,
      ADDRESS_ISSUE: `வணக்கம்! முகவரி தவறாக அல்லது முழுமையற்றதாக இருந்ததால் உங்கள் ${b} ஆர்டர் (${awb}) டெலிவரி செய்யப்படவில்லை. உங்கள் முழு முகவரி, அருகிலுள்ள அடையாளம் மற்றும் 6 இலக்க பின்கோடைப் பகிரவும்.`,
      FUTURE_DELIVERY_REQUESTED: `வணக்கம்! நீங்கள் இல்லாததால் உங்கள் ${b} ஆர்டர் (${awb}) டெலிவரி செய்யப்படவில்லை. மீண்டும் டெலிவரி செய்ய எந்த நாள் (3 நாட்களுக்குள், ஞாயிறு தவிர) மற்றும் நேரம் (காலை, மதியம் அல்லது மாலை) வசதியாக இருக்கும்?`,
      CUSTOMER_REFUSED: `வணக்கம்! உங்கள் ${b} ஆர்டரை (${awb}) பெற முடியவில்லை எனக் குறிக்கப்பட்டுள்ளது. இதை மீண்டும் பெற விரும்புகிறீர்களா அல்லது ரத்து செய்து திருப்பி அனுப்ப வேண்டுமா?`,
      COD_NOT_READY: `வணக்கம்! உங்கள் COD ${b} ஆர்டருக்கு (${awb}) பணம் தயாராக இல்லை. ஆன்லைன்/UPI மூலம் செலுத்த விரும்புகிறீர்களா அல்லது வேறு டெலிவரி நேரத்தைத் தேர்வு செய்ய விரும்புகிறீர்களா?`,
      DEFAULT: `வணக்கம்! உங்கள் ${b} ஆர்டரின் (${awb}) டெலிவரி தோல்வியடைந்தது. மீண்டும் டெலிவரி, முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது ரத்து — எதைத் தேர்வு செய்கிறீர்கள்?`,
    },
  };
  const set = templates[lang] || templates.en;
  return set[reasonCode] || set.DEFAULT;
}

export function reminderMessage({ brandName, awb, lang = 'en' }) {
  const b = brandName || 'Dellivery';
  const map = {
    en: `Gentle reminder: We're waiting for your reply regarding your ${b} order (${awb}). Please share a convenient delivery slot, updated address, or let us know if you'd prefer to cancel. If we don't hear back, our support team will follow up.`,
    hinglish: `Reminder: Hum aapke ${b} order (${awb}) par aapke jawab ka intezaar kar rahe hain. Kripya apna pasandida slot, sahi address, ya cancel karne ki jaankari dein. Jawab na milne par hamari support team aapse sampark karegi.`,
    hi: `अनुस्मारक: हम आपके ${b} ऑर्डर (${awb}) के संबंध में आपके उत्तर की प्रतीक्षा कर रहे हैं। कृपया सुविधाजनक समय, सही पता बताएं या रद्दीकरण की पुष्टि करें।`,
    ta: `நினைவூட்டல்: உங்கள் ${b} ஆர்டர் (${awb}) குறித்த உங்கள் பதிலுக்காகக் காத்திருக்கிறோம். வசதியான நேரம், சரியான முகவரி அல்லது ரத்து செய்யும் முடிவைப் பகிரவும்.`,
  };
  return map[lang] || map.en;
}

export function optOutConfirmMessage(lang = 'en') {
  const map = {
    en: `You have been opted out. We will not send you any further automated messages about this delivery.`,
    hinglish: `Aapko opt-out kar diya gaya hai. Ab is delivery ke baare mein aapko koi automated message nahi bheja jayega.`,
    hi: `आपको ऑप्ट-आउट कर दिया गया है। अब इस डिलीवरी के बारे में आपको कोई स्वचालित संदेश नहीं भेजा जाएगा।`,
    ta: `நீங்கள் விலக்கப்பட்டுள்ளீர்கள். இந்த டெலிவரி குறித்து இனி தானியங்கி செய்திகள் அனுப்பப்படமாட்டா.`,
  };
  return map[lang] || map.en;
}

export function abuseCloseMessage(lang = 'en') {
  const map = {
    en: `I understand your frustration, and I'm sorry for the inconvenience. I'm ending this automated chat here. If you'd like help with your order, our operations support team is available to assist you.`,
    hinglish: `Humein asuvidha ke liye khed hai. Main is automated chat ko yahin band kar raha hoon. Agar aapko order mein madad chahiye, toh hamari support team sahayata ke liye uplabdh hai.`,
    hi: `असुविधा के लिए हमें खेद है। मैं इस स्वचालित चैट को यहीं समाप्त कर रहा हूँ। यदि आपको सहायता चाहिए, तो हमारी सपोर्ट टीम उपलब्ध है।`,
    ta: `சிரமத்திற்கு வருந்துகிறோம். இந்த தானியங்கி உரையாடலை இங்கே முடிக்கிறேன். உதவி தேவைப்பட்டால் எங்கள் ஆதரவுக் குழு உங்களுக்கு உதவத் தயாராக உள்ளது.`,
  };
  return map[lang] || map.en;
}

export function noPromiseMessage(lang = 'en') {
  const map = {
    en: `I can't offer discounts, refunds, or fee waivers on this chat. I can help you schedule a re-attempt (no extra charge from us), switch to prepaid, or arrange a return to origin. How would you like to proceed?`,
    hinglish: `Main is chat par koi discount ya refund promise nahi kar sakta. Main aapke liye doosri delivery attempt schedule kar sakta hoon, prepaid switch kar sakta hoon, ya order return mark kar sakta hoon. Aap kya chahenge?`,
    hi: `मैं इस चैट पर किसी भी छूट या रिफंड का वादा नहीं कर सकता। मैं पुनः डिलीवरी शेड्यूल कर सकता हूँ, ऑनलाइन भुगतान का विकल्प दे सकता हूँ, या ऑर्डर वापस कर सकता हूँ। आप क्या पसंद करेंगे?`,
    ta: `இந்த உரையாடலில் தள்ளுபடி அல்லது பணத்தைத் திரும்பப் பெறுவதாக என்னால் உறுதியளிக்க முடியாது. மீண்டும் டெலிவரி, ஆன்லைன் கட்டணம் அல்லது திருப்பி அனுப்புதல் ஆகியவற்றில் உதவ முடியும். நீங்கள் எதை விரும்புகிறீர்கள்?`,
  };
  return map[lang] || map.en;
}

export function redirectMessage(lang = 'en', awb = '') {
  const map = {
    en: `I'm here only to assist with your delivery${awb ? ` (${awb})` : ''}. Would you like to reschedule delivery, update your address, switch to prepaid, or return the order?`,
    hinglish: `Main sirf aapki delivery${awb ? ` (${awb})` : ''} mein madad kar sakta hoon. Kya aap delivery reschedule karna chahenge, address update karna chahenge, online pay karna chahenge, ya return karna chahenge?`,
    hi: `मैं केवल आपकी डिलीवरी${awb ? ` (${awb})` : ''} में मदद कर सकता हूँ। क्या आप पुनः डिलीवरी, पता सुधार, ऑनलाइन भुगतान या रद्दीकरण करना चाहेंगे?`,
    ta: `உங்கள் டெலிவரிக்கு${awb ? ` (${awb})` : ''} மட்டுமே என்னால் உதவ முடியும். மீண்டும் டெலிவரி, முகவரி மாற்றம், ஆன்லைன் கட்டணம் அல்லது ரத்து — எதைச் செய்ய விரும்புகிறீர்கள்?`,
  };
  return map[lang] || map.en;
}

export function confirmReattemptPrompt({ date, slot, adjustedFromSunday, lang = 'en' }) {
  const sLabel = slotLabelLocalized(slot, lang);
  const sundayNote = {
    en: adjustedFromSunday ? ' (Note: we don’t deliver on Sundays, so I moved this to the nearest delivery day.)' : '',
    hinglish: adjustedFromSunday ? ' (Note: Sunday ko delivery nahi hoti, isliye ise agle valid din par shift kiya hai.)' : '',
    hi: adjustedFromSunday ? ' (नोट: रविवार को डिलीवरी नहीं होती, इसलिए इसे अगले कार्य दिवस पर रखा गया है।)' : '',
    ta: adjustedFromSunday ? ' (குறிப்பு: ஞாயிறு டெலிவரி இல்லை, எனவே அடுத்த வேலை நாளுக்கு மாற்றப்பட்டுள்ளது.)' : '',
  };
  const map = {
    en: `Please confirm: reschedule your delivery for ${date}, ${sLabel}?${sundayNote.en} Reply "Yes" to confirm.`,
    hinglish: `Kripya confirm karein: kya aapki delivery ${date}, ${sLabel} ke liye schedule karein?${sundayNote.hinglish} Confirm karne ke liye "Haan" likhein.`,
    hi: `कृपया पुष्टि करें: क्या आपकी डिलीवरी ${date}, ${sLabel} के लिए शेड्यूल करें?${sundayNote.hi} पुष्टि के लिए "हाँ" लिखें।`,
    ta: `தயவுசெய்து உறுதிப்படுத்தவும்: உங்கள் டெலிவரி ${date}, ${sLabel} அன்று திட்டமிடலாமா?${sundayNote.ta} உறுதிப்படுத்த "ஆம்" எனப் பதிலளிக்கவும்.`,
  };
  return map[lang] || map.en;
}

export function confirmAddressPrompt({ line1, landmark, pincode, lang = 'en' }) {
  const lm = landmark ? `, near ${landmark}` : '';
  const map = {
    en: `PIN ${pincode} is serviceable. Please confirm this updated address: ${line1}${lm}, PIN ${pincode}. Reply "Yes" to confirm.`,
    hinglish: `PIN ${pincode} serviceable hai. Kripya yeh updated address confirm karein: ${line1}${lm}, PIN ${pincode}. Confirm karne ke liye "Haan" likhein.`,
    hi: `पिनकोड ${pincode} सेवा योग्य है। कृपया इस पते की पुष्टि करें: ${line1}${lm}, पिनकोड ${pincode}। पुष्टि के लिए "हाँ" लिखें।`,
    ta: `பின்கோடு ${pincode} சேவைக்குட்பட்டது. இந்த முகவரியை உறுதிப்படுத்தவும்: ${line1}${lm}, பின்கோடு ${pincode}. உறுதிப்படுத்த "ஆம்" எனப் பதிலளிக்கவும்.`,
  };
  return map[lang] || map.en;
}

export function invalidPincodePrompt({ pincode, reason = 'format', lang = 'en' }) {
  const isFormat = reason === 'format';
  const map = {
    en: isFormat
      ? `"${pincode}" does not look like a valid 6-digit Indian PIN code. Please share the correct 6-digit PIN code.`
      : `Sorry, PIN code ${pincode} is currently not serviceable for delivery. Please share an alternate serviceable 6-digit PIN code, or let us know if you'd like to return the order.`,
    hinglish: isFormat
      ? `"${pincode}" valid 6-digit PIN code nahi lagta. Kripya sahi 6-digit PIN code batayein.`
      : `Maaf kijiye, PIN code ${pincode} par abhi delivery service uplabdh nahi hai. Kripya koi doosra serviceable 6-digit PIN code dein ya return batayein.`,
    hi: isFormat
      ? `"${pincode}" सही 6 अंकों का पिनकोड नहीं है। कृपया सही 6 अंकों का पिनकोड साझा करें।`
      : `क्षमा करें, पिनकोड ${pincode} पर अभी हमारी डिलीवरी सेवा उपलब्ध नहीं है। कृपया कोई अन्य सेवा योग्य 6 अंकों का पिनकोड दें या ऑर्डर वापस करने के लिए बताएं।`,
    ta: isFormat
      ? `"${pincode}" சரியான 6 இலக்க பின்கோடு அல்ல. தயவுசெய்து சரியான 6 இலக்க பின்கோடை வழங்கவும்.`
      : `மன்னிக்கவும், பின்கோடு ${pincode} தற்போது சேவையில் இல்லை. வேறு சேவைக்குட்பட்ட 6 இலக்க பின்கோடை வழங்கவும்.`,
  };
  return map[lang] || map.en;
}

export function confirmPrepaidPrompt(lang = 'en') {
  const map = {
    en: `Sure! We never collect card or UPI details in chat. Please confirm and we'll request a secure prepaid payment link from our system. Reply "Yes" to confirm.`,
    hinglish: `Bilkul! Hum chat par card ya UPI details kabhi nahi maangte. Confirm karein toh hum system se secure prepaid payment link bhej denge. Confirm karne ke liye "Haan" likhein.`,
    hi: `बिल्कुल! हम चैट में कार्ड या UPI विवरण कभी नहीं मांगते। कृपया पुष्टि करें और हम सिस्टम से सुरक्षित ऑनलाइन भुगतान लिंक भेज देंगे। पुष्टि के लिए "हाँ" लिखें।`,
    ta: `நிச்சயமாக! அரட்டையில் கார்டு அல்லது UPI விவரங்களை நாங்கள் கேட்பதில்லை. உறுதிப்படுத்தினால் பாதுகாப்பான கட்டண இணைப்பை அனுப்புவோம். உறுதிப்படுத்த "ஆம்" எனப் பதிலளிக்கவும்.`,
  };
  return map[lang] || map.en;
}

export function confirmRtoPrompt({ didNotOrder = false, lang = 'en' }) {
  if (didNotOrder) {
    const map = {
      en: `Thank you for letting us know. We'll record that you did not order this and flag it for verification and return. Please confirm if you'd like us to proceed with cancelling/returning this shipment. Reply "Yes" to confirm.`,
      hinglish: `Batane ke liye dhanyavaad. Hum record karenge ki aapne yeh order nahi kiya aur verification/return ke liye mark karenge. Kya hum cancel/return aage badhayein? Confirm karne ke liye "Haan" likhein.`,
      hi: `बताने के लिए धन्यवाद। हम दर्ज करेंगे कि आपने यह ऑर्डर नहीं किया और इसे सत्यापन व रद्दीकरण के लिए आगे बढ़ाएंगे। क्या हम रद्द/वापसी की प्रक्रिया पूरी करें? पुष्टि के लिए "हाँ" लिखें।`,
      ta: `தெரிவித்ததற்கு நன்றி. இதை நீங்கள் ஆர்டர் செய்யவில்லை எனப் பதிவு செய்து சரிபார்ப்பு/ரத்துக்காக அனுப்புவோம். உறுதிப்படுத்த "ஆம்" எனப் பதிலளிக்கவும்.`,
    };
    return map[lang] || map.en;
  }
  const map = {
    en: `Understood. Please confirm if you would like to cancel this order and initiate Return to Origin (RTO). Reply "Yes" to confirm.`,
    hinglish: `Samajh gaya. Kripya confirm karein ki aap is order ko cancel karke Return to Origin (RTO) karwana chahte hain. Confirm karne ke liye "Haan" likhein.`,
    hi: `समझ गया। कृपया पुष्टि करें कि आप इस ऑर्डर को रद्द करके वापस भेजना (RTO) चाहते हैं। पुष्टि के लिए "हाँ" लिखें।`,
    ta: `புரிந்தது. இந்த ஆர்டரை ரத்து செய்து திருப்பி அனுப்ப (RTO) விரும்புகிறீர்களா? உறுதிப்படுத்த "ஆம்" எனப் பதிலளிக்கவும்.`,
  };
  return map[lang] || map.en;
}

export function writeSuccessMessage({ action, payload, lang = 'en' }) {
  if (action === 'reattempt') {
    const sLabel = slotLabelLocalized(payload.slot, lang);
    const map = {
      en: `Done! Your delivery re-attempt is confirmed for ${payload.date}, ${sLabel}. Thank you!`,
      hinglish: `Ho gaya! Aapki delivery ${dateOr(payload.date)}, ${sLabel} ke liye confirm ho gayi hai. Dhanyavaad!`,
      hi: `हो गया! आपकी डिलीवरी ${payload.date}, ${sLabel} के लिए कन्फ़र्म हो गई है। धन्यवाद!`,
      ta: `முடிந்தது! உங்கள் டெலிவரி ${payload.date}, ${sLabel} அன்று உறுதிப்படுத்தப்பட்டது. நன்றி!`,
    };
    return map[lang] || map.en;
  }
  if (action === 'address') {
    const map = {
      en: `Done! Your delivery address has been updated (PIN ${payload.pincode}) and confirmed with our courier system. Thank you!`,
      hinglish: `Ho gaya! Aapka naya address (PIN ${payload.pincode}) courier system mein update ho gaya hai. Dhanyavaad!`,
      hi: `हो गया! आपका नया पता (पिनकोड ${payload.pincode}) सिस्टम में अपडेट हो गया है। धन्यवाद!`,
      ta: `முடிந்தது! உங்கள் புதிய முகவரி (பின்கோடு ${payload.pincode}) புதுப்பிக்கப்பட்டது. நன்றி!`,
    };
    return map[lang] || map.en;
  }
  if (action === 'payment_mode') {
    const map = {
      en: `Done! Your order has been switched to prepaid. Our system has issued a secure payment link—please complete payment there (never share card/UPI PIN in chat). Thank you!`,
      hinglish: `Ho gaya! Aapka order prepaid mode mein switch ho gaya hai. Secure payment link system se bhej diya gaya hai. Dhanyavaad!`,
      hi: `हो गया! आपका ऑर्डर प्रीपेड में बदल दिया गया है। सुरक्षित भुगतान लिंक जारी कर दिया गया है। धन्यवाद!`,
      ta: `முடிந்தது! உங்கள் ஆர்டர் ஆன்லைன் கட்டணமாக மாற்றப்பட்டுள்ளது. பாதுகாப்பான கட்டண இணைப்பு அனுப்பப்பட்டுள்ளது. நன்றி!`,
    };
    return map[lang] || map.en;
  }
  if (action === 'rto') {
    const map = {
      en: `Done! Your request to return this order (RTO) has been recorded and confirmed in our delivery system. Our team will also review if verification is needed.`,
      hinglish: `Ho gaya! Is order ke return (RTO) ki request hamare system mein confirm ho gayi hai. Dhanyavaad!`,
      hi: `हो गया! इस ऑर्डर की वापसी (RTO) का अनुरोध हमारे सिस्टम में दर्ज हो गया है। धन्यवाद!`,
      ta: `முடிந்தது! இந்த ஆர்டரைத் திருப்பி அனுப்பும் (RTO) கோரிக்கை உறுதிப்படுத்தப்பட்டது. நன்றி!`,
    };
    return map[lang] || map.en;
  }
  return 'Done! Your request has been confirmed.';
}

function dateOr(v) {
  return v || '';
}

export function writePendingFailureMessage(lang = 'en') {
  const map = {
    en: `We couldn't confirm this update with our delivery system yet, so I haven't marked it complete. Our operations team has been alerted to verify and update it safely.`,
    hinglish: `Delivery system se abhi update confirm nahi ho paya, isliye ise complete mark nahi kiya gaya hai. Hamari operations team ise verify karke safely update karegi.`,
    hi: `डिलीवरी सिस्टम से यह अपडेट अभी कन्फ़र्म नहीं हो पाया है। हमारी ऑपरेशंस टीम इसे जांचकर सुरक्षित रूप से अपडेट करेगी।`,
    ta: `டெலிவரி அமைப்பில் இந்தப் புதுப்பிப்பு இன்னும் உறுதிப்படுத்தப்படவில்லை. எங்கள் செயல்பாட்டுக் குழு இதைச் சரிபார்த்துப் புதுப்பிக்கும்.`,
  };
  return map[lang] || map.en;
}

export function askMissingInfoMessage({ missing, lang = 'en' }) {
  if (missing === 'slot') {
    const map = {
      en: 'Which time slot works best for you — morning, afternoon, or evening?',
      hinglish: 'Kaunsa samay theek rahega — subah, dopahar, ya shaam?',
      hi: 'कौन सा समय सुविधाजनक रहेगा — सुबह, दोपहर या शाम?',
      ta: 'எந்த நேரம் வசதியாக இருக்கும் — காலை, மதியம் அல்லது மாலை?',
    };
    return map[lang] || map.en;
  }
  if (missing === 'date') {
    const map = {
      en: 'Which day would you prefer — today, tomorrow, or day after tomorrow (no Sundays)?',
      hinglish: 'Kaunsa din theek rahega — aaj, kal, ya parso (Sunday chhodkar)?',
      hi: 'कौन सा दिन ठीक रहेगा — आज, कल या परसों (रविवार छोड़कर)?',
      ta: 'எந்த நாள் வசதியாக இருக்கும் — இன்று, நாளை அல்லது நாளை மறுநாள் (ஞாயிறு தவிர)?',
    };
    return map[lang] || map.en;
  }
  if (missing === 'pincode') {
    const map = {
      en: 'Please also share the 6-digit PIN code for your corrected address.',
      hinglish: 'Kripya apne naye address ka 6-digit PIN code bhi batayein.',
      hi: 'कृपया अपने नए पते का 6 अंकों का पिनकोड भी बताएं।',
      ta: 'உங்கள் புதிய முகவரியின் 6 இலக்க பின்கோடையும் பகிரவும்.',
    };
    return map[lang] || map.en;
  }
  const map = {
    en: 'Could you please clarify how you would like to proceed — reschedule (day & slot), corrected address with PIN code, switch to prepaid, or return the order?',
    hinglish: 'Kripya batayein ki aap kya karna chahte hain — reschedule (din aur slot), sahi address aur PIN code, prepaid payment, ya return?',
    hi: 'कृपया स्पष्ट करें कि आप क्या करना चाहते हैं — पुनः डिलीवरी (दिन और समय), सही पता और पिनकोड, ऑनलाइन भुगतान, या वापसी?',
    ta: 'தயவுசெய்து தெளிவுபடுத்தவும் — மீண்டும் டெலிவரி (நாள் & நேரம்), சரியான முகவரி & பின்கோடு, ஆன்லைன் கட்டணம் அல்லது திருப்பி அனுப்புதல்?',
  };
  return map[lang] || map.en;
}

export function pincodeCheckUnavailableMessage(lang = 'en') {
  const map = {
    en: `Thanks. I couldn't verify that PIN code with our delivery system right now, so I haven't changed your address. A team member will confirm it with you shortly.`,
    hinglish: `Dhanyavaad. Abhi delivery system se yeh PIN code verify nahi ho paya, isliye address change nahi kiya. Hamari team jaldi aapse confirm karegi.`,
    hi: `धन्यवाद। अभी डिलीवरी सिस्टम से यह पिनकोड सत्यापित नहीं हो पाया, इसलिए पता नहीं बदला गया। हमारी टीम जल्द ही आपसे पुष्टि करेगी।`,
    ta: `நன்றி. இந்தப் பின்கோடை இப்போது சரிபார்க்க முடியவில்லை, எனவே முகவரி மாற்றப்படவில்லை. எங்கள் குழு விரைவில் உங்களுடன் உறுதிப்படுத்தும்.`,
  };
  return map[lang] || map.en;
}
