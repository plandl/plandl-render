import type { DetailWords } from "@plandl/3d/viewer";
import type { DrawingWords } from "@plandl/svg";
import { WALK_HINT } from "./walker.js";

// Every word the viewer shows or a screen reader says, by a name, and the same in English. The names, and what is in
// {braces}, are part of the stable API, as a page may give words of its own (ViewerOptions.words): a name is not used for
// something else, and new ones are only added. The other languages are in lang/, each a file a page loads if it wants it,
// so that English costs nothing more. The drawing's own words are in @plandl/svg and those over the things in a styled
// model in @plandl/3d, where they are said; a language has them all in one.

/** What the viewer's own controls say. */
export interface ControlWords {
  /** The group of views, "2D", "3D", Outside and Walk. */
  view: string;
  view2dTitle: string;
  view3dTitle: string;
  outside: string;
  outsideTitle: string;
  walk: string;
  walkTitle: string;
  walkDrawingTitle: string;
  walkStarting: string;
  walkCancel: string;
  /** {view} is "3D" or Outside. */
  walkStop: string;
  sun: string;
  /** On two lines where there is little room, broken at its space; a no-break space holds words together. */
  sunWeather: string;
  /** {name} is Sun, or Sun & weather. */
  sunDrawingTitle: string;
  sunModelTitle: string;

  storey: string;
  storeyShown: string;
  oneStorey: string;
  allStoreys: string;
  /** The storeys of a site whose houses do not name theirs alike, from the ground up. */
  storeyNames: readonly string[];
  /** One above those: {n} storeys above the ground floor, or the {nth} from the ground, which is the first. */
  storeyNumber: string;
  storeyTitle: string;
  storeyWalkTitle: string;
  storeySiteTitle: string;
  storeyOnlyTitle: string;
  house: string;
  indoors: string;
  outdoors: string;
  outsideGate: string;
  outsideDoor: string;
  options: string;
  optionsTitle: string;

  /** The group of Grid, Labels and Clearances. */
  show: string;
  grid: string;
  gridTitle: string;
  gridNumbersTitle: string;
  labels: string;
  labelsTitle: string;
  clearances: string;
  clearancesTitle: string;
  issues: string;
  issuesTitle: string;
  /** After a title: {title}; remembered on this site. */
  remembered: string;

  more: string;
  /** {things} is moreTurn, moreChoices and moreEditor, those that are there. */
  moreTitle: string;
  moreTurn: string;
  moreChoices: string;
  moreEditor: string;
  rotate: string;
  rotateTitle: string;
  rotatedTitle: string;
  mirror: string;
  mirrorTitle: string;
  units: string;
  unitMetric: string;
  unitUs: string;
  unitMetricTitle: string;
  unitUsTitle: string;
  style: string;
  styleTitle: string;
  styleOff: string;
  styleOffTitle: string;
  styleModern: string;
  styleModernTitle: string;
  styleArtDeco: string;
  styleArtDecoTitle: string;
  styleCountry: string;
  styleCountryTitle: string;
  walking: string;
  walkingTitle: string;
  walkingFree: string;
  walkingFreeTitle: string;
  walkingSolid: string;
  walkingSolidTitle: string;
  editor: string;
  editorTitle: string;
  editorTurnedTitle: string;
  source: string;
  sourceTitle: string;
  /** {source} and {others} are the names of a tutorial step's tabs. */
  sourceTurned: string;
  fullScreen: string;
  fullScreenTitle: string;
  fullScreenExit: string;
  fullScreenExitTitle: string;
  zoom: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  fitTitle: string;

  loading: string;
  updating: string;
  stylePlain: string;
  styleApplying: string;
  noWebgl: string;
  threeMissing: string;
  threeFailed: string;
  threeEmpty: string;
  noFloor: string;
  walkInMouse: string;
  walkInTouch: string;
  walkingMouse: string;
  walkingTouch: string;
  walkingFireMouse: string;
  walkingFireTouch: string;

  north: string;
  northAt: string;
  northTitle: string;
  northLabel: string;
  northDegrees: string;
  northCompassTitle: string;
  /** North, north-east and so on round to north-west, as a compass has them. */
  compassPoints: readonly string[];

