import { spoken } from "@plandl/svg/internal";
import type { LanguageOptions } from "@plandl/svg/internal";
import type { Style } from "./styles.js";
import { STYLE_NAMES } from "./styles.js";
import type { Weather } from "./weather.js";

// The words of the 3D view: what the pointer says over the things that move in a styled model, what its cities, seasons,
// weather and styles are called, and why there is no model. The rest of the package has them in English (CITIES,
// Season.name, STYLE_NAMES, an Error's message); modelSpeech says them in another language. The names here are part of the
// stable API, as a page may give words of its own: a name is not used for something else, and new ones are only added.
// The other languages are in lang/.

export interface ModelWords {
  /** The cities of the built-in list, by their English names (CITIES). */
  cities: Readonly<Record<string, string>>;
  weatherClear: string;
  weatherFog: string;
  weatherRain: string;
  weatherStorm: string;
  winter: string;
  spring: string;
  summer: string;
  autumn: string;
  drySeason: string;
  wetSeason: string;
  tropical: string;
  styleOff: string;
  styleModern: string;
  styleArtDeco: string;
  styleCountry: string;
  // What a click does to a thing under the pointer.
  drawCurtains: string;
  openCurtains: string;
  closeBlinds: string;
  openBlinds: string;
  turnTvOn: string;
  turnTvOff: string;
  turnCup: string;
  turnCupBack: string;
  petCat: string;
  openCabinet: string;
  closeCabinet: string;
  pullChairOut: string;
  pushChairIn: string;
  // Why there is no model.
  noWebgl: string;
  threeFailed: string;
  planErrors: string;
  planNoGrid: string;
}

export const MODEL_WORDS: ModelWords = {
  cities: {},
  weatherClear: "Clear",
  weatherFog: "Fog",
  weatherRain: "Rain",
  weatherStorm: "Storm",
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
  drySeason: "Dry season",
  wetSeason: "Wet season",
  tropical: "Tropical",
  styleOff: STYLE_NAMES.off,
  styleModern: STYLE_NAMES.modern,
  styleArtDeco: STYLE_NAMES["art-deco"],
  styleCountry: STYLE_NAMES.country,
  drawCurtains: "Draw curtains",
  openCurtains: "Open curtains",
  closeBlinds: "Close blinds",
  openBlinds: "Open blinds",
  turnTvOn: "Turn TV on",
  turnTvOff: "Turn TV off",
  turnCup: "Turn the cup",
  turnCupBack: "Turn the cup back",
  petCat: "Pet the cat",
  openCabinet: "Open cabinet",
  closeCabinet: "Close cabinet",
  pullChairOut: "Pull chair out",
  pushChairIn: "Push chair in",
  noWebgl: "The 3D view needs WebGL, which this browser does not have or has turned off.",
  threeFailed: "The 3D view could not be loaded.",
  planErrors: "Cannot build a 3D model of a plan with errors.",
  planNoGrid: "Cannot build a 3D model of a plan without a grid."
};

type WordId = Exclude<keyof ModelWords, "cities">;
const WEATHER_WORDS = { clear: "weatherClear", fog: "weatherFog", rain: "weatherRain", storm: "weatherStorm" } as const satisfies Record<Weather, WordId>;
const STYLE_WORDS = { off: "styleOff", modern: "styleModern", "art-deco": "styleArtDeco", country: "styleCountry" } as const satisfies Record<Style, WordId>;
/** The word for each English text above. */
const BY_TEXT = new Map(Object.entries(MODEL_WORDS).filter(([id]) => id !== "cities").map(([id, text]) => [text as string, id as WordId]));

/** The 3D view's names and messages in a language (modelSpeech). */
export interface ModelSpeech {
  /** The language spoken: the one asked for, or "en" where its words are not loaded. */
  readonly language: string;
  /** A city by its name in CITIES; one of the page's own as it is, unless `words.cities` has it. */
  city(name: string): string;
  weather(weather: Weather): string;
  /** A season by its Season.name. */
  season(name: string): string;
  style(style: Style): string;
  /** What a thing that moves says of itself (Detail.label). */
  detail(label: string): string;
  /**
   * What to tell a reader when there is no model: buildScene's or PlanViewer3D's error. One there are no words for says
   * in English what it says itself, and elsewhere, or without an error, that the 3D view could not be loaded.
   */
  failure(error?: unknown): string;
}

/** Says the 3D view's names in a language: `language` once its words are loaded ("@plandl/3d/lang/de"), with `words` over them. */
export function modelSpeech(options: LanguageOptions<ModelWords> & { around?: string | null } = {}): ModelSpeech {
  const { language, words } = spoken<ModelWords>(options, "noWebgl");
  const word = (id: WordId): string => words[id] ?? MODEL_WORDS[id];
  /** An English text of this package in the language, or as it is where it is none of them. */
  const same = (text: string): string => {
    const id = BY_TEXT.get(text);
    return id ? word(id) : text;
  };
  return {
    language,
    city: (name) => (words.cities && Object.hasOwn(words.cities, name) ? words.cities[name]! : name),
    weather: (weather) => word(WEATHER_WORDS[weather]),
    season: same,
    style: (style) => word(STYLE_WORDS[style]),
    detail: same,
    failure(error) {
      if (error === undefined) return word("threeFailed");
      const message = error instanceof Error ? error.message : String(error);
      // three.js's own words for a browser without WebGL ("Error creating WebGL context") mean nothing to a reader.
      if (/webgl/i.test(message)) return word("noWebgl");
      return BY_TEXT.has(message) || /^en\b/.test(language) ? same(message) : word("threeFailed");
    }
  };
}
