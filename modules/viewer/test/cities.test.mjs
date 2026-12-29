// The cities the Sun panel lists (src/cities.ts): the built-in ones or a page's own, and the places a reader remembers or
// a link names that are not among them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CITIES } from "@plandl/3d";
import { customPlace, firstPlace, parsePlace, placeAgain, placeAt, placesOf, summerTime } from "../dist/cities.js";

const VIENNA = { name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" };
const DELHI = { name: "Delhi", latitude: 28.61, longitude: 77.21, utcOffset: 5.5 };

test("without a list the built-in cities show, London first", () => {
  assert.equal(placesOf(undefined).length, CITIES.length);
  assert.equal(firstPlace(placesOf(undefined), undefined).name, "London");
});

test("a page's list replaces the built-in one, in its order; the built-in one can be added to", () => {
  assert.deepEqual(placesOf([VIENNA, DELHI]).map(({ name }) => name), ["Vienna", "Delhi"]);
  assert.deepEqual(placesOf([VIENNA, DELHI]).map(({ utcOffset }) => utcOffset), [1, 5.5]);
  const more = placesOf([...CITIES, VIENNA]);
  assert.equal(more.length, CITIES.length + 1);
  assert.equal(firstPlace(more, undefined).name, "London");
});

test("the first shown is the one named, else London, else the first of the list; with none there is none", () => {
  const places = placesOf([VIENNA, DELHI]);
  assert.equal(firstPlace(places, undefined).name, "Vienna");
  assert.equal(firstPlace(places, "Delhi").name, "Delhi");
  assert.throws(() => firstPlace(places, "Paris"), /city "Paris" is not in the list of cities/);
  assert.deepEqual(placesOf([]), []);
  assert.equal(firstPlace([], undefined), undefined);
});

test("a wrong list says which city is wrong, and how", () => {
  const bad = (change, message) => assert.throws(() => placesOf([DELHI, { ...VIENNA, ...change }]), message, JSON.stringify(change));
  assert.throws(() => placesOf("Vienna"), /cities must be a list/);
  assert.throws(() => placesOf([null]), /cities\[0\]: a city needs a name/);
  bad({ name: " " }, /cities\[1\].*a city needs a name/);
  bad({ latitude: undefined }, /cities\[1\] \(Vienna\): latitude must be a number from -90 to 90, not undefined/);
  bad({ latitude: 91 }, /latitude must be .* not 91/);
  bad({ latitude: NaN }, /latitude must be/);
  bad({ latitude: "48.21" }, /latitude must be .* not "48.21"/);
  bad({ longitude: -181 }, /longitude must be a number from -180 to 180/);
  bad({ timeZone: "Europe/Wien-Mitte" }, /"Europe\/Wien-Mitte" is not a time zone/);
  bad({ timeZone: undefined }, /give its timeZone.*or its utcOffset/);
  bad({ timeZone: undefined, utcOffset: 15 }, /utcOffset must be a number from -12 to 14/);
  bad({ name: "Delhi" }, /cities\[1\] \(Delhi\): the name is in the list twice/);
  bad({ latitude: DELHI.latitude, longitude: DELHI.longitude }, /same latitude and longitude as Delhi/);
});

test("a time zone gives standard time to the sun and summer time to the clock, in either hemisphere", () => {
  const [vienna, sydney, delhi, london] = placesOf([VIENNA, { name: "Sydney", latitude: -33.87, longitude: 151.21, timeZone: "Australia/Sydney" }, DELHI, CITIES.find(({ name }) => name === "London")]);
  assert.deepEqual([vienna, sydney].map(({ utcOffset }) => utcOffset), [1, 10]);
  assert.deepEqual([vienna, sydney].map((place) => [summerTime(place, 15), summerTime(place, 196)]), [[0, 60], [60, 0]]);
  // With an offset there is none, as in the built-in list.
  assert.deepEqual([delhi, london].map((place) => summerTime(place, 196)), [0, 0]);
});

test("a remembered place that is not listed still works", () => {
  const places = placesOf([VIENNA, DELHI]);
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
  const places = placesOf([VIENNA]);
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
