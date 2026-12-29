import { CITIES } from "@plandl/3d";

// The places the Sun strip lists (sun-panel.ts): the built-in cities, or a page's own (ViewerOptions.cities), checked
// here, and what a place's clock says. A place keeps its standard time all year, as the built-in cities and view links
// do, unless a page gives its time zone: then the strip's clock has summer time while the place does. The sun is always
// worked out in standard time, which is what a view's state and links carry.

/** A place the Sun strip offers. Give its time zone, or its standard time as hours ahead of UTC. */
export interface ViewerCity {
  /** Shown as it is; the cities of the built-in list are shown in the viewer's language. */
  name: string;
  /** Degrees, north positive. */
  latitude: number;
  /** Degrees, east positive. */
  longitude: number;
  /** An IANA time zone, such as "Europe/Vienna": the clock then has summer time. Used rather than `utcOffset`. */
  timeZone?: string;
  /** The standard time all year, hours ahead of UTC: 5.5 for India. */
  utcOffset?: number;
}

/** A place with its standard time, hours ahead of UTC. */
export interface Place {
  name: string;
  latitude: number;
  longitude: number;
  utcOffset: number;
  timeZone?: string;
}

const clocks = new Map<string, Intl.DateTimeFormat>();

/** How far a zone's clock is ahead of UTC at an instant, minutes. */
function zoneOffset(timeZone: string, instant: number): number {
  let clock = clocks.get(timeZone);
  if (!clock) clocks.set(timeZone, clock = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }));
  const [, sign, hours, minutes] = /GMT([+-])(\d\d):(\d\d)/.exec(clock.format(instant)) ?? [];
  return hours === undefined ? 0 : (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
}

/** Noon UTC on a day of the year the sun is worked out for (sunInstant in "@plandl/3d"). */
const noon = (dayOfYear: number): number => Date.UTC(2026, 0, dayOfYear, 12);

/** How far a place's clock is ahead of its standard time on a day, minutes: 60 in summer time, else 0. */
export function summerTime(place: Pick<Place, "timeZone" | "utcOffset">, dayOfYear: number): number {
  return place.timeZone ? zoneOffset(place.timeZone, noon(dayOfYear)) - place.utcOffset * 60 : 0;
}

const BUILT_IN: readonly Place[] = CITIES;

/** A page's list of cities, checked: a clear error says which one is wrong, and how. Without one, the built-in list. */
export function placesOf(cities: readonly ViewerCity[] | undefined): readonly Place[] {
  if (cities === undefined) return BUILT_IN;
  if (!Array.isArray(cities)) throw new TypeError("mountViewer: cities must be a list of { name, latitude, longitude, timeZone or utcOffset }");
  const places: Place[] = [];
  cities.forEach((city: ViewerCity, index) => {
    const fail = (what: string): never => {
      throw new RangeError(`mountViewer: cities[${index}]${typeof city?.name === "string" && city.name ? ` (${city.name})` : ""}: ${what}`);
    };
    if (typeof city?.name !== "string" || city.name.trim() === "") fail("a city needs a name");
    const { name, latitude, longitude, timeZone, utcOffset } = city;
    const inRange = (what: string, value: unknown, low: number, high: number): void => {
      if (typeof value !== "number" || !(value >= low && value <= high)) fail(`${what} must be a number from ${low} to ${high}, not ${JSON.stringify(value)}`);
    };
    inRange("latitude", latitude, -90, 90);
    inRange("longitude", longitude, -180, 180);
    let standard = utcOffset;
    if (timeZone !== undefined) {
      try {
        // Summer time is ahead of standard time, in either hemisphere.
        standard = Math.min(zoneOffset(timeZone, noon(1)), zoneOffset(timeZone, noon(182))) / 60;
      } catch {
        fail(`"${timeZone}" is not a time zone such as "Europe/Vienna"`);
      }
    } else if (utcOffset === undefined) fail("give its timeZone, such as \"Europe/Vienna\", or its utcOffset in hours");
    else inRange("utcOffset", utcOffset, -12, 14);
    for (const other of places) {
      if (other.name === name) fail("the name is in the list twice");
      if (samePoint(other, city)) fail(`it is at the same latitude and longitude as ${other.name}`);
    }
    places.push({ name, latitude, longitude, utcOffset: standard!, ...(timeZone !== undefined ? { timeZone } : {}) });
  });
  return places;
}

/** The place shown until the reader chooses one: the one named, else London, or where that is not listed the first. */
export function firstPlace(places: readonly Place[], city: string | undefined): Place | undefined {
  if (city === undefined) return places.find(({ name }) => name === "London") ?? places[0];
  const named = places.find(({ name }) => name === city);
  if (!named) throw new RangeError(`mountViewer: city "${city}" is not in the list of cities`);
  return named;
}

type Point = { latitude: number; longitude: number };
const within = (a: Point, b: Point, degrees: number): boolean => Math.abs(a.latitude - b.latitude) < degrees && Math.abs(a.longitude - b.longitude) < degrees;
const samePoint = (a: Point, b: Point): boolean => within(a, b, 1e-6);

/** The same place as the page's list has it, by its name and roughly where it is; one of another place's name goes without. */
function asListed(place: Place, places: readonly Place[]): Place {
  const same = places.find(({ name }) => name === place.name);
  if (!same) return place;
  return within(same, place, 1) ? same : { ...place, name: CUSTOM };
}

/** The place at a point: on the page's list, else in the built-in one, whose standard time a link's time is in. */
export function placeAt(point: Point, places: readonly Place[]): Place | undefined {
  const here = places.find((place) => samePoint(place, point));
  if (here) return here;
  const known = BUILT_IN.find((place) => samePoint(place, point));
  return known && asListed(known, places);
}

/** A place at a latitude and longitude of its own keeps the time of its meridian: an hour for every 15° of longitude. */
export function customPlace(latitude: number, longitude: number): Place {
  return { name: CUSTOM, latitude, longitude, utcOffset: Math.round(longitude / 15) };
}

/** The name of a place that has none. */
export const CUSTOM = "custom";

/** The place a reader chose before, maybe on a page with another list: this page's, the built-in one, or as it was. */
export function placeAgain(saved: Place, places: readonly Place[]): Place {
  if (saved.name === CUSTOM) return customPlace(saved.latitude, saved.longitude);
  return placeAt(saved, places) ?? asListed(saved, places);
}

/** A remembered place (sun-panel.ts writes it), or undefined for what is none. */
export function parsePlace(text: string | null): Place | undefined {
  const saved = JSON.parse(text ?? "null") as { city?: unknown; latitude?: unknown; longitude?: unknown; utcOffset?: unknown; timeZone?: unknown } | null;
  const { city, latitude, longitude, utcOffset, timeZone } = saved ?? {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(utcOffset)) return undefined;
  const place: Place = { name: typeof city === "string" ? city : CUSTOM, latitude: latitude as number, longitude: longitude as number, utcOffset: utcOffset as number };
  if (typeof timeZone !== "string") return place;
  zoneOffset(timeZone, noon(1)); // Throws for a zone this browser does not know.
  return { ...place, timeZone };
}
