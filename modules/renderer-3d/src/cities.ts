import { CITIES } from "./sun.js";
import type { City } from "./sun.js";

// A list of cities of a page's own, checked, and what a city's clock says. A city keeps its standard time all year, as
// the built-in ones (CITIES) do, unless it has a time zone: then its clock has summer time while the city does. The sun is
// always worked out in standard time (sunPosition).

/** A city for a list of one's own (cityList). Give its time zone, or its standard time as hours ahead of UTC. */
export interface CityOption {
  /** Shown as it is; the cities of the built-in list have names in every language (ModelWords.cities). */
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

const clocks = new Map<string, Intl.DateTimeFormat>();

/** How far a zone's clock is ahead of UTC at an instant, minutes. */
function zoneOffset(timeZone: string, instant: number): number {
  let clock = clocks.get(timeZone);
  if (!clock) clocks.set(timeZone, clock = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" }));
  const [, sign, hours, minutes] = /GMT([+-])(\d\d):(\d\d)/.exec(clock.format(instant)) ?? [];
  return hours === undefined ? 0 : (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
}

/** Noon UTC on a day of the year the sun is worked out for (sunInstant). */
const noon = (dayOfYear: number): number => Date.UTC(2026, 0, dayOfYear, 12);

/**
 * How far a city's clock is ahead of its standard time on a day of the year (1 to 365), minutes: 60 in summer time, else
 * 0. Throws a RangeError for a time zone there is none of.
 */
export function summerTime(city: Pick<City, "timeZone" | "utcOffset">, dayOfYear: number): number {
  return city.timeZone ? zoneOffset(city.timeZone, noon(dayOfYear)) - city.utcOffset * 60 : 0;
}

/** A list of cities, checked, with each one's standard time: a clear error says which is wrong, and how. CITIES without one. */
export function cityList(cities?: readonly CityOption[]): readonly City[] {
  if (cities === undefined) return CITIES;
  if (!Array.isArray(cities)) throw new TypeError("PlanDL: cities must be a list of { name, latitude, longitude, timeZone or utcOffset }");
  const list: City[] = [];
  cities.forEach((city: CityOption, index) => {
    const fail = (what: string): never => {
      throw new RangeError(`PlanDL: cities[${index}]${typeof city?.name === "string" && city.name ? ` (${city.name})` : ""}: ${what}`);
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
    for (const other of list) {
      if (other.name === name) fail("the name is in the list twice");
      if (Math.abs(other.latitude - latitude) < 1e-6 && Math.abs(other.longitude - longitude) < 1e-6) fail(`it is at the same latitude and longitude as ${other.name}`);
    }
    list.push({ name, latitude, longitude, utcOffset: standard!, ...(timeZone !== undefined ? { timeZone } : {}) });
  });
  return list;
}
