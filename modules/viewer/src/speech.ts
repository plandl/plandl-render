import type { Style, Weather } from "@plandl/3d";
import { ENGLISH } from "./words.js";
import type { ControlWords, ViewerWords } from "./words.js";

// What language a viewer speaks: its words (words.ts), and its dates, times and numbers, by Intl.
//
// The languages there are, besides English, are those the page has loaded: "@plandl/viewer/lang/de", or
// plandl-lang-de.js from a script tag, puts its words in the global PlanDLWords under "de", as plandl-3d.js puts the 3D
// view in PlanDL3D, so that the two files of a page without a bundler find each other. A viewer speaks the language of
// its `language` option, else of the nearest lang attribute, <html lang> in the end, if the page has loaded that, by the
// whole tag or by what it begins with (de-AT is served by "de"); otherwise English. So a page in German that loads no
// words has the viewer it always had. Each viewer has a Speech of its own, which every part of it asks at the moment it
// writes something, so that the language can change while the viewer stands (PlanStage.relabel).

type Values = Readonly<Record<string, string | number>>;
/** The words that are one text each, not a list. */
export type WordId = { [Id in keyof ControlWords]: ControlWords[Id] extends string ? Id : never }[keyof ControlWords];

/** The tag as Intl writes it, or undefined for what is none. */
function canonical(tag: string | null | undefined): string | undefined {
  try {
    return tag ? Intl.getCanonicalLocales(tag.trim().replace(/_/g, "-"))[0] : undefined;
  } catch {
    return undefined;
  }
}

/** The words loaded for a tag, by the whole of it or by what it begins with: zh-Hans-CN, zh-Hans, zh. */
export function loadedWords(tag: string): ViewerWords | undefined {
  const parts = tag.toLowerCase().split("-");
  const loaded = new Map(Object.entries(globalThis.PlanDLWords ?? {}).map(([code, words]) => [code.toLowerCase(), words]));
  for (; parts.length > 0; parts.pop()) {
    const words = loaded.get(parts.join("-"));
    if (words) return words;
  }
  return undefined;
}

export interface SpeechOptions {
  /** A BCP 47 tag; else `around`, the language of what the viewer stands in. */
  language?: string;
  words?: Partial<ViewerWords>;
  around?: string | null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const isEnglish = (tag: string): boolean => /^en(-|$)/i.test(tag);

export class Speech {
  /** What the numbers, dates and times are written in, and what the controls' lang attribute says. */
  language = "en";
  /** The words other than English: the loaded language's, with the page's own over them. */
  words: Partial<ViewerWords> = {};

  constructor(options: SpeechOptions = {}) {
    this.set(options);
  }

  set({ language, words: own, around }: SpeechOptions): void {
    const asked = canonical(language);
    if (language !== undefined && asked === undefined) throw new RangeError(`mountViewer: language "${language}" is not a language tag such as "de" or "pt-BR"`);
    const tag = asked ?? canonical(around) ?? "en";
    const loaded = loadedWords(tag);
    this.words = { ...loaded, ...own };
    // Without its words the viewer speaks English, dates and all.
    this.language = loaded || (own && !isEnglish(tag)) || (asked && isEnglish(asked)) ? tag : "en";
    if (asked && !loaded && !own && !isEnglish(asked)) console.warn(`The PlanDL viewer has no words for "${asked}" on this page, so it is in English: load "@plandl/viewer/lang/…" first.`);
  }

  /** A word, with its {blanks} filled in. The drawing's name for screen readers is the drawing's own. */
  t(id: WordId | "floorPlan", values?: Values): string {
    const text = this.words[id] ?? (id === "floorPlan" ? "PlanDL floor plan" : ENGLISH[id]);
    return values ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole)) : text;
  }

  styleName(style: Style): string {
    return this.t(STYLE_WORDS[style]);
  }

  /** What a style looks like; remembered, like the other choices in More. */
  styleTitle(style: Style): string {
    return this.kept(`${STYLE_WORDS[style]}Title`);
  }

  weatherName(weather: Weather): string {
    return this.t(WEATHER_WORDS[weather]);
  }

  /** A season's name (Season.name in "@plandl/3d"). */
  seasonName(name: string): string {
    const id = SEASON_WORDS[name];
    return id ? this.t(id) : name;
  }

  /** A title, and that the choice is remembered. */
  kept(id: WordId): string {
    return this.t("remembered", { title: this.t(id) });
  }

  /** A site's level, counted from 0 on the ground. */
  storeyName(level: number): string {
    return (this.words.storeyNames ?? ENGLISH.storeyNames)[level] ?? this.t("storeyNumber", { n: level, nth: level + 1 });
  }

  /** One of the eight points of the compass, by its bearing in degrees. */
  compassPoint(bearing: number): string {
    const points = this.words.compassPoints ?? ENGLISH.compassPoints;
    return points[Math.round(bearing / 45) % 8]!;
  }

  /** A city of the list, by its name there. */
  cityName(name: string): string {
    return (this.words.cities && Object.hasOwn(this.words.cities, name) ? this.words.cities[name] : undefined) ?? name;
  }

  /** The viewer's own way in plain English, "21 Mar" and "14:00", whatever the browser's English is; else the language's. */
  private get plain(): boolean {
    return this.language === "en";
  }

  /** A day of the year, 1 to 365: "21 Mar". */
  day(dayOfYear: number): string {
    const date = new Date(Date.UTC(2026, 0, dayOfYear));
    if (this.plain) return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
    return new Intl.DateTimeFormat(this.language, { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
  }

  /** A time of day, minutes after midnight: "14:00". */
  time(minutes: number): string {
    if (this.plain) return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    return new Intl.DateTimeFormat(this.language, { timeStyle: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 1, 0, minutes)));
  }

  /** Degrees of latitude or longitude, to two decimals: "51.51°". */
  coordinate(degrees: number): string {
    return `${this.plain ? degrees.toFixed(2) : new Intl.NumberFormat(this.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(degrees)}°`;
  }

  /** Things side by side, without a word between them: "a, b". */
  join(...things: string[]): string {
    return things.join(/^(ja|zh)\b/.test(this.language) ? "、" : ", ");
  }

  /** Things in a sentence: "a, b and c". */
  list(things: readonly string[]): string {
    return new Intl.ListFormat(this.plain ? "en-GB" : this.language, { type: "conjunction" }).format(things);
  }
}

const STYLE_WORDS = { off: "styleOff", modern: "styleModern", "art-deco": "styleArtDeco", country: "styleCountry" } as const satisfies Record<Style, WordId>;
const WEATHER_WORDS = { clear: "weatherClear", fog: "weatherFog", rain: "weatherRain", storm: "weatherStorm" } as const satisfies Record<Weather, WordId>;
const SEASON_WORDS: Readonly<Record<string, WordId>> = { Winter: "winter", Spring: "spring", Summer: "summer", Autumn: "autumn", "Dry season": "drySeason", "Wet season": "wetSeason", Tropical: "tropical" };

/** English, for what stands alone: the playground, which builds its own controls. */
export const english = new Speech();
