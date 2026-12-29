import { resolvePlan, applyPatch, orientPlan, parsePlan, placementOptions } from "@plandl/core";
import type { Diagnostic, FoundPlan, PlanChange, PlanFinder, PlanDocument, ResolvedPlan, Units } from "@plandl/core";
import { highlightPlandl } from "@plandl/core/highlight";
import { renderSvg } from "@plandl/svg";
import type { GridLabels } from "@plandl/svg";
import type { Style } from "@plandl/3d";
import type { Turn } from "@plandl/3d/viewer";
import { connectUnitsButtons, planControls, showUnits } from "./controls.js";
import type { PlanControls } from "./controls.js";
import { createControls, relabelControls } from "./controls-template.js";
import type { ControlsChoice } from "./controls-template.js";
import { gridPreference, setGridPreference } from "./grid-preference.js";
import { firstPlace, placesOf } from "./cities.js";
import type { ViewerCity } from "./cities.js";
import { Speech } from "./speech.js";
import type { ViewerWords } from "./words.js";
import { figureStage, setThreeSource } from "./stage.js";
import type { PlanStage, ThreeSource } from "./stage.js";
import { useStorage } from "./storage.js";
import type { ViewerStorage } from "./storage.js";
import { diagnosticText } from "./diagnostic-text.js";
import { connectOptionsMenu, isDefaultSelection, selectionFor, toggledSelection } from "./option-picker.js";
import { syncStoreyPicker } from "./storey-picker.js";
import { onUnitsChange, unitsPreference } from "./units-preference.js";
import { turned } from "./turn-drawing.js";
import type { PlanViewHandle, PlanViewState } from "./view-state.js";

// One plan viewer: a PlanDL plan drawn in an element, with the controls under it (controls-template.ts, controls.ts):
// one bar with the views (2D, 3D, Outside, Walk), Sun, Storey and full screen (stage.ts), Grid, Labels and Clearances,
// and More, with Rotate and Mirror, units, style, walking and Open in editor; Source (on plandl.org's examples) under
// it. Rotate (a quarter turn clockwise) and Mirror (left to right) turn the plan's JSON (orientPlan), not the picture, so
// the wall named top is always the one drawn at the top; under a tutorial step the Source tab shows the turned JSON too.
// The Grid, Labels and Clearances toggles and the m / ft switch act on every viewer on the page, as one reader's
// choice; grid and units are remembered (storage.ts), and the units are shared with the playground.
// Each viewer speaks a language (speech.ts), its page's where the page has loaded that, and can be told another.
// The grid's lines are labelled with the distances between them, in the chosen units, unless `gridLabels` is
// "numbers": each line's index, as plandl.org shows them to readers learning the language.
// The element gets `plandlView` (view-state.ts): its whole view as JSON, a way to show a view, for links to it, and a
// way to walk in at a spot.

/** The buildings a plot spec's sockets take, by hash: their text, and where they were found (for messages). */
export type PlacedPlans = Record<string, FoundPlan>;

