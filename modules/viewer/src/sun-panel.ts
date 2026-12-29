import { daylight, nightToNight, normalizeDegrees, parseWeather, seasonAt, sunPosition, WEATHERS } from "@plandl/3d";
import type { SunView } from "./view-state.js";
import type { SolarPosition, SunSettings, Weather } from "@plandl/3d";
import { viewerStorage } from "./storage.js";
import { CUSTOM, customPlace, firstPlace, parsePlace, placeAgain, placeAt, placesOf, summerTime } from "./cities.js";
import type { Place } from "./cities.js";
import { english } from "./speech.js";
import type { Speech, WordId } from "./speech.js";
import { sunName } from "./sun-name.js";
import { seasonTrack } from "./season-track.js";
import { PAUSE_ICON, PLAY_ICON, RESET_ICON } from "./icons.js";
import { onConditionsChange, rememberConditions, rememberedConditions } from "./sun-conditions.js";
import type { Conditions } from "./sun-conditions.js";
import { DAY_RATE, OPENING_TIME, playedOn, YEAR_RATE, yearPlayTime } from "./sun-play.js";

// The Sun strip under a plan, in one line: Play, the date and the time, one slider, and where the house stands and which
// way north points. The date and the time are two buttons side by side, each with what it means there under it: the
// season, and where the sun stands. The one pressed says what the slider sets. The date's slider runs through the year,
// its track coloured by the seasons at the place (season-track.ts); the time's through the day, its light band from
// sunrise to sunset. Play moves the slider that shows (sun-play.ts): the time through the day, from deep night through
// dawn, the day and dusk to deep night again (nightToNight), so the light can be watched crossing the rooms and the sky
// and the house lights changing; or the date through the year, from 1 January to 31 December at the time chosen, so the
// garden's seasons and the sun's height can. Each starts over at its end until it is paused. In a 3D style the strip has
// the weather too. Reset puts the day, the time and the weather back. The place and north open a small popover from their chip: a city from a
// short list, the page's own if it gave one (cities.ts), or latitude and longitude, with north as a slider and a number.
// The strip works in the place's standard time and shows what its clock says, which is ahead of that in summer where the
// page gave the city's time zone. The place is remembered across the site, under PLACE_KEY. North belongs
// to the house, so it is remembered for each plan, under NORTH_KEY followed by the plan's key (stage.ts passes it); a plan
// with none saved starts at 0. Both are read again each time the strip opens. The day, the time and the weather the
// reader chose are remembered across the site (sun-conditions.ts), and light the model with the strip shut too. North is any whole degree: type it, slide it, or pull the compass over the plan (compass-pull.ts; stage.ts calls
// setNorth). The drawing itself never turns.

const PLACE_KEY = "plandl-sun-place";
const NORTH_KEY = "plandl-sun-north:";
/** 21 March. */
const EQUINOX = 80;

/** The places the strip lists, and the one it starts at; without a first, its latitude and longitude. */
export interface SunPlaces {
  list: readonly Place[];
  first?: Place;
}

/** The place the reader chose on this site, or undefined. */
function rememberedPlace(places: readonly Place[]): Place | undefined {
  try {
    const saved = parsePlace(viewerStorage().getItem(PLACE_KEY));
    return saved && placeAgain(saved, places);
  } catch {
    // Unreadable or unavailable storage: start from the first place.
    return undefined;
  }
}

function rememberPlace({ name, ...place }: Place): void {
  try {
    viewerStorage().setItem(PLACE_KEY, JSON.stringify({ city: name, ...place }));
  } catch {
    // Storage can be unavailable; the panel still works for this page.
  }
}

/** The north saved for the plan with this key, or 0. */
export function rememberedNorth(key: string | undefined): number {
  if (!key) return 0;
  try {
    const saved = Number(viewerStorage().getItem(NORTH_KEY + key) ?? "0");
    return Number.isFinite(saved) ? Math.round(normalizeDegrees(saved)) % 360 : 0;
  } catch {
    return 0;
  }
}

/** Saves north for the plan with this key; 0, the default, is saved by removing the entry. */
export function rememberNorth(key: string | undefined, north: number): void {
  if (!key) return;
  try {
    if (north === 0) viewerStorage().removeItem(NORTH_KEY + key);
    else viewerStorage().setItem(NORTH_KEY + key, String(north));
  } catch {
    // Storage can be unavailable; north still applies on this page.
  }
}

