// The cities the Sun panel lists (src/cities.ts): the built-in ones or a page's own, and the places a reader remembers or
// a link names that are not among them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CITIES, cityList, summerTime } from "@plandl/3d";
import { customPlace, firstPlace, parsePlace, placeAgain, placeAt } from "../dist/cities.js";

const VIENNA = { name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" };
const DELHI = { name: "Delhi", latitude: 28.61, longitude: 77.21, utcOffset: 5.5 };

test("without a list the built-in cities show, London first", () => {
  assert.equal(cityList(undefined).length, CITIES.length);
  assert.equal(firstPlace(cityList(undefined), undefined).name, "London");
});

test("a page's list replaces the built-in one, in its order; the built-in one can be added to", () => {
  assert.deepEqual(cityList([VIENNA, DELHI]).map(({ name }) => name), ["Vienna", "Delhi"]);
  assert.deepEqual(cityList([VIENNA, DELHI]).map(({ utcOffset }) => utcOffset), [1, 5.5]);
  const more = cityList([...CITIES, VIENNA]);
  assert.equal(more.length, CITIES.length + 1);
  assert.equal(firstPlace(more, undefined).name, "London");
});

test("the first shown is the one named, else London, else the first of the list; with none there is none", () => {
  const places = cityList([VIENNA, DELHI]);
  assert.equal(firstPlace(places, undefined).name, "Vienna");
  assert.equal(firstPlace(places, "Delhi").name, "Delhi");
  assert.throws(() => firstPlace(places, "Paris"), /city "Paris" is not in the list of cities/);
  assert.deepEqual(cityList([]), []);
  assert.equal(firstPlace([], undefined), undefined);
});

test("a remembered place that is not listed still works", () => {
  const places = cityList([VIENNA, DELHI]);
  const paris = CITIES.find(({ name }) => name === "Paris");
  const saved = (place) => parsePlace(JSON.stringify({ city: place.name, latitude: place.latitude, longitude: place.longitude, utcOffset: place.utcOffset, ...(place.timeZone ? { timeZone: place.timeZone } : {}) }));
  // By its coordinates in the built-in list, with its name.
  assert.deepEqual(placeAgain(saved(paris), places), saved(paris));
  // From another page's list.
  const bergen = { name: "Bergen", latitude: 60.39, longitude: 5.32, utcOffset: 1, timeZone: "Europe/Oslo" };
  assert.deepEqual(placeAgain(saved(bergen), places), bergen);
  // The page's own of the same name, at slightly other coordinates.
  assert.equal(placeAgain({ ...DELHI, latitude: 28.7 }, places).latitude, 28.61);
  // Another place of the same name keeps its coordinates, and has no name in this list.
  const other = placeAgain({ name: "Vienna", latitude: 38.9, longitude: -77.26, utcOffset: -5 }, places);
  assert.deepEqual([other.name, other.latitude], ["custom", 38.9]);
  assert.deepEqual(placeAgain(customPlace(10, 46), places), customPlace(10, 46));
});

test("a link's place is found by where it is", () => {
  const places = cityList([VIENNA]);
  assert.equal(placeAt({ latitude: 48.21, longitude: 16.37 }, places).timeZone, "Europe/Vienna");
  const paris = CITIES.find(({ name }) => name === "Paris");
  assert.equal(placeAt(paris, places).name, "Paris");
  assert.equal(placeAt({ latitude: 1, longitude: 2 }, places), undefined);
});

test("what is remembered badly is not used", () => {
  assert.equal(parsePlace(null), undefined);
  assert.equal(parsePlace('{"city":"Paris"}'), undefined);
  assert.throws(() => parsePlace('{"city":"X","latitude":1,"longitude":2,"utcOffset":0,"timeZone":"No/Where"}'));
});