export interface ViewerOptions {
  /** The plan's JSON, as text; else the element's data-source. */
  source?: string;
  /** The buildings a plot spec's spots take, by hash; else the element's data-placed (JSON). */
  placed?: PlacedPlans;
  /** A view to open on (view-state.ts, or parseViewQuery in "@plandl/viewer/link"); else the drawing. */
  state?: Partial<PlanViewState>;
  /** Which controls show (controls-template.ts): all of them unless set to false. */
  controls?: ControlsChoice;
  /**
   * The style the 3D view shows until the reader chooses one in More: "off", "modern", "art-deco" or "country";
   * DEFAULT_STYLE of "@plandl/3d" unless given. With `controls: { style: false }` it stays the page's.
   */
  style?: Style;
  /** How the grid's lines are labelled: "dimensions" (distances between them, the default) or "numbers". */
  gridLabels?: GridLabels;
  /** Names the plan, so that its north is remembered for it on this site; without one, north is not remembered. */
  planKey?: string;
  /** The drawing's description for screen readers. "PlanDL floor plan", in the viewer's language, unless given. */
  alt?: string;
  /**
   * The language of everything the viewer says, as a BCP 47 tag ("de", "pt-BR"): one of ten besides English, once the
   * page has loaded it, by importing "@plandl/viewer/lang/de" or with a script tag for plandl-lang-de.js, or any other
   * with `words`. Else the language of the nearest `lang` attribute, the page's in the end, if that is loaded; else English.
   */
  language?: string;
  /** Words of the page's own in that language, over the viewer's (ViewerWords has their names). */
  words?: Partial<ViewerWords>;
  /**
   * The cities the Sun panel lists, in this order, instead of the built-in ones (CITIES of "@plandl/3d", to add to:
   * `[...CITIES, { name: "Vienna", latitude: 48.21, longitude: 16.37, timeZone: "Europe/Vienna" }]`). With none, `[]`, the
   * reader gives a latitude and longitude. A place a reader chose before, or a view has, is shown whether listed or not.
   */
  cities?: readonly ViewerCity[];
  /** The name of the city the Sun panel shows until the reader chooses one; London unless given, or else the first. */
  city?: string;
  /** Whether the drawing and the model offer full screen; true unless false (a frame that refuses it). */
  fullscreen?: boolean;
  /** Where the page's viewers remember the reader's choices: localStorage unless given (storage.ts). Page-wide. */
  storage?: ViewerStorage | "memory";
  /** Where the 3D view comes from: an import() of "@plandl/3d/viewer", or plandl-3d.js's address. Page-wide. */
  three?: ThreeSource;
  /**
   * Called with the view, once the reader stops changing it for a moment (turning, walking, the Sun panel, a toggle),
   * and only when it differs from the last one told. An MCP app tells the model what the user sees from here.
   */
  onViewChange?: (state: PlanViewState) => void;
}

/** A mounted viewer: its view, and a way to show another view or another plan. */
export interface ViewerHandle extends PlanViewHandle {
  /** The element the viewer is in. */
  readonly element: HTMLElement;
  /** Shows another plan (and the plans it places) in the same viewer, keeping the view where it can. */
  setSource(source: string, placed?: PlacedPlans): void;
  /**
   * Changes the plan shown by a JSON Merge Patch (RFC 7396: the part of the plan that changes, null to delete) and shows
   * the changed plan; the result says what changed, object by object. When the plan or the patch is not JSON, the plan
   * stays as it is and the result has no source.
   */
  applyPatch(patch: string): { source?: string; changes: PlanChange[]; diagnostics: Diagnostic[] };
  /** Says everything in another language, as the options `language` and `words` do, with the view as it is. */
  setLanguage(language?: string, words?: Partial<ViewerWords>): void;
  /** Takes the viewer off the element and out of the page's shared toggles, and lets the 3D view go. */
  destroy(): void;
}

/** How long the view must stay still before onViewChange hears of it, ms. */
const QUIET_MS = 900;
/** Plans given this soon after one another are being typed, ms. */
const TYPING_MS = 1000;

interface Mounted {
  element: HTMLElement;
  controls: PlanControls;
  stage?: PlanStage;
  orientation: { rotate: number; mirror: boolean };
  options: ViewerOptions;
  render(): void;
}

// The page's viewers, and the choices they share.
const mounted = new Set<Mounted>();
let page: { grid: boolean; labels: boolean; clearances: boolean; units: Units } | undefined;
let pageIndex = 0;

function shared(): NonNullable<typeof page> {
  if (!page) {
    page = { grid: gridPreference(), labels: true, clearances: false, units: unitsPreference() };
    onUnitsChange((chosen) => {
      page!.units = chosen;
      renderAll();
    });
  }
  return page;
}

function renderAll(): void {
  const { grid, labels, clearances, units } = shared();
  for (const viewer of mounted) {
    viewer.controls.grid.checked = grid;
    viewer.controls.labels.checked = labels;
    viewer.controls.clearances.checked = clearances;
    showUnits(viewer.controls.units, units);
    viewer.render();
  }
}

