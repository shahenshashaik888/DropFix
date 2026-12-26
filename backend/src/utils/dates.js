const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function getIstNow(baseDate = new Date()) {
  return new Date(baseDate.getTime() + IST_OFFSET_MS);
}

export function formatDateIST(date) {
  const d = getIstNow(date);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysDateString(dayOffset = 1, baseDate = new Date()) {
  const d = getIstNow(baseDate);
  d.setUTCDate(d.getUTCDate() + dayOffset);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isSundayDateString(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCDay() === 0;
}

/**
 * Ensures re-attempt date is within today..+3 days (IST) and NEVER Sunday.
 * If the requested offset lands on Sunday, shifts to Monday (or +1 day within window).
 */
export function resolveValidReattemptDate(requestedOffset = 1, baseDate = new Date()) {
  const clamped = Math.max(0, Math.min(3, Number(requestedOffset) || 0));
  let candidateOffset = clamped;
  let dateStr = addDaysDateString(candidateOffset, baseDate);
  let adjustedFromSunday = false;

  if (isSundayDateString(dateStr)) {
    adjustedFromSunday = true;
    // Prefer Monday if still within +3 days, otherwise Saturday (previous valid day).
    if (candidateOffset + 1 <= 3) {
      candidateOffset += 1;
      dateStr = addDaysDateString(candidateOffset, baseDate);
    } else if (candidateOffset - 1 >= 0) {
      candidateOffset -= 1;
      dateStr = addDaysDateString(candidateOffset, baseDate);
    }
  }

  return {
    date: dateStr,
    requestedOffset: clamped,
    effectiveOffset: candidateOffset,
    adjustedFromSunday,
  };
}

export function isValidTmsReattemptDate(dateStr, baseDate = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) {
    return { valid: false, reason: 'Invalid date format (expected YYYY-MM-DD)' };
  }
  if (isSundayDateString(dateStr)) {
    return { valid: false, reason: 'Deliveries are not scheduled on Sundays' };
  }
  const minDate = addDaysDateString(0, baseDate);
  const maxDate = addDaysDateString(3, baseDate);
  if (dateStr < minDate || dateStr > maxDate) {
    return { valid: false, reason: `Date must be between ${minDate} and ${maxDate} (IST)` };
  }
  return { valid: true };
}

export function slotLabel(slot) {
  switch (slot) {
    case 'morning':
      return 'Morning (9 AM – 1 PM)';
    case 'afternoon':
      return 'Afternoon (1 PM – 5 PM)';
    case 'evening':
      return 'Evening (5 PM – 9 PM)';
    default:
      return slot;
  }
}

export function slotLabelLocalized(slot, lang = 'en') {
  const labels = {
    en: { morning: 'Morning (9 AM – 1 PM)', afternoon: 'Afternoon (1 PM – 5 PM)', evening: 'Evening (5 PM – 9 PM)' },
    hinglish: { morning: 'Subah (9 AM – 1 PM)', afternoon: 'Dopahar (1 PM – 5 PM)', evening: 'Shaam (5 PM – 9 PM)' },
    hi: { morning: 'सुबह (9 AM – 1 PM)', afternoon: 'दोपहर (1 PM – 5 PM)', evening: 'शाम (5 PM – 9 PM)' },
    ta: { morning: 'காலை (9 AM – 1 PM)', afternoon: 'மதியம் (1 PM – 5 PM)', evening: 'மாலை (5 PM – 9 PM)' },
  };
  return (labels[lang] || labels.en)[slot] || slot;
}