  sunDate: string;
  sunDateTitle: string;
  sunTime: string;
  sunSlider: string;
  sunPlaceTitle: string;
  place: string;
  placeCustom: string;
  latitude: string;
  longitude: string;
  zoneStandard: string;
  zoneSummer: string;
  zoneStandardShort: string;
  zoneSummerShort: string;
  weather: string;
  weatherTitle: string;
  weatherClear: string;
  weatherFog: string;
  weatherRain: string;
  weatherStorm: string;
  sunReset: string;
  sunWeatherReset: string;
  playDay: string;
  playDayTitle: string;
  playDayDarkTitle: string;
  playDayLightTitle: string;
  playYear: string;
  playYearTitle: string;
  pause: string;
  night: string;
  sunrise: string;
  sunset: string;
  sunAbove: string;
  sunBelow: string;
  winter: string;
  spring: string;
  summer: string;
  autumn: string;
  drySeason: string;
  wetSeason: string;
  tropical: string;
  /** The cities of the list, by their English names (CITIES in "@plandl/3d"). */
  cities: Readonly<Record<string, string>>;
}

/** Every word of the viewer, its drawing and its model: what "@plandl/viewer/lang/<code>" has. */
export interface ViewerWords extends ControlWords, DrawingWords, DetailWords {}

declare global {
  /** The languages the page has loaded, by code (speech.ts). */
  var PlanDLWords: Record<string, ViewerWords> | undefined;
}