/** The canvas and the controls in an element: plandl.org's figure markup, or built here. */
function parts(element: HTMLElement, options: ViewerOptions, speech: Speech): { controls: PlanControls; canvas: HTMLElement } | undefined {
  element.classList.add("plandl-view");
  let canvas = element.querySelector<HTMLElement>(".plandl-view-canvas");
  if (!canvas) {
    canvas = document.createElement("div");
    canvas.className = "plandl-view-canvas";
    element.prepend(canvas);
  }
  // Built here when the page carries none.
  if (!element.querySelector(".plandl-controls")) {
    const caption = document.createElement(element.tagName === "FIGURE" ? "figcaption" : "div");
    caption.className = "plandl-view-caption";
    caption.append(createControls(options.controls, gridLabelsOf(element), speech));
    canvas.after(caption);
  } else if (speech.language !== "en" || options.words) relabelControls(element.querySelector<HTMLElement>(".plandl-controls")!, options.controls ?? {}, gridLabelsOf(element), speech);
  const controls = planControls(element);
  return controls ? { controls, canvas } : undefined;
}

const gridLabelsOf = (element: HTMLElement): GridLabels => (element.dataset.gridLabels === "numbers" ? "numbers" : "dimensions");

/** What the element stands in is written in: its own lang attribute, or the nearest one out. */
const languageAround = (element: HTMLElement): string | null => (element.closest("[lang]") ?? document.documentElement).getAttribute("lang");

