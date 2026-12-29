import type { Ingredient, MenuRecipe, Supplier } from '../types/stockpilot.js';
import type { Business } from './business.js';

/** What owners call the ingredients, regional words included. `null` is something we do not stock. */
const INGREDIENT_WORDS: Record<string, string | null> = {
  'dada ayam': 'dada-ayam',
  'daging ayam': 'dada-ayam',
  'ayam fillet': 'dada-ayam',
  fillet: 'dada-ayam',
  ayam: 'dada-ayam',
  'cabai rawit': 'cabai-rawit',
  'cabe rawit': 'cabai-rawit',
  cabai: 'cabai-rawit',
  cabe: 'cabai-rawit',
  rawit: 'cabai-rawit',
  cengek: 'cabai-rawit',
  lombok: 'cabai-rawit',
  lado: 'cabai-rawit',
  beras: 'beras-pandan',
  bareh: 'beras-pandan',
  'minyak goreng': 'minyak-goreng',
  minyak: 'minyak-goreng',
  migor: 'minyak-goreng',
  'bawang merah': null,
  'bawang bombay': null,
  'bawang putih': 'bawang-putih',
  bawang: 'bawang-putih',
  'telur ayam': 'telur-ayam',
  'telor ayam': 'telur-ayam',
  telur: 'telur-ayam',
  telor: 'telur-ayam',
};
const INGREDIENT_PATTERN = new RegExp(
  `\\b(${Object.keys(INGREDIENT_WORDS).sort((a, b) => b.length - a.length).join('|')})\\b`,
  'g'
);

/** Words in dish names that say nothing about which dish it is. */
const COMMON_DISH_WORDS = new Set([
  'paket', 'nasi', 'ayam', 'telur', 'sambal', 'lado', 'merah', 'pedas', 'minang',
]);
/** The same for supplier names. */
const COMMON_SUPPLIER_WORDS = new Set([
  'mitra', 'tani', 'segar', 'gudang', 'pangan', 'ud', 'sumber', 'peternak', 'agro', 'sentra',
  'toko', 'grosir', 'ayam', 'minang', 'bandar', 'lado', 'lumbung', 'bareh', 'induk',
]);
const SPELLING: Record<string, string> = { crispy: 'krispi', kripsi: 'krispi', telor: 'telur' };

export interface NameMention {
  id: string;
  index: number;
}

export interface MenuMention {
  /** More than one id when the words fit several dishes. */
  ids: string[];
  index: number;
}

export interface Names {
  ingredients: NameMention[];
  menus: MenuMention[];
  suppliers: NameMention[];
}

interface Word {
  text: string;
  start: number;
  end: number;
}

function wordsOf(text: string): Word[] {
  return [...text.toLowerCase().matchAll(/[a-z]+/g)].map((m) => ({
    text: SPELLING[m[0]] ?? m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** Runs of neighbouring words that all come from dish names, like "ayam geprek telur". */
function dishRuns(text: string, words: Word[], vocabulary: Set<string>): Word[][] {
  const runs: Word[][] = [];
  for (const word of words) {
    if (!vocabulary.has(word.text)) continue;
    const run = runs.at(-1);
    const touches = run && /^[\s&-]*$/.test(text.slice(run.at(-1)!.end, word.start));
    if (touches) run.push(word);
    else runs.push([word]);
  }
  return runs;
}

/** Finds which ingredients, dishes and suppliers a sentence talks about. */
export function readNames(business: Business, text: string): Names {
  const { menus, suppliers } = business.province;
  const words = wordsOf(text);
  const dishes = menus.map((menu) => ({ id: menu.id, words: wordsOf(menu.name).map((w) => w.text) }));
  const vocabulary = new Set(dishes.flatMap((dish) => dish.words));

  const menuMentions: MenuMention[] = [];
  let rest = text.toLowerCase();
  for (const run of dishRuns(text, words, vocabulary)) {
    const phrase = run.map((w) => w.text);
    const isDish =
      phrase.some((w) => !COMMON_DISH_WORDS.has(w)) ||
      (phrase.length > 1 && dishes.some((d) => ` ${d.words.join(' ')} `.includes(` ${phrase.join(' ')} `)));
    if (!isDish) continue;

    const scores = dishes.map((dish) => phrase.filter((w) => dish.words.includes(w)).length);
    const best = Math.max(...scores);
    const start = run[0].start;
    const end = run.at(-1)!.end;
    menuMentions.push({ ids: dishes.filter((_, i) => scores[i] === best).map((d) => d.id), index: start });
    // Blank the dish out, so its "ayam" is not read as the ingredient.
    rest = rest.slice(0, start) + ' '.repeat(end - start) + rest.slice(end);
  }

  const ingredients: NameMention[] = [];
  for (const match of rest.matchAll(INGREDIENT_PATTERN)) {
    const id = INGREDIENT_WORDS[match[0]];
    if (id && !ingredients.some((m) => m.id === id)) ingredients.push({ id, index: match.index });
  }

  const supplierMentions: NameMention[] = [];
  for (const supplier of suppliers) {
    const own = wordsOf(supplier.name).map((w) => w.text).filter((w) => !COMMON_SUPPLIER_WORDS.has(w));
    const hit = words.find((w) => own.includes(w.text));
    if (hit) supplierMentions.push({ id: supplier.id, index: hit.start });
  }

  return { ingredients, menus: menuMentions, suppliers: supplierMentions };
}

function exact<T extends { id: string; name: string }>(list: T[], ref: string): T | undefined {
  const wanted = ref.trim().toLowerCase();
  return list.find((item) => item.id === wanted || item.name.toLowerCase() === wanted);
}

/** Looks an ingredient up by id or name. Gives nothing when the name fits none or several. */
export function findIngredient(business: Business, ref: string): Ingredient | undefined {
  const { ingredients } = business;
  const mentions = readNames(business, ref).ingredients;
  return exact(ingredients, ref) ??
    (mentions.length === 1 ? ingredients.find((i) => i.id === mentions[0].id) : undefined);
}

export function findMenu(business: Business, ref: string): MenuRecipe | undefined {
  const { menus } = business.province;
  const mentions = readNames(business, ref).menus;
  return exact(menus, ref) ??
    (mentions.length === 1 && mentions[0].ids.length === 1
      ? menus.find((m) => m.id === mentions[0].ids[0])
      : undefined);
}

export function findSupplier(business: Business, ref: string): Supplier | undefined {
  const { suppliers } = business.province;
  const mentions = readNames(business, ref).suppliers;
  return exact(suppliers, ref) ??
    (mentions.length === 1 ? suppliers.find((s) => s.id === mentions[0].id) : undefined);
}
