import { CITIES, daylight, nightToNight, normalizeDegrees, parseWeather, seasonAt, sunPosition, WEATHERS } from "@plandl/3d";
import type { SunView } from "./view-state.js";
import type { SolarPosition, SunSettings, Weather } from "@plandl/3d";
import { viewerStorage } from "./storage.js";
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
// short list (or latitude and longitude), with north as a slider and a number. The place is remembered across the site, under PLACE_KEY. North belongs
// to the house, so it is remembered for each plan, under NORTH_KEY followed by the plan's key (stage.ts passes it); a plan
// with none saved starts at 0. Both are read again each time the strip opens. The day, the time and the weather the
// reader chose are remembered across the site (sun-conditions.ts), and light the model with the strip shut too. North is any whole degree: type it, slide it, or pull the compass over the plan (compass-pull.ts; stage.ts calls
// setNorth). The drawing itself never turns.

const PLACE_KEY = "plandl-sun-place";
const NORTH_KEY = "plandl-sun-north:";
const CUSTOM = "custom";
const NORTH_TITLE = "Which way north points on the drawing, clockwise from the top: type it, slide it, or pull the compass over the plan";
/** 21 March. */
const EQUINOX = 80;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Place {
  city: string;
  latitude: number;
  longitude: number;
  utcOffset: number;
}

function rememberedPlace(): Place {
  const fallback = CITIES.find((city) => city.name === "London")!;
  try {
    const saved = JSON.parse(viewerStorage().getItem(PLACE_KEY) ?? "null") as Partial<Place> | null;
    if (saved && Number.isFinite(saved.latitude) && Number.isFinite(saved.longitude) && Number.isFinite(saved.utcOffset)) {
      return { city: typeof saved.city === "string" ? saved.city : CUSTOM, latitude: saved.latitude!, longitude: saved.longitude!, utcOffset: saved.utcOffset! };
    }
  } catch {
    // Unreadable or unavailable storage: start from the default place.
  }
  return { city: fallback.name, latitude: fallback.latitude, longitude: fallback.longitude, utcOffset: fallback.utcOffset };
}

