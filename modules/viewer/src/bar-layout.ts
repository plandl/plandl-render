import { ENGLISH } from "./words.js";
import { english } from "./speech.js";
import type { Speech } from "./speech.js";

// How the bar of controls is laid out for the room it has (stage.ts, style/controls.css), always in the same order:
// "line", "rows" (the views and Storey over the rest) or "rail" (the two rows as two columns, at the right of the screen).

export type BarLayout = "line" | "rows" | "rail";

/** The narrowest one line takes with three icons, and what one more adds, px; Storey's name is cut short before that. */
const LINE = 640;
const ICON = 40;
/** What Sun & weather takes on one line over its two, px. */
const SUN = 100;
/** The narrowest two rows with room for it, px. */
const SUN_ROWS = 430;
/** A screen no taller than this and wider than tall is a phone held sideways: a bar along its foot would take too much. */
const LOW = 520;

/** What a language's words take in the bar over the English ones the numbers above are for, px; less than none, less. */
export interface WordRoom {
  /** Outside and Walk. */
  views: number;
  /** Sun & weather on two lines, and on one. */
  sun: number;
  sunLine: number;
}

const ENGLISH_ROOM: WordRoom = { views: 0, sun: 0, sunLine: 0 };

/** The room a viewer's words take, measured in the font the controls have. */
export function wordRoom(speech: Speech, controls: HTMLElement): WordRoom {
  const pen = speech.t("outside") === ENGLISH.outside && speech.t("walk") === ENGLISH.walk && speech.t("sunWeather") === ENGLISH.sunWeather ? undefined : document.createElement("canvas").getContext("2d");
  if (!pen) return ENGLISH_ROOM;
  const { fontFamily, fontWeight } = getComputedStyle(controls);
  const width = (text: string, size: number): number => {
    pen.font = `${fontWeight} ${size}px ${fontFamily}`;
    return pen.measureText(text).width;
  };
  const room = (words: Speech): WordRoom => ({
    views: width(words.t("outside"), 14) + width(words.t("walk"), 14),
    sun: Math.max(width(words.t("sun"), 14), ...words.t("sunWeather").split(" ").map((word) => width(word, 12))),
    sunLine: width(words.t("sunWeather"), 14)
  });
  const [own, base] = [room(speech), room(english)];
  return { views: own.views - base.views, sun: own.sun - base.sun, sunLine: own.sunLine - base.sunLine };
}

/** The layout for a bar `width` wide, or for a screen `width` by `height` filled by the plan, with so many icons. */
export function barLayout({ width, height, full, icons, room = ENGLISH_ROOM }: { width: number; height: number; full: boolean; icons: number; room?: WordRoom }): BarLayout {
  if (full && height <= LOW && width > height) return "rail";
  return width >= lineWidth(icons) + room.views + room.sun ? "line" : "rows";
}

const lineWidth = (icons: number): number => LINE + Math.max(0, icons - 3) * ICON;

/** Whether Sun & weather stands on one line in the bar, rather than on two, whichever name the button has now. */
export function sunOnOneLine(layout: BarLayout, width: number, icons: number, room: WordRoom = ENGLISH_ROOM): boolean {
  if (layout === "rail") return false;
  return width >= (layout === "line" ? lineWidth(icons) + SUN + room.views : SUN_ROWS) + room.sunLine;
}
