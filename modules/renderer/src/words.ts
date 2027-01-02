import { formatArea, formatLength, lengthValue } from "@plandl/core";
import type { Units } from "@plandl/core";
import { spoken } from "./language.js";
import type { LanguageOptions } from "./language.js";

// The words the drawing writes itself, beside the names and labels the plan has: in English unless RenderOptions.words
// has others, or RenderOptions.language names a language whose words are loaded: lang/<code>.ts has them in ten more.
// "{n}" and the like are filled in.

/** A word that goes with a number, for each of the language's plural forms (Intl.PluralRules); "other" is the rest. */
export type Plural = { readonly other: string } & Partial<Readonly<Record<Intl.LDMLPluralRule, string>>>;

export interface DrawingWords {
  /** The drawing's name for screen readers. */
  floorPlan: string;
  /** On a stair or a ramp, the way its arrow goes. */
  stairUp: string;
  stairDown: string;
  /** In a void, whose floor is the storey below. */
  openBelow: string;
  /** On the piece of the building's corridor outside an apartment's front door. */
  corridor: string;
  /** After a building's name on a plot, when it has two or more. */
  storeyCount: Plural;
  /** Lengths and areas; feet and inches are written ′ and ″ in every language. */
  metres: string;
  squareMetres: string;
  squareFeet: string;
  /** The compass's letter for north. */
  northLetter: string;
  // What the pointer shows over parts of the drawing.
  northAngle: string;
  exteriorStairs: string;
  headroom: string;
  gridLineAt: string;
  gridSpan: string;
  overallOutside: string;
  overallGrid: string;
  plotWidth: string;
  plotDepth: string;
}

export const DRAWING_WORDS: DrawingWords = {
  floorPlan: "PlanDL floor plan",
  stairUp: "UP",
  stairDown: "DN",
  openBelow: "open below",
  corridor: "Corridor",
  storeyCount: { one: "{n} storey", other: "{n} storeys" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "N",
  northAngle: "North {n}° clockwise from the top of the drawing",
  exteriorStairs: "Exterior stairs",
  headroom: "2 m clear headroom",
  gridLineAt: "{axis} grid line {n} at {length}",
  gridSpan: "{axis} grid lines {from} to {to}: {length} apart",
  overallOutside: "{axis} overall, outside to outside: {length}",
  overallGrid: "{axis} overall, grid lines {from} to {to}: {length}",
  plotWidth: "Plot {name}, left to right: {length}",
  plotDepth: "Plot {name}, bottom to top: {length}"
};

/** `text` with each {name} replaced by its value. */
export const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

type Single = { [Id in keyof DrawingWords]: DrawingWords[Id] extends string ? Id : never }[keyof DrawingWords];

/** How a drawing says things: its words, and its numbers with the language's decimal mark. */
export interface Say {
  word(id: Single, values?: Readonly<Record<string, string | number>>): string;
  storeys(count: number): string;
  length(millimetres: number): string;
  area(squareMillimetres: number): string;
  /** A length in the drawing's units as a dimension string writes it (dimensionText). */
  dimension(millimetres: number): string;
  /** A length in metres, whatever the units. */
  metres(millimetres: number): string;
}

/** The mark between a number's whole part and its decimals, in a language. */
function decimalMark(language: string): string {
  return new Intl.NumberFormat(language).formatToParts(1.5).find((part) => part.type === "decimal")?.value ?? ".";
}

const metresExactly = (millimetres: number): string => String(Number((millimetres / 1000).toFixed(3)));

/**
 * A grid spacing as its dimension string writes it: metres to the millimetre with trailing zeros dropped ("3.6 m",
 * "0.925 m"), or feet and inches to the nearest inch ("11′ 10″").
 */
export function dimensionText(millimetres: number, units: Units = "metric"): string {
  return units === "us" ? lengthValue(millimetres, "us") : `${metresExactly(millimetres)} m`;
}

export function speaking({ units = "metric", ...asked }: LanguageOptions<DrawingWords> & { units?: Units }): Say {
  const { language, words } = spoken<DrawingWords>({ language: asked.language, words: asked.words }, "floorPlan");
  const mark = decimalMark(language);
  const word = (id: Single, values: Readonly<Record<string, string | number>> = {}): string => fill(words[id] ?? DRAWING_WORDS[id], values);
  const metric = (id: Single, value: string): string => word(id, { n: value.replace(".", mark) });
  // The number core writes, without its unit.
  const number = (text: string): string => text.split(" ")[0]!;
  const metres = (millimetres: number): string => metric("metres", number(formatLength(millimetres, "metric")));
  return {
    word,
    storeys(count) {
      const forms = words.storeyCount ?? DRAWING_WORDS.storeyCount;
      return fill(forms[new Intl.PluralRules(words.storeyCount ? language : "en").select(count)] ?? forms.other, { n: count });
    },
    metres,
    length: (millimetres) => (units === "us" ? lengthValue(millimetres, "us") : metres(millimetres)),
    area: (squareMillimetres) => metric(units === "us" ? "squareFeet" : "squareMetres", number(formatArea(squareMillimetres, units))),
    dimension: (millimetres) => (units === "us" ? lengthValue(millimetres, "us") : metric("metres", metresExactly(millimetres)))
  };
}
