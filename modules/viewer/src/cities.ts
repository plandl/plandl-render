import { CITIES, summerTime } from "@plandl/3d";
import type { City } from "@plandl/3d";

// The places of the Sun strip (sun-panel.ts): of the cities it lists, the built-in ones or a page's own (cityList in
// "@plandl/3d"), the one it starts at, and a place a reader remembers or a link has, listed or not.

/** The place shown until the reader chooses one: the one named, else London, or where that is not listed the first. */
export function firstPlace(places: readonly City[], city: string | undefined): City | undefined {
  if (city === undefined) return places.find(({ name }) => name === "London") ?? places[0];
  const named = places.find(({ name }) => name === city);
  if (!named) throw new RangeError(`PlanDL: city "${city}" is not in the list of cities`);
  return named;
}

type Point = { latitude: number; longitude: number };
const within = (a: Point, b: Point, degrees: number): boolean => Math.abs(a.latitude - b.latitude) < degrees && Math.abs(a.longitude - b.longitude) < degrees;
const samePoint = (a: Point, b: Point): boolean => within(a, b, 1e-6);

/** The same place as the page's list has it, by its name and roughly where it is; one of another place's name goes without. */
function asListed(place: City, places: readonly City[]): City {
  const same = places.find(({ name }) => name === place.name);
  if (!same) return place;
  return within(same, place, 1) ? same : { ...place, name: CUSTOM };
}

/** The place at a point: on the page's list, else in the built-in one, whose standard time a link's time is in. */
export function placeAt(point: Point, places: readonly City[]): City | undefined {
  const here = places.find((place) => samePoint(place, point));
  if (here) return here;
  const known = CITIES.find((place) => samePoint(place, point));
  return known && asListed(known, places);
}

/** A place at a latitude and longitude of its own keeps the time of its meridian: an hour for every 15° of longitude. */
export function customPlace(latitude: number, longitude: number): City {
  return { name: CUSTOM, latitude, longitude, utcOffset: Math.round(longitude / 15) };
}

/** The name of a place that has none. */
export const CUSTOM = "custom";

/** The place a reader chose before, maybe on a page with another list: this page's, the built-in one, or as it was. */
export function placeAgain(saved: City, places: readonly City[]): City {
  if (saved.name === CUSTOM) return customPlace(saved.latitude, saved.longitude);
  return placeAt(saved, places) ?? asListed(saved, places);
}

/** A remembered place (sun-panel.ts writes it), or undefined for what is none. */
export function parsePlace(text: string | null): City | undefined {
  const saved = JSON.parse(text ?? "null") as { city?: unknown; latitude?: unknown; longitude?: unknown; utcOffset?: unknown; timeZone?: unknown } | null;
  const { city, latitude, longitude, utcOffset, timeZone } = saved ?? {};
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || !Number.isFinite(utcOffset)) return undefined;
  const place: City = { name: typeof city === "string" ? city : CUSTOM, latitude: latitude as number, longitude: longitude as number, utcOffset: utcOffset as number };
  if (typeof timeZone !== "string") return place;
  const zoned = { ...place, timeZone };
  summerTime(zoned, 1); // Throws for a zone this browser does not know.
  return zoned;
}
