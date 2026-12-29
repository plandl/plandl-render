// A list of cities of a page's own (cities.ts): checked, with each city's standard time and its summer time.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CITIES, cityList, modelSpeech, summerTime, sunPosition } from "../dist/index.js";

const VIENNA = { name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" };
const DELHI = { name: "Delhi", latitude: 28.61, longitude: 77.21, utcOffset: 5.5 };

test("a list is what it is given, in its order, with standard times; without one it is the built-in one", () => {
  assert.equal(cityList(), CITIES);
  assert.deepEqual(cityList([]), []);
  assert.deepEqual(cityList([VIENNA, DELHI]), [{ ...VIENNA, utcOffset: 1 }, DELHI]);
  assert.equal(cityList([...CITIES, VIENNA]).length, CITIES.length + 1);
  // What the sun is worked out for, and its name in the page's words.
  const [vienna] = cityList([VIENNA]);
  assert.ok(sunPosition({ ...vienna, dayOfYear: 172, minutes: 12 * 60 }).altitude > 60);
  assert.equal(modelSpeech({ words: { cities: { Vienna: "Wien" } } }).city(vienna.name), "Wien");
});

test("a wrong list says which city is wrong, and how", () => {
  const bad = (change, message) => assert.throws(() => cityList([DELHI, { ...VIENNA, ...change }]), message, JSON.stringify(change));
  assert.throws(() => cityList("Vienna"), /cities must be a list/);
  assert.throws(() => cityList([null]), /cities\[0\]: a city needs a name/);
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
  const [vienna, sydney, delhi, london] = cityList([VIENNA, { name: "Sydney", latitude: -33.87, longitude: 151.21, timeZone: "Australia/Sydney" }, DELHI, CITIES.find(({ name }) => name === "London")]);
  assert.deepEqual([vienna, sydney].map(({ utcOffset }) => utcOffset), [1, 10]);
  assert.deepEqual([vienna, sydney].map((place) => [summerTime(place, 15), summerTime(place, 196)]), [[0, 60], [60, 0]]);
  // With an offset there is none, as in the built-in list.
  assert.deepEqual([delhi, london].map((place) => summerTime(place, 196)), [0, 0]);
});
