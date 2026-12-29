// Which language something is said in, the same way in @plandl/svg, @plandl/3d and @plandl/viewer: `language`, a BCP 47
// tag, and `words`, the page's own over that language's.
//
// Each package has the words it says itself, in English in its words.ts and in ten more languages in its lang/, a file
// for each, so that English costs nothing more. Loading one, by importing "@plandl/svg/lang/de" or its like, puts its words
// in the global PlanDLWords under "de", where the packages find them, and so does a script tag's file, which has no
// imports. @plandl/viewer/lang/de has all three packages' words. No page is looked at here: a drawing is in English
// unless it is asked for in another language.

declare global {
  /** The languages loaded, by code. */
  var PlanDLWords: Record<string, object> | undefined;
}

/** Loads a language's words, beside those another package has loaded for it; gives them back. */
export function addWords<Words extends object>(code: string, words: Words): Words {
  const loaded = (globalThis.PlanDLWords ??= {});
  loaded[code] = { ...loaded[code], ...words };
  return words;
}

export interface LanguageOptions<Words> {
  /** A BCP 47 tag: "de", "pt-BR". */
  language?: string;
  /** Words of the page's own in that language, over the ones loaded. */
  words?: Partial<Words>;
}

/** The tag as Intl writes it, or undefined for what is none. */
function canonical(tag: string | null | undefined): string | undefined {
  try {
    return tag ? Intl.getCanonicalLocales(tag.trim().replace(/_/g, "-"))[0] : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The words loaded for a tag, by the whole of it or by what it begins with: zh-Hans-CN, zh-Hans, zh. `has` is a word of
 * the package that asks: a language only another package's words are loaded for is not loaded for this one.
 */
export function loadedWords<Words>(tag: string, has: keyof Words): Words | undefined {
  const parts = tag.toLowerCase().split("-");
  const loaded = new Map(Object.entries(globalThis.PlanDLWords ?? {}).map(([code, words]) => [code.toLowerCase(), words]));
  for (; parts.length > 0; parts.pop()) {
    const words = loaded.get(parts.join("-"));
    if (words && has in words) return words as Words;
  }
  return undefined;
}

const isEnglish = (tag: string): boolean => /^en(-|$)/i.test(tag);
/** The languages already said to be missing: a page draws many times. */
const missed = new Set<string>();

/**
 * What to speak: the language asked for, else the one `around` it, if its words are loaded or given; else English. The
 * words are those that differ from English, so what is left out of them is said in English.
 */
export function spoken<Words extends object>({ language, words: own, around }: LanguageOptions<Words> & { around?: string | null }, has: keyof Words): { language: string; words: Partial<Words> } {
  const asked = canonical(language);
  if (language !== undefined && asked === undefined) throw new RangeError(`PlanDL: language "${language}" is not a language tag such as "de" or "pt-BR"`);
  const tag = asked ?? canonical(around) ?? "en";
  const loaded = loadedWords<Words>(tag, has);
  if (asked && !loaded && !own && !isEnglish(asked) && !missed.has(asked)) {
    missed.add(asked);
    console.warn(`PlanDL has no words for "${asked}" here, so it is in English: import the package's "/lang/…" file for it first, or give it words.`);
  }
  // Without its words it is English, dates and numbers and all.
  return { language: loaded || (own && !isEnglish(tag)) || (asked && isEnglish(asked)) ? tag : "en", words: { ...loaded, ...own } };
}

interface Tagged {
  getAttribute(name: string): string | null;
}

/** The language an element of a page stands in: its own lang attribute, or the nearest one out, <html lang> in the end. */
export function languageAround(element: { closest(selectors: string): Tagged | null; ownerDocument: { documentElement: Tagged } }): string | null {
  return (element.closest("[lang]") ?? element.ownerDocument.documentElement).getAttribute("lang");
}