function rememberPlace(place: Place): void {
  try {
    viewerStorage().setItem(PLACE_KEY, JSON.stringify(place));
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

export function formatDay(day: number): string {
  const date = new Date(Date.UTC(2026, 0, day));
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

export function formatTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function formatOffset(hours: number): string {
  const sign = hours < 0 ? "−" : "+";
  const whole = Math.floor(Math.abs(hours));
  const minutes = Math.round((Math.abs(hours) - whole) * 60);
  return `UTC${sign}${whole}${minutes ? `:${String(minutes).padStart(2, "0")}` : ""}`;
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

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

function labelled(text: string, ...controls: Node[]): HTMLLabelElement {
  const label = document.createElement("label");
  const name = document.createElement("span");
  name.textContent = text;
  label.append(name, ...controls);
  return label;
}

/** A chip that opens a popover over the plan or under the strip: a <details>, so it works with the keyboard as it is. */
function popover(className: string, title: string): { details: HTMLDetailsElement; label: HTMLSpanElement; body: HTMLDivElement } {
  const details = document.createElement("details");
  details.className = `plandl-sun-pop ${className}`;
  const summary = document.createElement("summary");
  summary.className = "plandl-sun-chip";
  summary.title = title;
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
function pickButton(className: string, title: string): { button: HTMLButtonElement; value: HTMLElement; note: HTMLElement } {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.title = title;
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
   * Fixes north where a plot says it is (degrees clockwise from the top of the drawing): the land is on the compass, so
   * north cannot be moved and is not remembered. Undefined frees it again, at the north remembered for the plan.
   */
  fixNorth: (degrees: number | undefined) => void;
  /** Whether a plot fixes north. */
  northFixed: () => boolean;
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
}

/**
 * Builds the panel; `changed` is called with the new state whenever a control moves, and as the day or
 * the year plays. `planKey` names the plan whose north is remembered (no key: north is not remembered).
 */
export function createSunPanel(changed: (state: SunState) => void, planKey?: string): SunPanel {
  const place = rememberedPlace();
  let north = rememberedNorth(planKey);
  /** North as the plot fixes it, if it does. */
  let fixed: number | undefined;
  // The panel opens on the March equinox at 14:00: the sun is high enough to light the floor through windows that face
  // it, in either hemisphere. (Today's date left many plans unlit in winter, when the sun is low.)
  let day = EQUINOX;
  let minutes = OPENING_TIME;
  let light: { sunrise: number; sunset: number } | undefined;
  /** What Play sweeps through with the time pressed, deep night to deep night, and what it says it does. */
  let span = { start: 0, end: 1440 };
  let dayTitle = "";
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
    minutes = conditions?.minutes ?? OPENING_TIME;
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
  element.hidden = true;

  // Play / Pause.
  const play = document.createElement("button");
  play.type = "button";
  play.className = "plandl-sun-play";
  play.setAttribute("aria-pressed", "false");

  // What the slider sets, the date or the time, and the two sliders, of which the chosen one shows.
  const datePick = pickButton("plandl-sun-date-pick", "The date: the slider runs through the year, coloured by the seasons here");
  const timePick = pickButton("plandl-sun-time-pick", "The time: the slider runs through the day, light from sunrise to sunset");
  const picks = document.createElement("span");
  picks.className = "plandl-sun-picks";
  picks.setAttribute("role", "group");
  picks.setAttribute("aria-label", "What the slider sets");
  picks.append(datePick.button, timePick.button);
  const dayInput = range(1, 365, 1, day);
  dayInput.className = "plandl-sun-slider plandl-sun-date";
  dayInput.setAttribute("aria-label", "Day of the year");
  const timeInput = range(0, 1435, 5, minutes);
  timeInput.className = "plandl-sun-slider plandl-sun-time";
  timeInput.setAttribute("aria-label", "Time of day");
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
  const placePop = popover("plandl-sun-place", "Where the house stands, and which way north points on the drawing");
  const city = document.createElement("select");
  city.append(...CITIES.map((entry) => new Option(entry.name, entry.name)), new Option("Custom latitude and longitude", CUSTOM));
  city.value = CITIES.some((entry) => entry.name === place.city) ? place.city : CUSTOM;
  const latitude = number(place.latitude, 0.01, -90, 90);
  const longitude = number(place.longitude, 0.01, -180, 180);
  latitude.className = longitude.className = "plandl-sun-coordinate";
  const northInput = range(0, 359, 1, north);
  northInput.setAttribute("aria-label", "North, degrees clockwise from the top of the drawing");
  const northNumber = number(north, 1, 0, 359);
  northNumber.className = "plandl-sun-degrees";
  northNumber.setAttribute("aria-label", "North in degrees");
  const degreeSign = document.createElement("span");
  degreeSign.textContent = "°";
  degreeSign.setAttribute("aria-hidden", "true");
  const coordinates = document.createElement("div");
  coordinates.className = "plandl-sun-coordinates";
  coordinates.append(labelled("Latitude", latitude), labelled("Longitude", longitude));
  const northLabel = labelled("North", northInput, northNumber, degreeSign);
  northLabel.className = "plandl-sun-north-row";
  northLabel.title = NORTH_TITLE;
  const northName = northLabel.firstElementChild!;
  const zone = document.createElement("p");
  zone.className = "plandl-sun-zone";
  placePop.body.append(labelled("Place", city), coordinates, northLabel, zone);

  // The weather, and back to the beginning.
  const weatherInput = document.createElement("select");
  weatherInput.className = "plandl-sun-weather";
  weatherInput.title = "The weather outside; rain falls as snow in winter";
  weatherInput.setAttribute("aria-label", "Weather");
  weatherInput.append(...WEATHERS.map((name) => new Option(name[0]!.toUpperCase() + name.slice(1), name)));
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

  const current = (): Place => {
    const listed = CITIES.find((entry) => entry.name === city.value);
    if (listed) return { city: listed.name, latitude: listed.latitude, longitude: listed.longitude, utcOffset: listed.utcOffset };
    const lon = Math.max(-180, Math.min(180, Number(longitude.value) || 0));
    // A place not on the list keeps the time of its meridian: an hour for every 15° of longitude.
    return { city: CUSTOM, latitude: Math.max(-90, Math.min(90, Number(latitude.value) || 0)), longitude: lon, utcOffset: Math.round(lon / 15) };
  };

  const state = (): SunState => {
    const where = current();
    const settings: SunSettings = { latitude: where.latitude, longitude: where.longitude, utcOffset: where.utcOffset, dayOfYear: day, minutes };
    return { settings, north, position: sunPosition(settings), weather };
  };

  /** Sunrise and sunset for the day and place, drawn as the time's light band, and the year's seasons there. */
  const findLight = (): void => {
    const where = current();
    const place = { latitude: where.latitude, longitude: where.longitude, utcOffset: where.utcOffset, dayOfYear: day };
    light = daylight(place);
    span = nightToNight(place);
    const percent = (value: number): string => `${((value / 1440) * 100).toFixed(2)}%`;
    timeInput.style.setProperty("--sunrise", percent(light?.sunrise ?? 720));
    timeInput.style.setProperty("--sunset", percent(light?.sunset ?? 720));
    if (where.latitude !== trackLatitude) {
      trackLatitude = where.latitude;
      dayInput.style.setProperty("--seasons", seasonTrack(trackLatitude));
    }
    dayTitle = !light
      ? "Play the day: the sun does not rise, only the twilight at noon"
      : light.sunrise === 0 && light.sunset === 1440
        ? "Play the day: the sun does not set"
        : `Play the day, from night at ${formatTime(Math.round(span.start) % 1440)} to night at ${formatTime(Math.round(span.end) % 1440)}; sunrise ${formatTime(Math.round(light.sunrise))}, sunset ${formatTime(Math.round(light.sunset) % 1440)}`;
  };

  const show = (): SunState => {
    const now = state();
    const where = current();
    const whole = Math.round(minutes);
    timeInput.value = String(whole);
    dayInput.value = String(day);
    const season = seasonAt(day, where.latitude).name;
    datePick.value.textContent = formatDay(day);
    datePick.note.textContent = season;
    dayInput.setAttribute("aria-valuetext", `${formatDay(day)}, ${season}`);
    northInput.value = String(north);
    if (document.activeElement !== northNumber) northNumber.value = String(north);
    const name = where.city === CUSTOM ? `${where.latitude.toFixed(2)}°, ${where.longitude.toFixed(2)}°` : where.city;
    placePop.label.textContent = `${name} · N ${north}°`;
    weatherInput.value = weather;
    reset.disabled = !chosen && !playing && day === EQUINOX && minutes === OPENING_TIME;
    reset.title = weatherInput.hidden ? "Reset the date and the time" : "Reset the date, the time and the weather";
    reset.setAttribute("aria-label", reset.title);
    zone.textContent = `Times are the place's standard time, ${formatOffset(where.utcOffset)}, without daylight saving.`;
    const { altitude, azimuth } = now.position;
    timePick.value.textContent = formatTime(whole % 1440);
    timePick.note.textContent = altitude <= 0 ? "night" : altitude < 0.5 ? (whole < 720 ? "sunrise" : "sunset") : `${Math.round(altitude)}° ${COMPASS[Math.round(azimuth / 45) % 8]}`;
    readout.textContent = altitude > 0
      ? `${formatTime(whole % 1440)}: sun ${Math.round(altitude)}° above the horizon, from the ${COMPASS[Math.round(azimuth / 45) % 8]} (${Math.round(azimuth)}°).`
      : `${formatTime(whole % 1440)}: the sun is below the horizon, so nothing is sunlit.`;
    timeInput.setAttribute("aria-valuetext", `${formatTime(whole % 1440)}, ${timePick.note.textContent}`);
    timePick.button.title = `${readout.textContent} ${formatOffset(where.utcOffset)}, no daylight saving.`;
    play.setAttribute("aria-pressed", String(playing !== 0));
    const year = !dayInput.hidden;
    play.setAttribute("aria-label", playing ? "Pause" : year ? "Play the year" : "Play the day");
    play.title = year ? `Play the year at ${formatTime(Math.round(yearPlayTime(where, minutes, timeChosen)) % 1440)}, from 1 January to 31 December, over and over` : dayTitle;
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
    if (year) minutes = yearPlayTime(current(), minutes, timeChosen);
    const apply = (): void => {
      if (!year) {
        minutes = at;
        timeChosen = false;
        return update();
      }
      // The sun and the seasons are worked out by the day, so a frame within the same day has nothing new to draw.
      const next = Math.floor(at);
      if (next === day) return;
      day = next;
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
    day = Math.max(1, Math.min(365, Math.round(value)));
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
    timeChosen = true;
    chosen = true;
    update();
  });

  const placeChanged = (): void => {
    rememberPlace(current());
    findLight();
    update();
  };
  city.addEventListener("change", () => {
    const listed = CITIES.find((entry) => entry.name === city.value);
    if (listed) {
      latitude.value = String(listed.latitude);
      longitude.value = String(listed.longitude);
    }
    placeChanged();
  });
  for (const input of [latitude, longitude]) {
    input.addEventListener("input", () => {
      city.value = CUSTOM;
      placeChanged();
    });
  }
  const setNorth = (degrees: number): void => {
    if (fixed !== undefined) return;
    const whole = Math.round(normalizeDegrees(degrees)) % 360;
    if (whole === north) return;
    north = whole;
    rememberNorth(planKey, north);
    update();
  };
  // Another plan's panel, or another tab, may have changed the place, or this plan's north, since the panel was built.
  const restore = (): void => {
    const saved = rememberedPlace();
    city.value = CITIES.some((entry) => entry.name === saved.city) ? saved.city : CUSTOM;
    latitude.value = String(saved.latitude);
    longitude.value = String(saved.longitude);
    north = fixed ?? rememberedNorth(planKey);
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
    const listed = CITIES.find((entry) => Math.abs(entry.latitude - view.latitude) < 1e-6 && Math.abs(entry.longitude - view.longitude) < 1e-6);
    city.value = listed ? listed.name : CUSTOM;
    latitude.value = String(Math.max(-90, Math.min(90, view.latitude)));
    longitude.value = String(Math.max(-180, Math.min(180, view.longitude)));
    day = Math.max(1, Math.min(365, Math.round(view.dayOfYear)));
    minutes = Math.max(0, Math.min(1439, view.minutes));
    timeChosen = true;
    chosen = true;
    north = fixed ?? Math.round(normalizeDegrees(view.north)) % 360;
    findLight();
    update();
  };

  findLight();
  show();
  const fixNorth = (degrees: number | undefined): void => {
    const whole = degrees === undefined ? undefined : Math.round(normalizeDegrees(degrees)) % 360;
    if (whole === fixed) return;
    fixed = whole;
    north = fixed ?? rememberedNorth(planKey);
    northInput.disabled = northNumber.disabled = fixed !== undefined;
    northLabel.title = fixed !== undefined ? `This plot fixes north at ${fixed}°` : NORTH_TITLE;
    northName.textContent = fixed !== undefined ? "North, fixed by the plot" : "North";
    update();
  };
  return {
    element,
    state,
    setNorth,
    fixNorth,
    northFixed: () => fixed !== undefined,
    chosen: () => chosen,
    offerWeather: (offered) => {
      if (weatherInput.hidden !== offered) return;
      weatherInput.hidden = !offered;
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
    set
  };
}