function formatOffset(hours: number): string {
  const sign = hours < 0 ? "−" : "+";
  const whole = Math.floor(Math.abs(hours));
  const minutes = Math.round((Math.abs(hours) - whole) * 60);
  return `UTC${sign}${whole}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
}

export interface SunState {
  settings: SunSettings;
  /** Degrees clockwise from the top of the drawing. */
  north: number;
  position: SolarPosition;
  /** The weather chosen, which only a 3D style shows. */
  weather: Weather;
}

function range(min: number, max: number, step: number, value: number): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  return input;
}

function number(value: number, step: number, min: number, max: number): HTMLInputElement {
  const input = document.createElement("input");
  input.type = "number";
  input.step = String(step);
  input.min = String(min);
  input.max = String(max);
  input.value = String(value);
  return input;
}

function labelled(...controls: Node[]): HTMLLabelElement {
  const label = document.createElement("label");
  const name = document.createElement("span");
  label.append(name, ...controls);
  return label;
}

/** A chip that opens a popover over the plan or under the strip: a <details>, so it works with the keyboard as it is. */
function popover(className: string): { details: HTMLDetailsElement; label: HTMLSpanElement; body: HTMLDivElement } {
  const details = document.createElement("details");
  details.className = `plandl-sun-pop ${className}`;
  const summary = document.createElement("summary");
  summary.className = "plandl-sun-chip";
  const label = document.createElement("span");
  const caret = document.createElement("span");
  caret.className = "plandl-sun-caret";
  caret.setAttribute("aria-hidden", "true");
  caret.textContent = "▾";
  summary.append(label, caret);
  const body = document.createElement("div");
  body.className = "plandl-sun-popover";
  details.append(summary, body);
  return { details, label, body };
}

/** One of the two buttons that say what the slider sets: a value, with what it means under it. */
function pickButton(className: string): { button: HTMLButtonElement; value: HTMLElement; note: HTMLElement } {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  const value = document.createElement("strong");
  const note = document.createElement("span");
  button.append(value, note);
  return { button, value, note };
}

export interface SunPanel {
  element: HTMLElement;
  state: () => SunState;
  /** Sets north (degrees clockwise from the top of the drawing, any value; kept to a whole 0–359), remembers it for the
   * plan and redraws. */
  setNorth: (degrees: number) => void;
  /**
   * Starts north where a plot says it is (degrees clockwise from the top of the drawing), until the reader moves it, which
   * is not remembered for a plot. Undefined for a plan without one, which starts at the north remembered for it.
   */
  startNorth: (degrees: number | undefined) => void;
  /** Whether the reader, or a link, chose the day, the time or the weather: it then lights the model with the strip shut. */
  chosen: () => boolean;
  /** Offers the weather, or not where nothing shows it. */
  offerWeather: (offered: boolean) => void;
  /** Sets the weather (from a link) without remembering it. */
  setWeather: (weather: Weather) => void;
  /** Stops what plays and keeps where it got to, as the strip closes. */
  close: () => void;
  /** Reads the remembered place and the plan's north again, as the panel opens; the caller redraws. */
  restore: () => void;
  /**
   * Shows a place, day, time and north (from a link), without remembering the place or north: a city on the list when
   * the latitude and longitude are that city's, else those coordinates. Stops what plays; redraws.
   */
  set: (view: SunView) => void;
  /** Says everything again, once the viewer speaks another language. */
  relabel: () => void;
}

const DAY = 1440;
const inDay = (minutes: number): number => ((minutes % DAY) + DAY) % DAY;

/**
 * Builds the panel; `changed` is called with the new state whenever a control moves, and as the day or
 * the year plays. `planKey` names the plan whose north is remembered (no key: north is not remembered).
 */
export function createSunPanel(changed: (state: SunState) => void, planKey?: string, speech: Speech = english, cities?: SunPlaces): SunPanel {
  const places = cities?.list ?? placesOf(undefined);
  // With no city to start at, London's coordinates, as any others.
  const first = cities ? cities.first ?? customPlace(51.507, -0.128) : firstPlace(places, undefined)!;
  let place = rememberedPlace(places) ?? first;
  let north = rememberedNorth(planKey);
  /** North as the plot has it, if it does, and as the reader moved it since. */
  let plotNorth: number | undefined;
  let chosenNorth: number | undefined;
  const northNow = (): number => chosenNorth ?? plotNorth ?? rememberedNorth(planKey);
  // The panel opens on the March equinox at 14:00: the sun is high enough to light the floor through windows that face
  // it, in either hemisphere. (Today's date left many plans unlit in winter, when the sun is low.)
  let day = EQUINOX;
  /** The place's standard time; its clock is ahead of it by `ahead` in summer time. */
  let minutes = OPENING_TIME;
  const ahead = (): number => summerTime(place, day);
  const clock = (standard: number): number => inDay(Math.round(standard) + ahead());
  /** The opening time on the place's clock on the day the strip opens at. */
  const opening = (): number => inDay(OPENING_TIME - summerTime(place, EQUINOX));
  /** Changes the day or the place and holds what the clock says, as summer time begins or ends. */
  const holdingClock = (change: () => void): void => {
    const was = ahead();
    change();
    const now = ahead();
    if (now !== was) minutes = inDay(minutes + was - now);
  };
  let light: { sunrise: number; sunset: number } | undefined;
  /** What Play sweeps through with the time pressed, deep night to deep night, and what it says it does. */
  let span = { start: 0, end: 1440 };
  let playing = 0;
  // Set when Pause stops it, so that Play goes on from there; any other change of time or date starts the next play afresh.
  let paused = false;
  /** Whether the reader chose the time (the slider, or a view's link), which the year then plays at, rather than the day's play leaving it. */
  let timeChosen = true;
  let weather: Weather = "clear";
  /** Whether the day, the time or the weather is the reader's or a link's choice, not the strip's own beginning. */
  let chosen = false;
  const take = (conditions: Conditions | undefined): void => {
    day = conditions?.dayOfYear ?? EQUINOX;
    minutes = conditions?.minutes ?? opening();
    weather = conditions?.weather ?? "clear";
    chosen = conditions !== undefined;
    timeChosen = true;
    paused = false;
  };
  take(rememberedConditions());
  /** The latitude whose seasons the date's track shows. */
  let trackLatitude: number | undefined;

  const element = document.createElement("div");
  element.className = "plandl-sun-panel";
  element.setAttribute("role", "group");
  element.hidden = true;

  // Play / Pause.
  const play = document.createElement("button");
  play.type = "button";
  play.className = "plandl-sun-play";
  play.setAttribute("aria-pressed", "false");

  // What the slider sets, the date or the time, and the two sliders, of which the chosen one shows.
  const datePick = pickButton("plandl-sun-date-pick");
  const timePick = pickButton("plandl-sun-time-pick");
  const picks = document.createElement("span");
  picks.className = "plandl-sun-picks";
  picks.setAttribute("role", "group");
  picks.append(datePick.button, timePick.button);
  const dayInput = range(1, 365, 1, day);
  dayInput.className = "plandl-sun-slider plandl-sun-date";
  const timeInput = range(0, 1435, 5, minutes);
  timeInput.className = "plandl-sun-slider plandl-sun-time";
  const choose = (what: "date" | "time"): void => {
    datePick.button.setAttribute("aria-pressed", String(what === "date"));
    timePick.button.setAttribute("aria-pressed", String(what === "time"));
    dayInput.hidden = what !== "date";
    timeInput.hidden = what !== "time";
  };
  choose("time");
  const pick = (what: "date" | "time"): void => {
    if ((what === "date") === !dayInput.hidden) return;
    stop();
    paused = false;
    choose(what);
    show();
  };
  datePick.button.addEventListener("click", () => pick("date"));
  timePick.button.addEventListener("click", () => pick("time"));

  // The place and north: a chip, and a popover with the city or latitude and longitude, and north.
  const placePop = popover("plandl-sun-place");
  const city = document.createElement("select");
  const cityRow = labelled(city);
  const latitude = number(place.latitude, 0.01, -90, 90);
  const longitude = number(place.longitude, 0.01, -180, 180);
  latitude.className = longitude.className = "plandl-sun-coordinate";
  const northInput = range(0, 359, 1, north);
  const northNumber = number(north, 1, 0, 359);
  northNumber.className = "plandl-sun-degrees";
  const degreeSign = document.createElement("span");
  degreeSign.textContent = "°";
  degreeSign.setAttribute("aria-hidden", "true");
  const coordinates = document.createElement("div");
  coordinates.className = "plandl-sun-coordinates";
  const latitudeRow = labelled(latitude);
  const longitudeRow = labelled(longitude);
  coordinates.append(latitudeRow, longitudeRow);
  const northLabel = labelled(northInput, northNumber, degreeSign);
  northLabel.className = "plandl-sun-north-row";
  const zone = document.createElement("p");
  zone.className = "plandl-sun-zone";
  placePop.body.append(cityRow, coordinates, northLabel, zone);

  // The weather, and back to the beginning.
  const weatherInput = document.createElement("select");
  weatherInput.className = "plandl-sun-weather";
  weatherInput.append(...WEATHERS.map((name) => new Option("", name)));
  weatherInput.hidden = true;
  const reset = document.createElement("button");
  reset.type = "button";
  reset.className = "plandl-sun-reset";
  reset.innerHTML = RESET_ICON;

  // The whole sentence, for screen readers and as the time's title.
  const readout = document.createElement("p");
  readout.className = "plandl-sun-readout";
  readout.setAttribute("aria-live", "polite");

  element.append(play, picks, dayInput, timeInput, weatherInput, placePop.details, reset, readout);

  /** Shows the place in the popover: the list, with a place chosen elsewhere that is not on it, and its coordinates. */
  const showPlace = (): void => {
    const listed = place.name === CUSTOM || places.includes(place) ? places : [...places, place];
    const options = [...listed.map(({ name }) => ({ name, text: speech.cityName(name) })), { name: CUSTOM, text: speech.t("placeCustom") }];
    city.replaceChildren(...options.map(({ name, text }) => new Option(text, name)));
    city.value = place.name;
    // With no city to choose, there are the coordinates only.
    cityRow.hidden = listed.length === 0;
  };
  const showCoordinates = (): void => {
    latitude.value = String(place.latitude);
    longitude.value = String(place.longitude);
  };
  const putPlace = (next: Place): void => {
    holdingClock(() => (place = next));
    showPlace();
  };

  const state = (): SunState => {
    const { latitude, longitude, utcOffset } = place;
    const settings: SunSettings = { latitude, longitude, utcOffset, dayOfYear: day, minutes };
    return { settings, north, position: sunPosition(settings), weather };
  };

  /** Sunrise and sunset for the day and place, drawn as the time's light band, and the year's seasons there. */
  const findLight = (): void => {
    const where = { latitude: place.latitude, longitude: place.longitude, utcOffset: place.utcOffset, dayOfYear: day };
    light = daylight(where);
    span = nightToNight(where);
    // On the slider, which has the clock's time; the sun up all day, or down, is so by any clock.
    const shift = light && light.sunset - light.sunrise < 1440 ? ahead() : 0;
    const percent = (value: number): string => `${(((value + shift) / 1440) * 100).toFixed(2)}%`;
    timeInput.style.setProperty("--sunrise", percent(light?.sunrise ?? 720));
    timeInput.style.setProperty("--sunset", percent(light?.sunset ?? 720));
    if (place.latitude !== trackLatitude) {
      trackLatitude = place.latitude;
      dayInput.style.setProperty("--seasons", seasonTrack(trackLatitude));
    }
  };

  /** What Play says it does with the time pressed. */
  const dayTitle = (): string => {
    if (!light) return speech.t("playDayDarkTitle");
    if (light.sunrise === 0 && light.sunset === 1440) return speech.t("playDayLightTitle");
    const at = (standard: number): string => speech.time(clock(standard));
    return speech.t("playDayTitle", { start: at(span.start), end: at(span.end), sunrise: at(light.sunrise), sunset: at(light.sunset) });
  };

  const show = (): SunState => {
    const now = state();
    const whole = Math.round(minutes);
    const shift = ahead();
    const time = speech.time(clock(minutes));
    timeInput.value = String(shift ? clock(minutes) : whole);
    dayInput.value = String(day);
    const season = speech.seasonName(seasonAt(day, place.latitude).name);
    datePick.value.textContent = speech.day(day);
    datePick.note.textContent = season;
    dayInput.setAttribute("aria-valuetext", speech.join(speech.day(day), season));
    northInput.value = String(north);
    if (document.activeElement !== northNumber) northNumber.value = String(north);
    const name = place.name === CUSTOM ? speech.join(speech.coordinate(place.latitude), speech.coordinate(place.longitude)) : speech.cityName(place.name);
    placePop.label.textContent = `${name} · ${speech.compassPoint(0)} ${north}°`;
    weatherInput.value = weather;
    reset.disabled = !chosen && !playing && day === EQUINOX && minutes === opening();
    reset.title = speech.t(weatherInput.hidden ? "sunReset" : "sunWeatherReset");
    reset.setAttribute("aria-label", reset.title);
    const offset = formatOffset(place.utcOffset + shift / 60);
    zone.textContent = speech.t(shift ? "zoneSummer" : "zoneStandard", { offset });
    const { altitude, azimuth } = now.position;
    const point = speech.compassPoint(azimuth);
    const values = { time, altitude: Math.round(altitude), azimuth: Math.round(azimuth), point };
    timePick.value.textContent = time;
    timePick.note.textContent = altitude <= 0 ? speech.t("night") : altitude < 0.5 ? speech.t(whole < 720 ? "sunrise" : "sunset") : `${values.altitude}° ${point}`;
    readout.textContent = speech.t(altitude > 0 ? "sunAbove" : "sunBelow", values);
    timeInput.setAttribute("aria-valuetext", speech.join(time, timePick.note.textContent!));
    timePick.button.title = `${readout.textContent} ${speech.t(shift ? "zoneSummerShort" : "zoneStandardShort", { offset })}`;
    play.setAttribute("aria-pressed", String(playing !== 0));
    const year = !dayInput.hidden;
    play.setAttribute("aria-label", speech.t(playing ? "pause" : year ? "playYear" : "playDay"));
    play.title = year ? speech.t("playYearTitle", { time: speech.time(clock(yearPlayTime(place, minutes, timeChosen))) }) : dayTitle();
    if (play.dataset.icon !== String(playing !== 0)) {
      play.dataset.icon = String(playing !== 0);
      play.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
    }
    return now;
  };

  const update = (): void => changed(show());

  /** The day, the time and the weather are the reader's choice from now on, here and on the site's other pages. */
  const keep = (): void => {
    chosen = true;
    rememberConditions({ dayOfYear: day, minutes: Math.round(minutes) % 1440, weather });
  };

  const stop = (): void => {
    if (!playing) return;
    cancelAnimationFrame(playing);
    playing = 0;
    show();
  };

  // Play moves what the slider shows from one end to the other, over and over: the time from deep night to deep night, or
  // the date through the year. After Pause it goes on from where it stopped.
  const start = (): void => {
    const year = !dayInput.hidden;
    const from = year ? 1 : span.start;
    const end = year ? 366 : span.end;
    const rate = year ? YEAR_RATE : DAY_RATE;
    let at = year ? day : minutes;
    if (!paused || at < from || at >= end - 1) at = from;
    paused = false;
    if (year) minutes = yearPlayTime(place, minutes, timeChosen);
    const apply = (): void => {
      if (!year) {
        minutes = at;
        timeChosen = false;
        return update();
      }
      // The sun and the seasons are worked out by the day, so a frame within the same day has nothing new to draw.
      const next = Math.floor(at);
      if (next === day) return;
      holdingClock(() => (day = next));
      findLight();
      update();
    };
    let last = performance.now();
    const frame = (now: number): void => {
      if (element.hidden) {
        playing = 0;
        show();
        return;
      }
      at = playedOn(at, now - last, rate, { start: from, end });
      last = now;
      playing = requestAnimationFrame(frame);
      apply();
    };
    playing = requestAnimationFrame(frame);
    apply();
    update();
  };

  const setDay = (value: number): void => {
    paused = false;
    holdingClock(() => (day = Math.max(1, Math.min(365, Math.round(value)))));
    findLight();
    update();
  };

  play.addEventListener("click", () => {
    if (!playing) return start();
    stop();
    paused = true;
    keep();
  });
  // Remembered once let go, not at every step of the slide.
  for (const input of [dayInput, timeInput]) input.addEventListener("change", keep);
  weatherInput.addEventListener("change", () => {
    weather = parseWeather(weatherInput.value) ?? "clear";
    keep();
    update();
  });
  reset.addEventListener("click", () => {
    stop();
    take(undefined);
    rememberConditions(undefined);
    findLight();
    update();
    // It is greyed now, and would drop the focus out of the strip.
    play.focus({ preventScroll: true });
  });
  // Chosen in another viewer or tab. One whose strip is open is being used, and keeps its own.
  onConditionsChange((conditions) => {
    if (!element.hidden) return;
    take(conditions);
    findLight();
    update();
  });
  // The value is read first: stop() puts the sliders back to what played.
  dayInput.addEventListener("input", () => {
    const value = Number(dayInput.value);
    stop();
    chosen = true;
    setDay(value);
  });
  timeInput.addEventListener("input", () => {
    const value = Number(timeInput.value);
    stop();
    paused = false;
    minutes = value;
    if (ahead()) minutes = inDay(value - ahead());
    timeChosen = true;
    chosen = true;
    update();
  });

  const placeChanged = (): void => {
    rememberPlace(place);
    findLight();
    update();
  };
  const coordinate = (input: HTMLInputElement, most: number): number => Math.max(-most, Math.min(most, Number(input.value) || 0));
  const typedPlace = (): Place => customPlace(coordinate(latitude, 90), coordinate(longitude, 180));
  city.addEventListener("change", () => {
    const listed = places.find(({ name }) => name === city.value) ?? (place.name === city.value ? place : undefined);
    putPlace(listed ?? typedPlace());
    if (listed) showCoordinates();
    placeChanged();
  });
  for (const input of [latitude, longitude]) {
    input.addEventListener("input", () => {
      putPlace(typedPlace());
      placeChanged();
    });
  }
  const setNorth = (degrees: number): void => {
    const whole = Math.round(normalizeDegrees(degrees)) % 360;
    if (whole === north) return;
    north = chosenNorth = whole;
    if (plotNorth === undefined) rememberNorth(planKey, north);
    update();
  };
  // Another plan's panel, or another tab, may have changed the place, or this plan's north, since the panel was built.
  const restore = (): void => {
    putPlace(rememberedPlace(places) ?? first);
    showCoordinates();
    if (plotNorth === undefined) chosenNorth = undefined;
    north = northNow();
    findLight();
    show();
  };
  northInput.addEventListener("input", () => setNorth(Number(northInput.value)));
  northNumber.addEventListener("input", () => {
    if (northNumber.value.trim() !== "" && Number.isFinite(Number(northNumber.value))) setNorth(Number(northNumber.value));
  });
  // Typing 360 or -10 is fine: it becomes 0 or 350 once the box is left.
  northNumber.addEventListener("change", () => {
    northNumber.value = String(north);
  });

  // The popover closes on Escape and on a click outside it.
  const pop = placePop.details;
  pop.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !pop.open) return;
    event.preventDefault();
    pop.open = false;
    pop.querySelector<HTMLElement>("summary")?.focus();
  });
  document.addEventListener("pointerdown", (event) => {
    if (pop.open && event.target instanceof Node && !pop.contains(event.target)) pop.open = false;
  });

  const set = (view: SunView): void => {
    stop();
    paused = false;
    place = placeAt(view, places) ?? customPlace(Math.max(-90, Math.min(90, view.latitude)), Math.max(-180, Math.min(180, view.longitude)));
    showPlace();
    showCoordinates();
    day = Math.max(1, Math.min(365, Math.round(view.dayOfYear)));
    minutes = Math.max(0, Math.min(1439, view.minutes));
    timeChosen = true;
    chosen = true;
    north = chosenNorth = Math.round(normalizeDegrees(view.north)) % 360;
    findLight();
    update();
  };

  /** The words that stay as they are whatever the strip shows. */
  const relabel = (): void => {
    const say = (id: WordId, ...elements: Element[]): void => elements.forEach((element) => element.setAttribute("aria-label", speech.t(id)));
    element.setAttribute("aria-label", sunName(!weatherInput.hidden, speech));
    say("sunSlider", picks);
    say("sunDate", dayInput);
    say("sunTime", timeInput);
    say("northLabel", northInput);
    say("northDegrees", northNumber);
    say("weather", weatherInput);
    datePick.button.title = speech.t("sunDateTitle");
    placePop.details.querySelector("summary")!.title = speech.t("sunPlaceTitle");
    northLabel.title = speech.t("northTitle");
    weatherInput.title = speech.t("weatherTitle");
    for (const [row, id] of [[cityRow, "place"], [latitudeRow, "latitude"], [longitudeRow, "longitude"], [northLabel, "north"]] as const) row.firstElementChild!.textContent = speech.t(id);
    WEATHERS.forEach((name, index) => (weatherInput.options[index]!.text = speech.weatherName(name)));
    showPlace();
    show();
  };

  findLight();
  relabel();
  const startNorth = (degrees: number | undefined): void => {
    plotNorth = degrees === undefined ? undefined : Math.round(normalizeDegrees(degrees)) % 360;
    const next = northNow();
    if (next === north) return;
    north = next;
    update();
  };
  return {
    element,
    state,
    setNorth,
    startNorth,
    chosen: () => chosen,
    offerWeather: (offered) => {
      if (weatherInput.hidden !== offered) return;
      weatherInput.hidden = !offered;
      element.setAttribute("aria-label", sunName(offered, speech));
      show();
    },
    setWeather: (value) => {
      weather = value;
      chosen = true;
      update();
    },
    close: () => {
      if (!playing) return;
      stop();
      keep();
    },
    restore,
    set,
    relabel
  };
}