/** The controls' words in English; the drawing and the model have theirs. */
export const ENGLISH: ControlWords = {
  view: "View",
  view2dTitle: "The plan as a drawing",
  view3dTitle: "The plan as a 3D model, from straight above with the roofs off: drag to turn it, right-drag to move it",
  outside: "Outside",
  outsideTitle: "The model from outside, from the front left, with the roofs on",
  walk: "Walk",
  walkTitle: "Walk through the house at eye height",
  walkDrawingTitle: "Walk through the house at eye height: press Walk, then a floor",
  walkStarting: "Starting Walk… Press again to cancel",
  walkCancel: "Cancel walking in (Esc)",
  walkStop: "Stop walking, back to {view} (Esc)",
  sun: "Sun",
  sunWeather: "Sun & weather",
  sunDrawingTitle: "{name}: where the sun reaches the floor, for a place, a day and a time",
  sunModelTitle: "{name}: the light of a place, a day and a time",

  storey: "Storey",
  storeyShown: "Storey: {name}",
  oneStorey: "One storey",
  allStoreys: "All storeys",
  storeyNames: ["Ground floor", "First floor", "Second floor", "Third floor", "Fourth floor", "Fifth floor", "Sixth floor", "Seventh floor", "Eighth floor", "Ninth floor", "Tenth floor"],
  storeyNumber: "Floor {n}",
  storeyTitle: "Choose the storey to show",
  storeyWalkTitle: "Choose where to walk",
  storeySiteTitle: "The drawing of a site shows its houses' ground floors",
  storeyOnlyTitle: "This plan has one storey",
  house: "House",
  indoors: "Indoors",
  outdoors: "Outdoors",
  outsideGate: "Outside, at the gate",
  outsideDoor: "Outside, at the front door",
  options: "Options",
  optionsTitle: "Options: the alternatives this plan offers, such as a room's furniture or a porch",

  show: "Show on the drawing",
  grid: "Grid",
  gridTitle: "Grid lines, with the distances between them",
  gridNumbersTitle: "Grid lines, numbered as \"x\" and \"y\" count them",
  labels: "Labels",
  labelsTitle: "Room names and areas",
  clearances: "Clearances",
  clearancesTitle: "Clearances: the clear floor furniture, doors and windows need",
  issues: "Issues",
  issuesTitle: "Issues: where each warning and piece of advice is, with its number",
  remembered: "{title}; remembered on this site",

  more: "More",
  moreTitle: "More: {things}",
  moreTurn: "rotate, mirror",
  moreChoices: "units, style, walking",
  moreEditor: "open in the editor",
  rotate: "Rotate 90°",
  rotateTitle: "Rotate the plan 90° clockwise",
  rotatedTitle: "Turned {n}° clockwise; rotate another 90°",
  mirror: "Mirror",
  mirrorTitle: "Mirror the plan left to right",
  units: "Units",
  unitMetric: "m",
  unitUs: "ft",
  unitMetricTitle: "Metric: m and m²",
  unitUsTitle: "U.S. units: feet and inches, ft²",
  style: "Style",
  styleTitle: "Style in 3D: materials, furniture, light and garden",
  styleOff: "Off",
  styleOffTitle: "Off: the plain model, the fastest",
  styleModern: "Modern",
  styleModernTitle: "Modern: pale oak, white walls and simple lines",
  styleArtDeco: "Art Deco",
  styleArtDecoTitle: "Art Deco: walnut, brass and deep colours",
  styleCountry: "Country",
  styleCountryTitle: "Country: painted wood, brick and patterned cloth",
  walking: "Walking",
  walkingTitle: "Walking in 3D: through walls and furniture, or stopped by them",
  walkingFree: "Free",
  walkingFreeTitle: "Free: walk through furniture, inner walls and shut doors; the outer walls, windows, railings and a plot's fence still stop you",
  walkingSolid: "Solid",
  walkingSolidTitle: "Solid: walls, furniture, the pool and shut doors stop you, and you slide along them",
  editor: "Open in editor",
  editorTitle: "Open this plan in the plandl.com editor, in a new tab; it replaces the plan open there",
  editorTurnedTitle: "Opens the plan as written, not rotated or mirrored, in the plandl.com editor, in a new tab",
  source: "Source",
  sourceTitle: "Show the source, the inferred values and the check",
  sourceTurned: "The plan is turned: {source} shows it turned; {others} show it as written.",
  fullScreen: "Full screen",
  fullScreenTitle: "Show the plan full screen",
  fullScreenExit: "Exit full screen",
  fullScreenExitTitle: "Exit full screen (Esc)",
  zoom: "Zoom",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  fit: "Fit",
  fitTitle: "Fit the whole plan again",

  loading: "Loading the 3D view…",
  updating: "Updating the 3D view…",
  stylePlain: "Showing the plain model…",
  styleApplying: "Applying {style}…",
  noWebgl: "The 3D view needs WebGL, which this browser does not have or has turned off. 2D shows the plan.",
  threeMissing: "The 3D view is not available on this page.",
  threeFailed: "The 3D view could not be loaded.",
  threeEmpty: "The 3D view did not load.",
  noFloor: "No clear floor here. Choose another storey or place the walker on the 2D plan.",
  walkInMouse: WALK_HINT.mouse,
  walkInTouch: WALK_HINT.touch,
  walkingMouse: "Drag to look round. W A S D or the arrow keys to walk, Shift to run; click the floor to go there, a door to shut or open it. Esc, or another view, to stop.",
  walkingTouch: "Drag to look round. Tap the floor to walk there.",
  walkingFireMouse: "Drag to look round. W A S D or the arrow keys to walk, Shift to run; click the floor to go there, a door to shut or open it, a fireplace to light it. Esc, or another view, to stop.",
  walkingFireTouch: "Drag to look round. Tap the floor to walk there, a fireplace to light it.",

  north: "North",
  northAt: "North {n}°",
  northTitle: "Which way north points on the drawing, clockwise from the top: type it, slide it, or pull the compass over the plan",
  northLabel: "North, degrees clockwise from the top of the drawing",
  northDegrees: "North in degrees",
  northCompassTitle: "North: pull an arrow out of the compass to set it",
  compassPoints: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"],

  sunDate: "Day of the year",
  sunDateTitle: "The date: the slider runs through the year, coloured by the seasons here",
  sunTime: "Time of day",
  sunSlider: "What the slider sets",
  sunPlaceTitle: "Where the house stands, and which way north points on the drawing",
  place: "Place",
  placeCustom: "Custom latitude and longitude",
  latitude: "Latitude",
  longitude: "Longitude",
  zoneStandard: "Times are the place's standard time, {offset}, without daylight saving.",
  zoneSummer: "Times are the place's summer time, {offset}.",
  zoneStandardShort: "{offset}, no daylight saving.",
  zoneSummerShort: "{offset}, summer time.",
  weather: "Weather",
  weatherTitle: "The weather outside; rain falls as snow in winter",
  weatherClear: "Clear",
  weatherFog: "Fog",
  weatherRain: "Rain",
  weatherStorm: "Storm",
  sunReset: "Reset the date and the time",
  sunWeatherReset: "Reset the date, the time and the weather",
  playDay: "Play the day",
  playDayTitle: "Play the day, from night at {start} to night at {end}; sunrise {sunrise}, sunset {sunset}",
  playDayDarkTitle: "Play the day: the sun does not rise, only the twilight at noon",
  playDayLightTitle: "Play the day: the sun does not set",
  playYear: "Play the year",
  playYearTitle: "Play the year at {time}, from 1 January to 31 December, over and over",
  pause: "Pause",
  night: "night",
  sunrise: "sunrise",
  sunset: "sunset",
  sunAbove: "{time}: sun {altitude}° above the horizon, from the {point} ({azimuth}°).",
  sunBelow: "{time}: the sun is below the horizon, so nothing is sunlit.",
  winter: "Winter",
  spring: "Spring",
  summer: "Summer",
  autumn: "Autumn",
  drySeason: "Dry season",
  wetSeason: "Wet season",
  tropical: "Tropical",
  cities: {}
};