/** Shows a PlanDL plan in `element`, with its controls; see ViewerOptions. */
export function mountViewer(element: HTMLElement, options: ViewerOptions = {}): ViewerHandle {
  // What a page got wrong is said before anything is changed.
  const speech = new Speech({ language: options.language, words: options.words, around: languageAround(element) });
  const list = placesOf(options.cities);
  const places = { list, first: firstPlace(list, options.city) };
  if (options.storage) useStorage(options.storage);
  if (options.three) setThreeSource(options.three);
  if (options.source !== undefined) element.dataset.source = options.source;
  if (options.placed) element.dataset.placed = JSON.stringify(options.placed);
  if (options.gridLabels) element.dataset.gridLabels = options.gridLabels;
  const found = parts(element, options, speech);
  if (!found) throw new Error("mountViewer: the element's controls are incomplete");
  const { controls } = found;
  const index = pageIndex++;
  const view = shared();
  const orientation = { rotate: 0, mirror: false };
  const viewer: Mounted = { element, controls, orientation, options, render: () => render() };
  viewer.stage = figureStage(element, controls, () => render(), options.planKey ?? (element.dataset.plan || undefined), options.fullscreen, options.style, speech, places);
  const stage = viewer.stage;
  // The options the reader picked, or undefined for the plan's defaults; and the plan as last drawn, for the menu.
  let wanted: string[] | undefined;
  // The same plan drawn again, as each time 3D and 2D change places, is the same object, so that its model stands.
  let shown: { from: string; document: PlanDocument; plan: ResolvedPlan } | undefined;
  const optionsMenu = connectOptionsMenu(controls, () => shown?.plan, (option) => {
    if (!shown?.plan.options) return;
    wanted = toggledSelection(shown.document, shown.plan.options.picked, option);
    render(speech.t("updating"));
  });

  /** Draws the plan again. `message` is what the pill says while a changed plan's model is built (PlanStage.show). */
  function render(message?: string): void {
    const canvas = element.querySelector<HTMLElement>(".plandl-view-canvas");
    if (!canvas) return;
    const { rotate, mirror } = orientation;
    const written = element.dataset.source ?? "";
    let source: string;
    try {
      // A plan with errors cannot be turned: it is drawn as written, with its errors.
      source = rotate !== 0 || mirror ? (orientPlan(written, rotate / 90, mirror) ?? written) : written;
    } catch (error) {
      // A plot spec, whose sockets take buildings, cannot be turned as a whole.
      const message = document.createElement("p");
      message.className = "plandl-view-error";
      message.textContent = error instanceof Error ? error.message : String(error);
      canvas.replaceChildren(message);
      return;
    }
    showTurnedSource(element, source, source !== written, speech);
    const editorLink = controls.editorLink;
    if (editorLink) editorLink.title = speech.t(rotate !== 0 || mirror ? "editorTurnedTitle" : "editorTitle");
    const from = JSON.stringify([source, element.dataset.placed, wanted]);
    if (shown?.from !== from) {
      const parsed = parsePlan(source);
      // A plan with options is drawn, and checked, as the reader picked them, or as it picks them by default.
      const selection = selectionFor(parsed.document, wanted);
      const resolved = resolvePlan(parsed.document, parsed.diagnostics, { ...placedFinder(element), ...(selection ? { selection } : {}) });
      shown = { from, document: parsed.document, plan: resolved };
    }
    const { plan } = shown;
    optionsMenu.sync();
    const errors = plan.diagnostics.filter((diagnostic) => diagnostic.severity === "error");
    if (errors.length > 0) {
      const message = document.createElement("p");
      message.className = "plandl-view-error";
      message.textContent = errors.map(diagnosticText).join("\n");
      if (stage) stage.showError(message);
      else canvas.replaceChildren(message);
      return;
    }
    const { storeySelect, storeyLabel } = controls;
    const storey = storeySelect && storeyLabel ? syncStoreyPicker(storeySelect, storeyLabel, plan, stage?.threeD, speech) : undefined;
    const { grid, labels, clearances, units } = shared();
    (stage?.drawing ?? canvas).innerHTML = renderSvg(plan, {
      grid,
      gridLabels: gridLabelsOf(element),
      clearances,
      labels,
      storey,
      keepGridSpace: true,
      units,
      language: speech.language,
      words: speech.words,
      ...stage?.svgOptions(plan)
    });
    stage?.show(plan, storey, message);
    // Several plans share a page: give each SVG title a unique id and the element's description.
    const svg = (stage?.drawing ?? canvas).querySelector("svg");
    const title = svg?.querySelector("title");
    if (svg && title) {
      title.id = `plandl-view-title-${index}`;
      title.textContent = options.alt ?? (element.dataset.alt || speech.t("floorPlan"));
      svg.setAttribute("aria-labelledby", title.id);
    }
  }

  // The page's shared toggles.
  controls.grid.checked = view.grid;
  controls.labels.checked = view.labels;
  controls.clearances.checked = view.clearances;
  controls.grid.addEventListener("change", () => {
    shared().grid = controls.grid.checked;
    setGridPreference(controls.grid.checked);
    renderAll();
  });
  controls.clearances.addEventListener("change", () => {
    shared().clearances = controls.clearances.checked;
    renderAll();
  });
  controls.labels.addEventListener("change", () => {
    shared().labels = controls.labels.checked;
    renderAll();
  });
  connectUnitsButtons(controls.units);
  connectSourcePanel(controls.source);
  controls.storeySelect?.addEventListener("change", () => render());
  const { rotate: rotateButton, mirror: mirrorButton } = controls;
  const rotateTitle = (): void => {
    if (rotateButton) rotateButton.title = orientation.rotate === 0 ? speech.t("rotateTitle") : speech.t("rotatedTitle", { n: orientation.rotate });
  };
  const turn = (by: Turn): void => {
    const change = (): void => {
      Object.assign(orientation, turned(orientation, by));
      rotateTitle();
      mirrorButton?.setAttribute("aria-pressed", String(orientation.mirror));
      render();
    };
    if (stage) void stage.turn(by, change);
    else change();
  };
  rotateButton?.addEventListener("click", () => turn("rotate"));
  mirrorButton?.addEventListener("click", () => turn("mirror"));

  function state(): PlanViewState {
    const { grid, labels, clearances, units } = shared();
    const current: PlanViewState = { mode: "2d", rotate: orientation.rotate, mirror: orientation.mirror, grid, labels, clearances, units };
    const picked = shown?.plan.options?.picked;
    if (picked && !isDefaultSelection(shown!.document, picked)) current.options = picked;
    if (!stage) return current;
    const { mode, look, sun, style, weather, model } = stage.view();
    current.mode = mode;
    const storey = controls.storeySelect && controls.storeyLabel && !controls.storeyLabel.hidden ? controls.storeySelect.value : "";
    if (storey) current.storey = storey;
    if (look) current.look = look;
    if (sun) current.sun = sun;
    if (style) current.style = style;
    if (weather) current.weather = weather;
    if (model?.camera) current.camera = model.camera;
    if (model?.walk) current.walk = model.walk;
    if (model?.doors) current.doors = model.doors;
    return current;
  }

  async function apply(next: Partial<PlanViewState>): Promise<void> {
    if (next.rotate !== undefined) {
      orientation.rotate = (((Math.round(next.rotate / 90) * 90) % 360) + 360) % 360;
      rotateTitle();
    }
    if (next.mirror !== undefined) {
      orientation.mirror = next.mirror;
      mirrorButton?.setAttribute("aria-pressed", String(orientation.mirror));
    }
    // Page-wide, as when the reader sets them, but not remembered for the site.
    const choices = shared();
    if (next.grid !== undefined) choices.grid = next.grid;
    if (next.labels !== undefined) choices.labels = next.labels;
    if (next.clearances !== undefined) choices.clearances = next.clearances;
    if (next.units !== undefined) choices.units = next.units;
    if (next.storey !== undefined && controls.storeySelect) controls.storeySelect.value = next.storey;
    if (next.options !== undefined) wanted = next.options;
    renderAll();
    if (!stage) return;
    const model = {
      ...(next.camera ? { camera: next.camera } : {}),
      ...(next.walk ? { walk: next.walk } : {}),
      ...(next.doors ? { doors: next.doors } : {})
    };
    await stage.applyView({
      ...(next.mode ? { mode: next.mode } : {}),
      ...(next.look ? { look: next.look } : {}),
      ...("sun" in next ? { sun: next.sun } : {}),
      ...(next.style ? { style: next.style } : {}),
      ...(next.weather ? { weather: next.weather } : {}),
      ...(Object.keys(model).length > 0 ? { model } : {})
    });
  }

  // Telling the host what the reader sees, once they stop.
  let told = "";
  let quiet: ReturnType<typeof setTimeout> | undefined;
  const listened = ["pointerup", "keyup", "wheel", "click", "change", "input", "touchend"];
  const changed = (): void => {
    clearTimeout(quiet);
    quiet = setTimeout(() => {
      const now = state();
      const text = JSON.stringify(now);
      if (text === told) return;
      told = text;
      options.onViewChange?.(now);
    }, QUIET_MS);
  };
  if (options.onViewChange) for (const type of listened) element.addEventListener(type, changed, { passive: true });

  let sourceSet = -Infinity;
  const handle: ViewerHandle = {
    element,
    state,
    async apply(next) {
      await apply(next);
      if (options.onViewChange) changed();
    },
    async walkIn(spot) {
      // Degrees, as in a walk view; the stage's spot, as the drawing's press makes it, has radians.
      await stage?.walkIn({ ...spot, heading: (spot.heading * Math.PI) / 180 });
      if (options.onViewChange) changed();
    },
    setSource(source, placed) {
      element.dataset.source = source;
      if (placed) element.dataset.placed = JSON.stringify(placed);
      else delete element.dataset.placed;
      // One change after another is someone typing: they are not told of each.
      const now = performance.now();
      render(now - sourceSet < TYPING_MS ? undefined : speech.t("updating"));
      sourceSet = now;
      if (options.onViewChange) changed();
    },
    applyPatch(patch) {
      const result = applyPatch(element.dataset.source ?? "", patch);
      if (result.source !== undefined) handle.setSource(result.source, element.dataset.placed ? JSON.parse(element.dataset.placed) as PlacedPlans : undefined);
      return result;
    },
    setLanguage(language, words) {
      speech.set({ language, words, around: languageAround(element) });
      relabelControls(controls.root, options.controls ?? {}, gridLabelsOf(element), speech);
      rotateTitle();
      optionsMenu.sync();
      render();
      stage?.relabel();
    },
    destroy() {
      clearTimeout(quiet);
      for (const type of listened) element.removeEventListener(type, changed);
      mounted.delete(viewer);
      stage?.dispose();
      element.replaceChildren();
      delete (element as HTMLElement & { plandlView?: PlanViewHandle }).plandlView;
    }
  };
  (element as HTMLElement & { plandlView?: PlanViewHandle }).plandlView = handle;
  mounted.add(viewer);
  render();
  if (options.state) {
    void handle.apply(options.state);
  } else if (options.onViewChange) {
    told = JSON.stringify(state());
  }
  return handle;
}

