import { CategoryRule, DraftTransaction } from '../types/finance';

export type DiningMode = 'makan di tempat' | 'bungkus';

const FOOD_CATEGORY_PATTERN =
  /\b(makan|makanan|minum|minuman|kuliner|jajan|jajanan|snack|cemilan|camilan|kopi|coffee|cafe|kafe|resto|restoran|warung|warteg|f&b|fnb|food|drink|beverage|sarapan|makan siang|makan malam|lunch|dinner|breakfast|bakery|roti|dessert|katering|catering)\b/i;

const FOOD_DESC_PATTERN =
  /\b(?:makan|makanan|minum|minuman|nasi|mie|mi|bakso|soto|sate|ayam|ikan|bebek|daging|burger|pizza|pasta|ramen|sushi|seblak|pempek|siomay|batagor|cilok|gorengan|martabak|bubur|lontong|ketoprak|gado|pecel|rawon|rendang|gudeg|warteg|padang|geprek|penyet|rica|katsu|dimsum|kopi|coffee|latte|espresso|americano|cappuccino|teh|tea|matcha|boba|susu|milk|jus|juice|es\s+[a-z]{3,}|wedang|jamu|air\s+mineral|mineral|roti|kue|cake|donat|donut|pastry|croissant|biscuit|biskuit|snack|cemilan|camilan|jajan|bakpao|pisang|keripik|coklat|cokelat|permen|dessert|es\s+krim|ice\s+cream|gelato|pudding|puding|salad|sup|soup|sarapan|lunch|dinner|breakfast|brunch|cafe|kafe|resto|warung|angkr[i]?ngan|kantin|kedai|bakery|kuliner|mixue|kopken|janji\s*jiwa|fore|starbucks|kfc|mcd|hokben|richeese|solaria|gacoan|marugame|chatime|haus)(?:nya|ku|mu)?\b/i;

const DINING_ALREADY_SPECIFIED_PATTERN =
  /\b(makan\s*di\s*tempat|dine\s*-?\s*in|bungkus|bawa\s*pulang|take\s*-?\s*away|go\s*-?\s*food|grab\s*-?\s*food|shopee\s*-?\s*food|deliver(y|i)|pesan\s*antar|ojol|pantry|dapur|masak\s*sendiri|sembako|beras|telur|minyak\s*goreng|gula|garam|bumbu|sayur|buah\s*pasar|belanja\s*bulanan|groceries|supermarket|indomaret|alfamart)\b/i;

const NON_DINING_EXPENSE_PATTERN =
  /\b(galon|aqua\s*galon|gas\s*elpiji|lpg|tabung\s*gas|listrik|token|pulsa|kuota|internet|wifi|parkir|bensin|pertalite|pertamax|solar|tol|ojek|grab\s*bike|go\s*ride|go\s*car|grab\s*car|sabun|shampo|shampoo|detergen|deterjen|pasta\s*gigi|sikat\s*gigi|tisu|tissue)\b/i;

const DINE_IN_CATEGORY_PATTERN =
  /(makan\s*di\s*tempat|dine\s*-?\s*in|di\s*tempat|ditempat)/i;

const TAKEAWAY_CATEGORY_PATTERN =
  /(bungkus|take\s*-?\s*away|take\s*-?\s*out|bawa\s*pulang|dibungkus|to\s*-?\s*go)/i;

export function detectDiningModeFromCategory(
  category: string,
): DiningMode | null {
  const cat = (category || '').trim();
  if (!cat) return null;
  const isDineIn = DINE_IN_CATEGORY_PATTERN.test(cat);
  const isTakeaway = TAKEAWAY_CATEGORY_PATTERN.test(cat);
  if (isDineIn && !isTakeaway) return 'makan di tempat';
  if (isTakeaway && !isDineIn) return 'bungkus';
  return null;
}

export function needsDiningModePrompt(
  draft: Pick<DraftTransaction, 'type' | 'category' | 'description' | 'amount'>,
): boolean {
  if (draft.type !== 'pengeluaran') return false;

  const desc = (draft.description || '').trim();
  const cat = (draft.category || '').trim();
  if (!desc && !cat) return false;

  const combined = `${cat} ${desc}`.trim();

  // If description already specifies dine-in/takeaway/delivery or grocery ingredients, skip
  if (DINING_ALREADY_SPECIFIED_PATTERN.test(desc)) return false;
  if (desc && NON_DINING_EXPENSE_PATTERN.test(desc)) return false;

  if (cat && FOOD_CATEGORY_PATTERN.test(cat)) return true;
  if (cat && detectDiningModeFromCategory(cat) !== null) return true;
  if (desc && FOOD_DESC_PATTERN.test(desc)) return true;
  if (combined && /\bmakan\b|\bminum\b/i.test(combined)) return true;

  return false;
}

export function getDiningModeLabel(mode: DiningMode): string {
  return mode === 'makan di tempat' ? 'Makan di tempat' : 'Bungkus';
}

export function detectDiningModeFromDescription(
  description: string,
): DiningMode | null {
  const desc = (description || '').trim();
  if (!desc) return null;
  if (/\(\s*(makan\s*di\s*tempat|dine\s*-?\s*in)\s*\)/i.test(desc)) {
    return 'makan di tempat';
  }
  if (/\(\s*(bungkus|take\s*-?\s*away)\s*\)/i.test(desc)) {
    return 'bungkus';
  }
  return null;
}

export function isDiningModeControllable(
  draft: Pick<DraftTransaction, 'type' | 'category' | 'description' | 'amount'>,
): boolean {
  if (draft.type !== 'pengeluaran') return false;
  if (detectDiningModeFromDescription(draft.description) !== null) return true;
  return needsDiningModePrompt(draft);
}

export function applyDiningModeToDescription(
  description: string,
  mode: DiningMode,
): string {
  const clean = (description || '')
    .replace(
      /\s*\((makan\s*di\s*tempat|bungkus|dine\s*-?\s*in|take\s*-?\s*away)\)\s*/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  const tag = `(${getDiningModeLabel(mode)})`;
  return clean ? `${clean} ${tag}` : tag;
}

export function findDiningModeCategory(
  mode: DiningMode,
  rules: CategoryRule[],
): string | null {
  if (!Array.isArray(rules) || rules.length === 0) return null;
  const targetPattern =
    mode === 'makan di tempat'
      ? DINE_IN_CATEGORY_PATTERN
      : TAKEAWAY_CATEGORY_PATTERN;
  const oppositePattern =
    mode === 'makan di tempat'
      ? TAKEAWAY_CATEGORY_PATTERN
      : DINE_IN_CATEGORY_PATTERN;

  // 1. Prioritize direct match on category name (Kolom A)
  const nameMatches = rules.filter((r) => {
    const name = (r.name || '').trim();
    return name && targetPattern.test(name) && !oppositePattern.test(name);
  });
  if (nameMatches.length === 1) return nameMatches[0].name;
  if (nameMatches.length > 1) {
    // Prefer shorter/more specific name or food-related name
    const sorted = [...nameMatches].sort(
      (a, b) => a.name.length - b.name.length,
    );
    return sorted[0].name;
  }

  // 2. Fallback: match on category guide (Kolom B)
  const guideMatch = rules.find((r) => {
    const guide = (r.guide || '').trim();
    return guide && targetPattern.test(guide) && !oppositePattern.test(guide);
  });
  if (guideMatch) return guideMatch.name;

  return null;
}
