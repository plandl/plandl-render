import { modelSpeech } from "@plandl/3d";
import type { ModelSpeech, Style } from "@plandl/3d";
import { spoken } from "@plandl/svg/internal";
import { ENGLISH } from "./words.js";
import type { ControlWords, ViewerWords } from "./words.js";

// What language a viewer speaks: its words (words.ts), and its dates, times and numbers, by Intl.
//
// It is the `language` option, else that of the nearest lang attribute, <html lang> in the end, if the page has loaded its
// words, by the whole tag or by what it begins with (de-AT is served by "de"); otherwise English (language.ts in
// @plandl/svg). So a page in German that loads no words has the viewer it always had. Each viewer has a Speech of its own,
// which every part of it asks at the moment it writes something, so that the language can change while the viewer stands
// (PlanStage.relabel).

type Values = Readonly<Record<string, string | number>>;
/** The words that are one text each, not a list. */
export type WordId = { [Id in keyof ControlWords]: ControlWords[Id] extends string ? Id : never }[keyof ControlWords];

export interface SpeechOptions {
  /** A BCP 47 tag; else `around`, the language of what the viewer stands in. */
  language?: string;
  words?: Partial<ViewerWords>;
  around?: string | null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export class Speech {
  /** What the numbers, dates and times are written in, and what the controls' lang attribute says. */
  language = "en";
  /** The words other than English: the loaded language's, with the page's own over them. */
  words: Partial<ViewerWords> = {};
  /** What the cities, seasons, weather and styles are called, and why there is no model. */
  model: ModelSpeech = modelSpeech();

  constructor(options: SpeechOptions = {}) {
    this.set(options);
  }

  set(options: SpeechOptions): void {
    ({ language: this.language, words: this.words } = spoken<ViewerWords>(options, "view"));
    this.model = modelSpeech({ language: this.language, words: this.words });
  }

  /** A word, with its {blanks} filled in. */
  t(id: WordId, values?: Values): string {
    const text = this.words[id] ?? ENGLISH[id];
    return values ? text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole)) : text;
  }

  /** What a style looks like; remembered, like the other choices in More. */
  styleTitle(style: Style): string {
    return this.kept(STYLE_TITLES[style]);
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

const STYLE_TITLES = { off: "styleOffTitle", modern: "styleModernTitle", "art-deco": "styleArtDecoTitle", country: "styleCountryTitle" } as const satisfies Record<Style, WordId>;

/** English, for what stands alone: the playground, which builds its own controls. */
export const english = new Speech();