/** The buildings a plot's sockets take, from the element's data-placed ({ hash: { source, origin } }). */
function placedFinder(element: HTMLElement): ReturnType<typeof placementOptions> {
  if (!element.dataset.placed) return {};
  const placed = JSON.parse(element.dataset.placed) as PlacedPlans;
  const find: PlanFinder = (hash) => hash === undefined ? undefined : placed[hash] ?? { missing: "among the plans this page carries" };
  return placementOptions(find);
}

/** The tabs after a figure: a tutorial step's (plandl-step), or an example's Source panel (a <details> after the figure). */
function tabsAfter(element: HTMLElement): HTMLElement | undefined {
  const next = element.nextElementSibling;
  if (next?.classList.contains("plandl-step-views")) return next as HTMLElement;
  if (next?.classList.contains("plandl-source-panel")) return next.querySelector<HTMLElement>(".plandl-source-views") ?? undefined;
  return undefined;
}

/** The Source tab's code as the page has it, the plan as written and highlighted at build time, to put back. */
const writtenSource = new WeakMap<HTMLElement, string>();

/**
 * While the plan is turned, the Source tab after its figure shows the turned source, highlighted as the page
 * highlights it (highlight.ts), and a note says the other tabs still describe the plan as written.
 */
function showTurnedSource(element: HTMLElement, source: string, turned: boolean, speech: Speech): void {
  const tabs = tabsAfter(element);
  if (!tabs) return;
  const buttons = [...tabs.querySelectorAll<HTMLElement>("[role=tab]")];
  const button = buttons.find((tab) => tab.textContent?.trim() === "Source" || tab.textContent?.trim() === speech.t("source"));
  const panelId = button?.getAttribute("aria-controls");
  const code = panelId ? document.getElementById(panelId)?.querySelector<HTMLElement>("pre code") : undefined;
  if (code) {
    if (!writtenSource.has(code)) writtenSource.set(code, code.innerHTML);
    code.innerHTML = turned ? highlightPlandl(source) : writtenSource.get(code)!;
  }
  let note = tabs.querySelector<HTMLElement>(".plandl-turned-note");
  if (turned) {
    const others = buttons.filter((tab) => tab !== button).map((tab) => tab.textContent?.trim() ?? "");
    if (!note) {
      note = document.createElement("p");
      note.className = "plandl-turned-note";
      tabs.prepend(note);
    }
    note.textContent = speech.t("sourceTurned", { source: button?.textContent?.trim() ?? speech.t("source"), others: speech.list(others) });
  }
  if (!turned) note?.remove();
}

/**
 * An example's "Source" button opens and closes the Source panel under its figure. The panel is a <details>, so it
 * opens on its own summary without JavaScript; with it, the button in the controls takes the summary's place.
 */
function connectSourcePanel(button: HTMLButtonElement | undefined): void {
  const panelId = button?.getAttribute("aria-controls");
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!button || !(panel instanceof HTMLDetailsElement)) return;
  const summary = panel.querySelector<HTMLElement>(":scope > summary");
  if (summary) summary.hidden = true;
  const sync = () => button.setAttribute("aria-expanded", String(panel.open));
  button.addEventListener("click", () => {
    panel.open = !panel.open;
    sync();
  });
  panel.addEventListener("toggle", sync);
  sync();
}
