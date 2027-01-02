import type { ResolvedPlan } from "@plandl/core";
import { renderSvg } from "@plandl/svg";
import { buildScene, seasonAt, sunlitGround, sunPatches, WalkWorld } from "@plandl/3d";
import type { Scene3D, Style, SunlitGround, SunPatch, Weather } from "@plandl/3d";
import type { ModelView, PaperLayout, PlanViewer3D, Turn, ViewOptions } from "@plandl/3d/viewer";
import { connectTransitionButtons, connectStyleButtons, showTransitions, showStyle } from "./controls.js";
import type { PlanControls } from "./controls.js";
import { onStyleChange, stylePreference } from "./style-preference.js";
import { transitionPreference, onTransitionChange, reducedMotion } from "./transition-preference.js";
import { connectCompass } from "./compass-pull.js";
import { COMPASS, HIDE_ICON, MINUS_ICON, PLUS_ICON, SHOW_ICON } from "./icons.js";
import { afterPaint, Busy } from "./busy.js";
import { barLayout, sunOnOneLine, wordRoom } from "./bar-layout.js";
import type { BarLayout, WordRoom } from "./bar-layout.js";
import { menuItem, menuSection, placeMenu } from "./menu.js";
import { english } from "./speech.js";
import type { Speech, WordId } from "./speech.js";
import { sunName, sunTitle } from "./sun-name.js";
import { createSunPanel } from "./sun-panel.js";
import type { SunPlaces } from "./sun-panel.js";
import { FullscreenToggle } from "./fullscreen.js";
import { storeyChoices, storeyIndex } from "./storey-picker.js";
import { groundIndex, onlyHouse, walkHouses, walkStoreys } from "./walk-choices.js";
import { connectWalkPress } from "./walk-press.js";
import type { WalkPress, WalkSpot } from "./walk-press.js";
import { ThreeError, threeFailure } from "./three-failure.js";
import { connectPanZoom, ZOOM_STEP } from "./pan-zoom.js";
import type { PanZoom } from "./pan-zoom.js";
import { nearestPanel, sheetFrame, sheetToPlan } from "./drawing-point.js";
import type { PlanPoint, SheetFrame } from "./drawing-point.js";
import { lightLand, moveSunlight } from "./drawing-sun.js";
import { paperCopy, paperLayout, sheetsOf } from "./paper.js";
import { turnDrawing } from "./turn-drawing.js";
import type { DrawnPlan } from "./turn-drawing.js";
import type { Look, SunView } from "./view-state.js";

// The plan on its stage, and the views of it, shared by the plan viewers and the playground: one bar of controls
// (controls-template.ts) for the drawing and the model, in the page and in full screen.
// The four views are one switch. 2D is the drawing. 3D swaps it for a three.js model one can orbit, pan and zoom, seen
// from straight above with every roof and ceiling off, where it opens; Outside looks at it from the front left, above,
// with them on; pressing the view one is in puts its camera back. Walk puts the reader inside at eye height, with the
// roofs on (PlanViewer3D). In 3D and Outside it walks in at once, on the storey shown. In 2D it first arms walking in
// (walk-press.ts): the next press on a floor puts a person there, a drag turns them, and letting go turns 3D on and flies
// down to their eyes, in the house pressed on a site. Esc, or Walk again, stops walking, back to the view before.
// A drag on the drawing moves it otherwise, and it zooms as pan-zoom.ts says. − + and Fit stand bottom left on the plan,
// for a mouse, in 2D, 3D and Outside; on a touch screen two fingers zoom, only Fit shows, once there is something to fit,
// and More has − and + (style/controls.css).
// Storey opens a menu: the storeys to show in 2D and 3D, the model cut away above the one chosen (on a site, above a level
// of all its houses), and while walking the houses and storeys to go to, and the ground outside the way in. A hidden
// select keeps the choice of storey for the hosts. Outside shows the whole house: choosing a storey there goes to 3D.
// Full screen (fullscreen.ts) is the page's viewer enlarged: the whole stage, with the bar along the foot of the screen,
// or at the right on a phone held sideways (bar-layout.ts), in the same order; on a touch screen a button in the corner
// puts it all away (showBare). The Sun strip opens between the plan and
// the bar there, and under the bar in the page, so that the bar never moves. Leaving puts the controls back.
// "Sun", or "Sun & weather" over a styled model, opens the strip: in 2D the sunlit floor is drawn over the plan, in 3D the sun lights the model and casts its
// shadows, and a compass stands bottom right, over the drawing or the model, whose camera it turns with. Pulling an arrow
// out of it sets north (compass-pull.ts). The drawing itself never turns.
// The day, the time and the weather the reader chose there light the model with the strip shut too.
// Style, in More, applies to every 3D view on the site and is remembered (style-preference.ts); it is greyed in 2D, where it
// means nothing, as Units are in 3D. So is Transitions (transition-preference.ts), which applies in both.
// Going from the drawing to 3D or Outside, the model stands up out of the drawing, and lies down into it on the way
// back (paper.ts, PlanViewer3D.assemble); from a walk the camera rises to over the drawing. Rotate and Mirror turn what is
// shown. A press on the plan or on a control ends the movement at once, where it was going, and does what it does. With
// Transitions off, or reduced motion asked for, nothing moves: each view is there at once.
// three.js is not in this bundle: the 3D view (@plandl/3d/viewer) is loaded the first time a reader turns 3D on, from
// where setThreeSource says (mountViewer's `three`), by default plandl-3d.js at the data-plandl-3d attribute of the
// script tag that loaded this bundle.

/** How long the walking hint shows before it fades, seconds, and how long the fade takes, ms (style/controls.css). */
const HINT_SECONDS = 5;
const HINT_FADE_MS = 600;

/** A hint, by its words for a mouse and for a finger. */
interface Hint {
  mouse: WordId;
  touch: WordId;
}

/** How to move while walking, and with a fireplace to light. */
const WALKING_HINT: Hint = { mouse: "walkingMouse", touch: "walkingTouch" };
const WALKING_FIRE_HINT: Hint = { mouse: "walkingFireMouse", touch: "walkingFireTouch" };

/** What the 3D view needs from @plandl/3d/viewer: the module itself, or plandl-3d.js's global PlanDL3D. */
export type Viewer3DModule = { PlanViewer3D: new (...args: ConstructorParameters<typeof PlanViewer3D>) => PlanViewer3D };
/** Where the 3D view comes from: a function that loads it (an import()), or the address of plandl-3d.js. */
export type ThreeSource = string | (() => Promise<Viewer3DModule>);

const scriptUrl = (document.currentScript ?? document.querySelector("script[data-plandl-3d]"))?.getAttribute("data-plandl-3d") ?? undefined;
let source: ThreeSource | undefined;
let loading: Promise<Viewer3DModule> | undefined;

/**
 * Sets where the 3D view comes from, for every viewer on the page, until it has loaded. Without it: the global
 * PlanDL3D, if a page has loaded plandl-3d.js already, else the address in the data-plandl-3d attribute of the script
 * tag that loaded this bundle (or of any script tag, if the page runs it later).
 */
export function setThreeSource(three: ThreeSource): void {
  source = three;
}

function globalModule(): Viewer3DModule | undefined {
  return (window as unknown as { PlanDL3D?: Viewer3DModule }).PlanDL3D;
}

function load3d(): Promise<Viewer3DModule> {
  const loaded = globalModule();
  if (loaded) return Promise.resolve(loaded);
  if (typeof source === "function") {
    const load = source;
    loading ??= load().catch((error: unknown) => {
      loading = undefined;
      throw error instanceof Error ? error : new ThreeError();
    });
    return loading;
  }
  const bundleUrl = source ?? scriptUrl;
  loading ??= new Promise<Viewer3DModule>((resolve, reject) => {
    if (!bundleUrl) {
      reject(new ThreeError("threeMissing"));
      return;
    }
    const script = document.createElement("script");
    script.src = bundleUrl;
    script.async = true;
    script.onload = () => {
      const module = globalModule();
      if (module) resolve(module);
      else {
        loading = undefined;
        reject(new ThreeError("threeEmpty"));
      }
    };
    script.onerror = () => {
      loading = undefined;
      reject(new ThreeError());
    };
    document.head.append(script);
  });
  return loading;
}

/** The stage's part of a figure's view (view-state.ts). */
export interface StageView {
  mode: "2d" | "3d";
  /** In 3D: from the top or from outside, which decides the roofs; while walking, the one Esc goes back to. */
  look?: Look;
  sun?: SunView;
  /** In 3D. */
  style?: Style;
  weather?: Weather;
  model?: ModelView;
}

export interface StageParts {
  /** The element whose content is the drawing: it gets a box for the SVG and one for the 3D view. */
  canvas: HTMLElement;
  /** The controls under the plan (controls.ts). */
  controls: PlanControls;
  /** Draws the plan again (the host calls drawing and show from there). */
  redraw: () => void;
  /** Names the plan, so that its north is remembered (sun-panel.ts); without one, north is not remembered. */
  planKey?: string;
  /** Whether the bar offers full screen; true unless false (a frame that refuses it). */
  fullscreen?: boolean;
  /** The style the model shows until the reader chooses one; DEFAULT_STYLE unless given. */
  style?: Style;
  /** What the viewer speaks; English unless given. When it changes, relabel(). */
  speech?: Speech;
  /** The places the Sun strip lists, and the first of them; the built-in cities unless given (cities.ts). */
  places?: SunPlaces;
}

/** The drawing over the model's box while one becomes the other. */
interface Paper {
  element: HTMLDivElement;
  layout: PaperLayout;
}

/** The widest the Storey button's name gets on one line, px; a longer one is cut. */
const STOREY_ROOM = 150;

export class PlanStage {
  /** The SVG goes here. */
  readonly drawing: HTMLDivElement;
  private readonly box: HTMLDivElement;
  private readonly status: HTMLParagraphElement;
  /** What stands over the drawing or the model: the hint, the zoom buttons and the compass. */
  private readonly hint: HTMLParagraphElement;
  private readonly speech: Speech;
  /** The hint shown, to say it again in another language. */
  private hinted?: Hint;
  /** Why the model cannot be shown, if it cannot. */
  private failure?: unknown;
  /** What the bar's words take over the English ones, measured once for a language. */
  private room?: WordRoom;
  /** Says what is being done while the page stands still for it. */
  private readonly busy = new Busy();
  /** Who waits for a picture of the model, and of what (picture). */
  private awaited: { ready: () => boolean; seen: () => void }[] = [];
  private disposed = false;
  private readonly zoomGroup: HTMLDivElement;
  private readonly fitButton: HTMLButtonElement;
  private readonly compass: HTMLDivElement;
  private readonly needle: SVGGElement;
  private readonly toggle: FullscreenToggle;
  /** Puts everything over and beside the plan away in full screen, and brings it back (showBare). */
  private readonly bareButton: HTMLButtonElement;
  private bare = false;
  /** Where the controls stand under the plan while full screen has them (placeControls). */
  private home?: Comment;
  /** How tall the plan stood on the page when full screen began: the model takes that height after it (modelHeight). */
  private pageHeight = 0;
  private barLayout: BarLayout = "line";
  private pen: CanvasRenderingContext2D | null | undefined;
  private readonly press: WalkPress;
  private readonly zoom: PanZoom;
  /** The drawing's viewBox when last shown: a new one (Rotate, a storey) fits it again. */
  private sheet = "";
  private hintTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly panel: ReturnType<typeof createSunPanel>;
  private redrawing = 0;
  private mode: "2d" | "3d" = "2d";
  /** How the model is seen from outside it: from the top (3D) or Outside; while walking, the one Esc goes back to. */
  private look: Look = "top";
  /** A look to put the camera in once the model is shown. */
  private pendingLook?: Look;
  /** Whether the pending look, Outside chosen by the reader, sets the camera spinning round the house once there. */
  private pendingSpin = false;
  /** While this stage stops walking itself, flying back to its look: the viewer's onWalkChange has nothing to add. */
  private leaving = false;
  /** The reader's Transitions switch. */
  private transitions = transitionPreference();
  /** While a link's view is applied: its camera stands, even after walking. */
  private applying = false;
  /** The house and storey walked into last; the house is undefined outside a site or after a link put the walker in. */
  private walkHouse?: string;
  private walkStorey = 0;
  /** Where the walker was when the Storey button last said so. */
  private walkerAt = "";
  private sun = false;
  private viewer?: PlanViewer3D;
  private plan?: ResolvedPlan;
  private storey?: number;
  private shownPlan?: ResolvedPlan;
  /** The plan's model and what can be stood on in it, built once for both the drawing's presses and the 3D view. */
  private built?: { plan: ResolvedPlan; scene: Scene3D; world?: WalkWorld };
  /** The frames of drawings without their grid drawn (drawing-point.ts), found by drawing them again with it. */
  private readonly frames = new WeakMap<SVGSVGElement, SheetFrame | undefined>();
  /** Where to walk in once the model is shown: a press on the drawing, or Walk pressed while the model still loads. */
  private pendingWalk?: WalkSpot;
  private pendingStart = false;
  private loadingModel = false;
  /** Settled once the 3D view has the style it starts in. */
  private dressed?: Promise<void>;
  /** The style a view or a link asked for, until the reader chooses one. */
  private askedStyle?: Style;
  /** The drawing the model is to stand up out of, once it is there. */
  private paper?: Paper;
  /** While the model lies down into the drawing: 2D is the view chosen already. */
  private landing = false;
  /** The weather last shown. */
  private weather: Weather = "clear";
  /** The movement between the drawing and the model, or of a turn, under way. */
  private moving?: Promise<void>;
  /** The label style whose sheet a drawing has, for drawing its sunlit floors again (sunOnDrawing). */
  private readonly sheetLabels = new WeakMap<SVGSVGElement, "dimensions" | "numbers">();
  /** Resolves walkIn's promise once show3d has begun the pending walk (or could not). */
  private walkBegun?: () => void;

  constructor(private readonly parts: StageParts) {
    const { controls, canvas } = parts;
    this.speech = parts.speech ?? english;
    this.drawing = document.createElement("div");
    this.drawing.className = "plandl-drawing";
    this.box = document.createElement("div");
    this.box.className = "plandl-3d";
    this.box.hidden = true;
    this.status = document.createElement("p");
    this.status.className = "plandl-3d-status";
    this.box.append(this.status);

    const over = document.createElement("div");
    over.className = "plandl-over";
    this.hint = document.createElement("p");
    this.hint.className = "plandl-hint";
    this.hint.setAttribute("role", "status");
    this.hint.hidden = true;
    this.zoomGroup = document.createElement("div");
    this.zoomGroup.className = "plandl-segmented plandl-zoom";
    this.zoomGroup.setAttribute("role", "group");
    this.zoomGroup.innerHTML = `<button type="button" data-zoom="out">${MINUS_ICON}</button><button type="button" data-zoom="in">${PLUS_ICON}</button><button type="button" class="plandl-fit"></button>`;
    this.fitButton = this.zoomGroup.querySelector<HTMLButtonElement>(".plandl-fit")!;
    this.compass = document.createElement("div");
    this.compass.className = "plandl-north";
    this.compass.tabIndex = 0;
    this.compass.hidden = true;
    for (const [name, value] of [["role", "slider"], ["aria-valuemin", "0"], ["aria-valuemax", "359"]]) this.compass.setAttribute(name!, value!);
    this.compass.innerHTML = COMPASS;
    this.needle = this.compass.querySelector<SVGGElement>(".plandl-north-needle")!;
    this.bareButton = document.createElement("button");
    this.bareButton.type = "button";
    this.bareButton.className = "plandl-bare-toggle";
    this.bareButton.addEventListener("click", () => this.showBare(!this.bare));
    over.append(this.hint, this.zoomGroup, this.compass, this.bareButton, this.busy.element);
    this.labelOver();
    canvas.classList.add("plandl-stage");
    canvas.replaceChildren(this.drawing, this.box, over);

    // The person a press puts down is drawn over the SVG, in its box (walk-press.ts).
    this.drawing.style.position = "relative";
    this.press = connectWalkPress(this.drawing, {
      plan: () => this.plan,
      world: () => this.walkWorld(),
      frame: (svg) => this.frameOf(svg),
      enabled: () => this.mode === "2d" && !this.drawing.hidden,
      walk: (spot) => void this.walkIn(spot),
      armed: () => this.showArmed()
    });
    // After the walk press, which takes its own presses first.
    this.zoom = connectPanZoom(this.drawing, {
      enabled: () => this.mode === "2d" && !this.drawing.hidden,
      full: () => this.toggle.active,
      armed: () => this.press.armed,
      walking: () => this.press.pressing,
      moved: () => this.showZoom()
    });

    // The Sun strip stands beside the bar that holds its button.
    this.panel = createSunPanel(() => this.sunChanged(), parts.planKey, this.speech, parts.places);
    controls.viewBar.after(this.panel.element);
    controls.sun.setAttribute("aria-controls", this.panel.element.id = `plandl-sun-${Math.random().toString(36).slice(2, 10)}`);
    connectCompass(this.compass, {
      north: () => this.panel.state().north,
      northAt: (bearing) => this.northAt(bearing),
      setNorth: (north) => this.panel.setNorth(north),
      label: (north) => this.speech.t("northAt", { n: north }),
      layer: () => (this.toggle.active ? canvas : document.body)
    });

    controls.mode2d.addEventListener("click", () => this.setMode("2d", undefined, true));
    controls.mode3d.addEventListener("click", () => this.chooseLook("top"));
    controls.outside.addEventListener("click", () => this.chooseLook("outside"));
    controls.walk.addEventListener("click", () => this.pressWalk());
    controls.sun.addEventListener("click", () => this.showSun(!this.sun));
    this.connectStoreyMenu();
    for (const button of this.zoomGroup.querySelectorAll<HTMLButtonElement>("[data-zoom]")) {
      button.addEventListener("click", () => this.zoomBy(button.dataset.zoom === "in" ? ZOOM_STEP : 1 / ZOOM_STEP));
    }
    this.fitButton.addEventListener("click", () => this.fit());
    // In full screen + and − zoom about the middle and 0 fits, unless a field or a menu has the keys.
    document.addEventListener("keydown", (event) => {
      if (!this.toggle.active || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, select, textarea, [role='menu'], details[open]"))) return;
      if (event.key === "+" || event.key === "=") this.zoomBy(ZOOM_STEP);
      else if (event.key === "-" || event.key === "_") this.zoomBy(1 / ZOOM_STEP);
      else if (event.key === "0") this.fit();
      else return;
      event.preventDefault();
    });

    // Full screen, after the walk press, whose Esc goes first. Entering it notes how tall the plan stands on the page,
    // for the model to take that height again there after switching in full screen (modelHeight).
    this.toggle = new FullscreenToggle(canvas, this.speech, (full) => this.fullscreenChanged(full), () => {
      const shown = this.mode === "3d" ? this.box : this.drawing;
      if (shown.offsetHeight > 0) this.pageHeight = shown.offsetHeight;
    });
    if (parts.fullscreen !== false) controls.tools.append(this.toggle.button());
    new ResizeObserver(() => {
      this.arrange();
      if (this.mode === "2d") this.zoom.apply();
    }).observe(canvas);

    // A press on the plan or on a control, or a key there, ends a movement under way before it is acted on.
    for (const element of [canvas, controls.root]) {
      for (const type of ["pointerdown", "keydown"]) element.addEventListener(type, () => this.settle(), { capture: true });
    }

    connectStyleButtons(controls.style);
    onStyleChange(() => {
      delete this.askedStyle;
      void this.dress();
    });
    connectTransitionButtons(controls.transitions);
    onTransitionChange((on) => {
      this.transitions = on;
      showTransitions(controls.transitions, on);
      this.viewer?.setTransitions(on);
    });
    this.arrange();
    this.layout();
  }

  /** Whether one view moves into the next: unless the reader turned that off, or their system asks for reduced motion. */
  private get moves(): boolean {
    return this.transitions && !reducedMotion();
  }

  /** The style the model is shown in: a link's, else the reader's or the page's. Where the page hides Style, the page's. */
  private get style(): Style {
    if (this.askedStyle) return this.askedStyle;
    const { controls, style } = this.parts;
    return style && controls.style[0]?.closest("[hidden]") ? style : stylePreference(style);
  }

  /** Shows the model in the style chosen, and what goes with it in the controls. */
  private async dress(): Promise<void> {
    this.showWeather();
    const { style, viewer } = this;
    if (!viewer) return;
    if (this.mode !== "3d" || !this.shownPlan || viewer.style === style) return this.putOn(viewer);
    await this.busy.run("style", `style ${style}`, this.speech.t(style === "off" ? "stylePlain" : "styleApplying", { style: this.speech.model.style(style) }), () => this.putOn(viewer), () => this.picture(() => viewer.style === style));
  }

  /** Puts the style chosen on the model. */
  private async putOn(viewer: PlanViewer3D): Promise<void> {
    try {
      await viewer.setStyle(this.style);
    } catch (error) {
      // Its code did not load: the model stays as it is, and choosing a style again tries again.
      console.warn("The 3D view's style could not be loaded.", error);
    }
  }

  /** The weather is outside a styled model only: the Sun strip offers it there, and its button says so. */
  private showWeather(): void {
    const { controls } = this.parts;
    const styled = this.mode === "3d" && this.style !== "off";
    showStyle(controls.style, this.style);
    this.panel.offerWeather(styled);
    const name = sunName(styled, this.speech);
    controls.sun.querySelector(".plandl-sun-name")!.textContent = name;
    controls.sun.setAttribute("aria-label", name);
    controls.sun.toggleAttribute("data-weather", styled);
    controls.sun.title = sunTitle(this.mode, styled, this.speech);
  }

  /** Resolves once the model has been drawn, and is `ready`; at once where there is none. */
  private picture(ready: () => boolean = () => true): Promise<void> {
    const { viewer } = this;
    if (!viewer) return Promise.resolve();
    return new Promise((seen) => {
      this.awaited.push({ ready, seen });
      viewer.render();
    });
  }

  /** The model is no longer shown: what was being done for it is no longer said, or waited for. */
  private stopWaiting(): void {
    this.busy.clear();
    for (const { seen } of this.awaited.splice(0)) seen();
  }

  /** Ends a movement under way, with everything where it was going, and begins what waited for a frame. */
  private settle(): void {
    this.busy.flush();
    if (this.moving) this.viewer?.endTransition();
  }

  /** Runs a movement, during which another does not begin. */
  private async move(run: () => Promise<void>): Promise<void> {
    const moving = run().catch((error: unknown) => console.warn("The view could not be moved.", error)).finally(() => {
      if (this.moving === moving) delete this.moving;
    });
    this.moving = moving;
    await moving;
  }

  /**
   * Shows the model from outside it: 3D, straight down with the roofs off, or Outside, from the front left with them on.
   * Choosing it again puts its camera back; while walking it stops, flying out to it.
   */
  private chooseLook(wanted: Look): void {
    const look = this.lookFor(wanted);
    if (this.landing) return this.afterLanding(() => this.chooseLook(look));
    this.closeStoreyMenu();
    // Outside, chosen, goes slowly round the house until the reader takes hold of the model.
    this.pendingSpin = look === "outside";
    if (this.mode === "2d") {
      this.setMode("3d", look, true);
      return;
    }
    this.look = look;
    this.pendingStart = false;
    this.settle();
    // While it is still loading, or about to rise from the drawing, it opens in the view asked for last.
    if (!this.viewer || this.pendingLook) this.pendingLook = look;
    this.showModes();
    const show = (): void => {
      this.viewer?.set(this.viewOptions(), true);
      this.leaving = true;
      try {
        if (look === "top") this.viewer?.topView();
        else this.viewer?.resetView(this.pendingSpin);
        this.pendingSpin = false;
      } finally {
        this.leaving = false;
      }
      this.showModes();
    };
    if (!this.viewer || this.pendingLook) show();
    else void this.busy.run("look", this.lookShown(), this.speech.t("updating"), show, () => this.picture());
  }

  /** How a plan can be seen: an apartment, which has no roof and nothing round it, from the top whatever was asked for. */
  private lookFor(look: Look): Look {
    return this.plan?.apartment ? "top" : look;
  }

  /** What is drawn for the first time with a look: the rooms from the top, the roofs from outside, and the weather. */
  private lookShown(): string {
    return `look ${this.look} ${this.style} ${this.panel.state().weather}`;
  }

  /** Does something asked for on the way down to the drawing, which is there at once. */
  private afterLanding(run: () => void): void {
    this.settle();
    void this.moving?.then(run);
  }

  /** Walk pressed: from the drawing it arms walking in, from the model it walks in, and while walking it stops. */
  private pressWalk(): void {
    if (!this.plan) return;
    if (this.landing) return this.afterLanding(() => this.pressWalk());
    if (this.mode === "2d") this.press.arm(!this.press.armed);
    else if (this.pendingStart) {
      this.pendingStart = false;
      this.showModes();
    } else if (this.viewer?.isWalking) this.chooseLook(this.look);
    else this.startWalking();
  }

  /** Walks in on the storey shown, in a site's only house or the one with the biggest room, once the model is there. */
  private startWalking(): void {
    if (!this.plan) return;
    if (!this.viewer || this.pendingLook) {
      this.pendingStart = true;
      this.showModes();
      // A previous load may have failed. A new Walk press must be able to retry it.
      if (!this.viewer && !this.loadingModel) void this.show3d();
      return;
    }
    this.walkInto(onlyHouse(this.plan), this.look === "top" ? this.storey ?? groundIndex(this.plan) : groundIndex(this.plan));
  }

  /**
   * Walks into a house (on a site; undefined elsewhere) on a storey, or on its ground floor when it is not that high, as
   * PlanViewer3D.startWalk does; while walking, the camera flies there.
   */
  private walkInto(house: string | undefined, storey: number): void {
    if (!this.viewer || !this.plan) return;
    const storeys = walkStoreys(this.plan, house);
    const level = storeys.length > 0 ? (storeys.some((choice) => choice.index === storey) ? storey : groundIndex(this.plan)) : storey;
    if (!this.viewer.startWalk(level, house)) {
      this.showHint({ mouse: "noFloor", touch: "noFloor" }, true);
      this.showModes();
      return;
    }
    this.walkHouse = house ?? this.viewer.walkingHouse;
    this.walkStorey = level;
    this.showModes();
  }

  /**
   * Walks in at `spot` as a press on the drawing does: from the drawing, 3D from the top and down into the walk, facing
   * the way the person on the drawing faced; already walking, the camera flies over (PlanViewer3D.startWalk). Resolves
   * once the walk has begun.
   */
  async walkIn(spot: WalkSpot): Promise<void> {
    if (!this.plan) return;
    this.busy.flush();
    this.walkHouse = spot.house;
    this.walkStorey = spot.storey;
    if (this.mode === "3d" && this.viewer?.isWalking) {
      this.viewer.startWalk(spot.storey, spot.house, spot);
      return;
    }
    // A walk asked for before resolves too: this one takes its place.
    this.walkBegun?.();
    this.pendingWalk = spot;
    const begun = new Promise<void>((resolve) => (this.walkBegun = resolve));
    // 3D shows itself once the drawing is drawn again (setMode); show3d takes the spot and begins the walk.
    if (this.mode === "3d") void this.show3d();
    else this.setMode("3d");
    this.bringIn();
    await begun;
  }

  /** Brings the model's box into the window, which a press low on a tall drawing could leave it out of. */
  private bringIn(): void {
    // The model's box is no taller than most of the window, so a press low on a tall drawing could leave it above the
    // view: bring it in. In full screen it fills the screen already.
    if (this.toggle.active) return;
    const box = this.box.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) {
      const smooth = this.moves;
      this.box.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" });
    }
  }

  /** The model of the plan shown, built once for it. */
  private sceneOf(plan: ResolvedPlan): Scene3D {
    if (this.built?.plan !== plan) this.built = { plan, scene: buildScene(plan) };
    return this.built.scene;
  }

  /** What can be stood on in the plan shown, with every door open, as walking has them. */
  private walkWorld(): WalkWorld | undefined {
    const plan = this.plan;
    if (!plan) return undefined;
    const scene = this.sceneOf(plan);
    this.built!.world ??= new WalkWorld(scene);
    return this.built!.world;
  }

  /**
   * The plan point drawn under a point on the screen (CSS px, as a pointer event gives it), and the storey it is drawn
   * on (undefined: a plan without storeys): undefined off the 2D drawing, or while Walk is armed, whose press it is.
   */
  pointAt(clientX: number, clientY: number): { point: PlanPoint; storey?: string } | undefined {
    const plan = this.plan;
    const svg = this.drawing.querySelector<SVGSVGElement>(":scope > svg");
    if (this.mode !== "2d" || this.drawing.hidden || this.press.armed || !plan?.grid || !svg) return undefined;
    const frame = this.frameOf(svg);
    if (!frame) return undefined;
    const groups: SVGGraphicsElement[] = [...svg.querySelectorAll<SVGGElement>("g.plandl-storey")];
    if (groups.length === 0) groups.push(svg);
    const points = groups.map((group) => {
      const matrix = group.getScreenCTM();
      return matrix ? sheetToPlan(new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse()), frame) : { x: NaN, y: NaN };
    });
    const index = nearestPanel(points, plan.grid);
    const point = points[index];
    if (!point || !Number.isFinite(point.x)) return undefined;
    const storey = groups[index]!.getAttribute("data-storey") ?? (plan.storeys && plan.storeys.length > 0 ? this.parts.controls.storeySelect?.value || undefined : undefined);
    return storey ? { point, storey } : { point };
  }

  /**
   * Where plan (0, 0) is on a drawing: from its grid, or with the grid off, from the same drawing with it on. The
   * renderer keeps the grid's band either way (keepGridSpace), so the frame is the same; the label style that gives
   * the drawing's own viewBox is the one drawn.
   */
  private frameOf(svg: SVGSVGElement): SheetFrame | undefined {
    const plan = this.plan;
    if (!plan?.grid) return undefined;
    const grid = svg.querySelector("g.plandl-grid");
    if (grid) return sheetFrame(grid.outerHTML, plan.grid);
    if (this.frames.has(svg)) return this.frames.get(svg);
    const groups = svg.querySelectorAll("g.plandl-storey");
    const storey = groups.length === 1 && (plan.storeys?.length ?? 0) > 1 ? groups[0]!.getAttribute("data-storey") ?? undefined : undefined;
    const viewBox = svg.getAttribute("viewBox");
    let frame: SheetFrame | undefined;
    for (const gridLabels of ["dimensions", "numbers"] as const) {
      const markup = renderSvg(plan, { grid: true, keepGridSpace: true, gridLabels, labels: false, ...(storey !== undefined ? { storey } : {}) });
      frame ??= sheetFrame(markup, plan.grid);
      if (viewBox && markup.includes(`viewBox="${viewBox}"`)) {
        this.sheetLabels.set(svg, gridLabels);
        frame = sheetFrame(markup, plan.grid);
        break;
      }
    }
    this.frames.set(svg, frame);
    return frame;
  }

  /** The storey the walker stands on now, lowest first, as they may have climbed the stairs; else the one walked onto. */
  private currentStorey(): number {
    return this.viewer?.modelView.walk?.storey ?? this.walkStorey;
  }

  /** The house the walker is in, on a site: by where they stand, or outdoors the one they walked into last. */
  private currentHouse(plan: ResolvedPlan): string | undefined {
    const walk = (plan.plans?.length ?? 0) > 0 ? this.viewer?.modelView.walk : undefined;
    return (walk && this.walkWorld()?.planAt(walk.x, walk.y)) ?? this.walkHouse ?? onlyHouse(plan);
  }

  /** Walks in from outside, at the way in of a house (on a site) or of the plan (PlanViewer3D.walkOutside). */
  private walkOutside(house: string | undefined): void {
    if (!this.viewer || !this.plan) return;
    if (!this.viewer.walkOutside(house)) return;
    this.walkHouse = house ?? this.viewer.walkingHouse;
    this.walkStorey = 0;
    this.showModes();
  }

  /** Connects the Storey button and its menu: the arrow keys, Home and End go through it, and Escape closes it. */
  private connectStoreyMenu(): void {
    const { storey, storeyMenu } = this.parts.controls;
    storeyMenu.id = `plandl-storeys-${Math.random().toString(36).slice(2, 10)}`;
    storey.setAttribute("aria-controls", storeyMenu.id);
    storey.addEventListener("click", () => {
      if (storeyMenu.hidden) this.openStoreyMenu();
      else this.closeStoreyMenu();
    });
    document.addEventListener("pointerdown", (event) => {
      if (event.target instanceof Node && !storeyMenu.contains(event.target) && !storey.contains(event.target)) this.closeStoreyMenu();
    });
    storeyMenu.addEventListener("keydown", (event) => {
      const items = [...storeyMenu.querySelectorAll<HTMLButtonElement>("button")];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      const go = (index: number): void => items[(index + items.length) % items.length]?.focus({ preventScroll: true });
      if (event.key === "Escape") {
        this.closeStoreyMenu();
        event.stopPropagation();
        storey.focus({ preventScroll: true });
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") go(at + (event.key === "ArrowDown" ? 1 : -1));
      else if (event.key === "Home" || event.key === "End") go(event.key === "Home" ? 0 : -1);
      else {
        if (event.key === "Tab") this.closeStoreyMenu();
        return;
      }
      event.preventDefault();
    });
  }

  private openStoreyMenu(): void {
    const { storey, storeyMenu, viewBar } = this.parts.controls;
    if (!this.fillStoreyMenu()) return;
    storeyMenu.hidden = false;
    storey.setAttribute("aria-expanded", "true");
    placeMenu(storeyMenu, storey, viewBar);
    const items = [...storeyMenu.querySelectorAll<HTMLButtonElement>("button")];
    (items.find((item) => item.getAttribute("aria-checked") === "true") ?? items[0])?.focus({ preventScroll: true });
  }

  private closeStoreyMenu(): void {
    const { storey, storeyMenu } = this.parts.controls;
    if (storeyMenu.hidden) return;
    storeyMenu.hidden = true;
    storey.setAttribute("aria-expanded", "false");
  }

  /**
   * Fills the menu: the storeys to show, or a site's levels (storey-picker.ts), as the hidden select lists them; while
   * walking, where to walk. False with nothing to choose.
   */
  private fillStoreyMenu(): boolean {
    const { storeyMenu, storeySelect, storeyLabel } = this.parts.controls;
    const plan = this.plan;
    if (!plan) return false;
    if (this.viewer?.isWalking) {
      storeyMenu.replaceChildren(...this.walkItems(plan));
      return true;
    }
    if (!storeySelect || storeyLabel?.hidden) return false;
    const shown = this.shownStorey();
    const items = [{ value: "", label: this.speech.t("allStoreys") }, ...storeyChoices(plan, this.speech)].map(({ value, label }) => menuItem(label, shown === value, () => this.chooseStorey(value)));
    storeyMenu.replaceChildren(...menuSection(storeyMenu, undefined, items));
    return true;
  }

  /**
   * Where to walk: the houses of a site with two or more, the storeys of the house one is in (or of the plan) where there
   * are two or more, and the ground outside the way in. Where one is, is checked.
   */
  private walkItems(plan: ResolvedPlan): HTMLElement[] {
    const { storeyMenu } = this.parts.controls;
    const go = (walk: () => void) => (): void => {
      this.closeStoreyMenu();
      walk();
      // Into the model, so that keys walk.
      this.focusModel();
    };
    const house = this.currentHouse(plan);
    const { apartment } = plan;
    // A balcony is part of its apartment's storey.
    const outdoors = (apartment ? this.viewer?.isInCorridor : this.viewer?.isOutdoors) === true;
    const storey = outdoors ? undefined : this.currentStorey();
    const houses = walkHouses(plan).map(({ name, label }) => menuItem(label, name === house, go(() => this.walkInto(name, this.currentStorey()))));
    const storeys = walkStoreys(plan, house).map(({ index, label }) => menuItem(label, storey === index, go(() => this.walkInto(house, index))));
    if (storeys.length === 0) storeys.push(menuItem(this.speech.t("indoors"), !outdoors, go(() => this.walkInto(house, 0))));
    // At the way in of the house one is in, or with none on a site at its gate or any house's door.
    const gate = house === undefined && this.sceneOf(plan).entrances.some((entrance) => entrance.id.startsWith("gate@"));
    const outside = [menuItem(this.speech.t(apartment ? "corridorDoor" : gate ? "outsideGate" : "outsideDoor"), outdoors, go(() => this.walkOutside(house)))];
    return [...menuSection(storeyMenu, this.speech.t("house"), houses), ...menuSection(storeyMenu, houses.length > 0 ? this.speech.t("storey") : undefined, storeys), ...menuSection(storeyMenu, undefined, outside)];
  }

  /** The value of the storey shown: the select's choice, but Outside shows them all. */
  private shownStorey(): string {
    return this.mode === "3d" && this.look === "outside" ? "" : this.parts.controls.storeySelect?.value ?? "";
  }

  /**
   * Shows a storey: the select takes it, as if the reader had chosen it there, so the host draws the plan again and 2D and
   * 3D show the same storey. From Outside, which shows the whole house, a storey goes to 3D.
   */
  private chooseStorey(value: string): void {
    const { storeySelect: select, storey } = this.parts.controls;
    this.closeStoreyMenu();
    storey.focus({ preventScroll: true });
    if (!select || this.shownStorey() === value) return;
    if (select.value !== value) {
      select.value = value;
      select.dispatchEvent(new Event("change"));
    }
    if (this.mode === "3d" && this.look !== "top") this.chooseLook("top");
    this.showStorey();
  }

  /** The width of the longest name the Storey button can have for a plan, px, up to STOREY_ROOM. */
  private storeyRoom(text: HTMLElement, plan: ResolvedPlan | undefined, choices: ReturnType<typeof storeyChoices>): number {
    const { speech } = this;
    const houses = plan ? walkHouses(plan) : [];
    const walked = plan ? [undefined, ...houses.map((house) => house.name)].flatMap((house) => walkStoreys(plan, house)) : [];
    const names = [speech.t(choices.length > 1 ? "allStoreys" : "oneStorey"), speech.t("indoors"), speech.t("outdoors"), ...(plan?.apartment ? [speech.t("inCorridor")] : []), ...[...choices, ...houses, ...walked].map(({ label }) => label)];
    const pen = (this.pen ??= document.createElement("canvas").getContext("2d"));
    if (!pen) return 0;
    const { fontFamily, fontSize, fontWeight } = getComputedStyle(text);
    pen.font = `${fontWeight} ${fontSize} ${fontFamily}`;
    return Math.min(STOREY_ROOM, Math.ceil(Math.max(...names.map((name) => pen.measureText(name).width))) + 1);
  }

  /** What the Storey button says: the storey shown or walked on; greyed, "One storey", where there is none to choose. */
  private showStorey(): void {
    const { speech } = this;
    const { storey, storeyLabel } = this.parts.controls;
    const plan = this.plan;
    const walking = this.viewer?.isWalking === true;
    const choices = plan ? storeyChoices(plan, speech) : [];
    const choosable = plan !== undefined && (walking || storeyLabel?.hidden === false);
    let name = speech.t("oneStorey");
    if (plan && walking) {
      const house = this.currentHouse(plan);
      const storeys = walkStoreys(plan, house);
      name = this.viewer!.isInCorridor ? speech.t("inCorridor") : this.viewer!.isOutdoors ? speech.t("outdoors") : storeys[this.currentStorey()]?.label ?? walkHouses(plan).find((candidate) => candidate.name === house)?.label ?? speech.t("indoors");
    } else if (choosable) name = choices.find((choice) => choice.value === this.shownStorey())?.label ?? speech.t("allStoreys");
    // A site's drawing shows its houses' ground floors.
    else if (choices.length > 1) name = choices[0]!.label;
    const text = storey.querySelector<HTMLElement>(".plandl-storey-name")!;
    // Not "1." of "1. Obergeschoss".
    const short = /^(?!\d+\.? )\S+/.exec(name)?.[0] ?? name;
    text.textContent = this.barLayout === "rail" ? short : name;
    // On one line the button keeps the width of its longest name, so that Sun, after it, never moves.
    if (this.barLayout === "line") text.style.setProperty("--plandl-storey-room", `${this.storeyRoom(text, plan, choices)}px`);
    else text.style.removeProperty("--plandl-storey-room");
    // Its first word rather than a cut name, where there is room only for that: on one line too, where another language's
    // "All storeys" is longer than the English one the line has room for.
    if ((this.barLayout === "rows" || !/^en\b/.test(speech.language)) && text.scrollWidth > text.clientWidth) text.textContent = short;
    storey.disabled = !choosable;
    storey.setAttribute("aria-label", speech.t("storeyShown", { name }));
    storey.title = speech.t(walking ? "storeyWalkTitle" : choosable ? "storeyTitle" : choices.length > 1 ? "storeySiteTitle" : "storeyOnlyTitle");
    if (!choosable) this.closeStoreyMenu();
  }

  private focusModel(): void {
    this.box.querySelector<HTMLCanvasElement>(".plandl-3d-canvas")?.focus({ preventScroll: true });
  }

  /** Shows which view is on, and what Walk does from it. */
  private showModes(): void {
    const { mode2d, mode3d, outside, walk, root } = this.parts.controls;
    const three = this.mode === "3d" && !this.landing;
    const walking = three && (this.viewer?.isWalking === true || this.pendingStart);
    const armed = this.press.armed;
    mode2d.setAttribute("aria-pressed", String(!three));
    mode3d.setAttribute("aria-pressed", String(three && !walking && this.look === "top"));
    outside.setAttribute("aria-pressed", String(three && !walking && this.look === "outside"));
    // "mixed" while armed: asked for, and waiting for the floor to walk in on.
    walk.setAttribute("aria-pressed", armed ? "mixed" : String(walking));
    if (this.pendingStart) walk.setAttribute("aria-busy", "true");
    else walk.removeAttribute("aria-busy");
    walk.title = this.pendingStart ? this.speech.t("walkStarting") : walking
      ? this.speech.t("walkStop", { view: this.look === "top" ? "3D" : this.speech.t("outside") })
      : this.speech.t(armed ? "walkCancel" : three ? "walkTitle" : "walkDrawingTitle");
    for (const element of [root, this.box]) {
      if (walking) element.dataset.walking = "";
      else delete element.dataset.walking;
    }
    this.showStorey();
    this.showZoom();
  }

  /** Zooms the drawing or the model about its middle. */
  private zoomBy(factor: number): void {
    if (this.mode === "2d") this.zoom.zoomBy(factor);
    else this.viewer?.zoomBy(factor);
  }

  /** Fits the drawing again, or puts the model's camera back where its view begins. */
  private fit(): void {
    if (this.mode === "2d") this.zoom.reset();
    else if (!this.viewer?.isWalking) this.chooseLook(this.look);
  }

  /** The zoom buttons: none while walking, and Fit greyed while there is nothing to fit (on a touch screen, gone). */
  private showZoom(): void {
    // The drawing's first fit comes while the stage is being made.
    if (!this.zoom) return;
    const walking = this.mode === "3d" && this.viewer?.isWalking === true;
    const fitted = this.mode === "2d" ? this.zoom.fitted : this.viewer?.atRest !== false;
    this.zoomGroup.hidden = walking;
    this.zoomGroup.classList.toggle("plandl-fitted", fitted);
    if (fitted && document.activeElement === this.fitButton) this.zoomGroup.querySelector<HTMLElement>("[data-zoom='in']")?.focus({ preventScroll: true });
    this.fitButton.disabled = fitted;
  }

  /** Opens or closes the Sun panel; opening it reads the remembered place and north, unless `restore` is false. */
  private showSun(on: boolean, restore = true): void {
    const { controls } = this.parts;
    if (!on) this.panel.close();
    this.sun = on;
    controls.sun.setAttribute("aria-expanded", String(on));
    this.panel.element.hidden = !on;
    if (on && restore) this.panel.restore();
    this.parts.redraw();
    this.turnCompass();
  }

  /** Whether the stage fills the screen (fullscreen.ts), the drawing or the model. */
  get fullscreen(): boolean {
    return this.toggle.active;
  }

  /** Whether the model is shown, not the drawing: a site's storey counts only then (storey-picker.ts). */
  get threeD(): boolean {
    return this.mode === "3d";
  }

  /**
   * The stage's part of the figure's view (view-state.ts): 2D or 3D, the Sun panel, and in 3D how the model is seen,
   * with its look, from the top or Outside (while walking, the one Esc goes back to).
   */
  view(): StageView {
    const view: StageView = { mode: this.mode };
    if (this.mode === "3d") view.look = this.look;
    if (this.lit) {
      const { settings, north } = this.panel.state();
      view.sun = { latitude: settings.latitude, longitude: settings.longitude, dayOfYear: settings.dayOfYear, minutes: settings.minutes, north };
    }
    if (this.mode === "3d") {
      view.style = this.style;
      const { weather } = this.panel.state();
      if (view.style !== "off" && weather !== "clear") view.weather = weather;
      if (this.viewer) view.model = this.viewer.modelView;
    }
    return view;
  }

  /**
   * Shows the stage's part of a view: what is left out stays, except the Sun panel, which `sun: undefined` closes. The
   * model view applies once the 3D view has the plan, which this waits for.
   */
  async applyView(view: Partial<StageView>): Promise<void> {
    this.settle();
    await this.moving;
    if (view.style) {
      this.askedStyle = view.style;
      await this.dress();
    }
    if ("sun" in view) {
      if (view.sun) {
        if (!this.sun) this.showSun(true, false);
        this.panel.set(view.sun);
      } else if (this.sun) this.showSun(false);
    }
    if (view.weather) this.panel.setWeather(view.weather);
    // Turning 3D on opens from the top, with the roofs off: the view's own look then goes over that.
    const changed = view.mode !== undefined && view.mode !== this.mode;
    this.pendingSpin = false;
    if (view.mode) this.setMode(view.mode);
    if (view.look) {
      this.look = this.lookFor(view.look);
      if (this.mode === "3d") this.pendingLook = this.look;
    }
    if (view.model?.camera || view.model?.walk) this.pendingLook = undefined;
    this.showModes();
    if (!changed) this.parts.redraw();
    if (this.mode !== "3d") return;
    await this.show3d();
    if (!view.model) return;
    this.applying = true;
    try {
      this.viewer?.setModelView(view.model);
    } finally {
      this.applying = false;
    }
  }

  /** The stage entered or left full screen: the controls come in or go back, and the plan fits its new size. */
  private fullscreenChanged(full: boolean): void {
    if (this.bare) this.showBare(false);
    this.zoom.reset();
    if (this.viewer) this.viewer.wheelZooms = full;
    this.placeControls();
    this.arrange();
    if (this.viewer?.isWalking) this.focusModel();
    // Back on the page in 3D: the model takes the drawing's height there again.
    if (!full && this.mode === "3d") this.box.style.height = `${this.modelHeight()}px`;
  }

  /**
   * Only the plan, in full screen on a touch screen, with nothing on it but the faint button that brings the rest back;
   * or everything again. The controls stay as they are meanwhile, out of sight (style/controls.css), and the plan can be
   * moved, zoomed and walked through.
   */
  private showBare(bare: boolean): void {
    this.bare = bare;
    if (bare) {
      this.parts.controls.more.open = false;
      this.closeStoreyMenu();
    }
    this.parts.canvas.classList.toggle("plandl-stage-bare", bare);
    this.labelBare();
    if (!bare) this.arrange();
  }

  private labelBare(): void {
    this.bareButton.innerHTML = this.bare ? SHOW_ICON : HIDE_ICON;
    this.bareButton.title = this.speech.t(this.bare ? "controlsShow" : "controlsHide");
    this.bareButton.setAttribute("aria-label", this.bareButton.title);
  }

  /**
   * Where the controls go: in full screen the line of controls, with the Sun panel under it, comes into the stage,
   * under the view, in 2D and 3D alike (style/controls.css); out of it, back under the plan. Moving them keeps the
   * focus where it was.
   */
  private placeControls(): void {
    const { controls, canvas } = this.parts;
    const full = this.toggle.active;
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && controls.root.contains(active) ? active : undefined;
    if (full && controls.root.parentElement !== canvas) {
      this.home = document.createComment(" the controls, while the plan is full screen ");
      controls.root.before(this.home);
      canvas.append(controls.root);
    } else if (!full && this.home) {
      this.home.replaceWith(controls.root);
      this.home = undefined;
    }
    if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
  }

  /** Lays the bar out for the room it has: one line, two rows, or at the right of a low screen (bar-layout.ts). */
  private arrange(): void {
    const { controls, canvas } = this.parts;
    const full = this.toggle.active;
    const width = full ? canvas.clientWidth : controls.root.clientWidth || canvas.clientWidth;
    if (width === 0) return;
    // Grid, Labels, Clearances, and Issues and Options where they show.
    const icons = 3 + (controls.issues ? 1 : 0) + (controls.options && !controls.options.hidden ? 1 : 0);
    const room = (this.room ??= wordRoom(this.speech, controls.root));
    const layout = barLayout({ width, height: canvas.clientHeight, full, icons, room });
    controls.root.dataset.layout = layout;
    canvas.dataset.layout = layout;
    controls.sun.toggleAttribute("data-one-line", sunOnOneLine(layout, width, icons, room));
    if (layout !== this.barLayout) {
      this.barLayout = layout;
      controls.more.open = false;
      this.closeStoreyMenu();
    }
    // The icons of Outside and Walk go where the words leave no room for them, on the narrowest phones.
    const views = [controls.outside, controls.walk];
    controls.root.removeAttribute("data-tight");
    if (layout === "rows" && views.some((view) => view.scrollWidth > view.clientWidth)) controls.root.dataset.tight = "";
    this.showStorey();
  }

  /** The words on what stands over the plan. */
  private labelOver(): void {
    const { speech } = this;
    this.hint.parentElement!.lang = speech.language;
    this.zoomGroup.setAttribute("aria-label", speech.t("zoom"));
    for (const button of this.zoomGroup.querySelectorAll<HTMLButtonElement>("[data-zoom]")) {
      button.title = speech.t(button.dataset.zoom === "in" ? "zoomIn" : "zoomOut");
      button.setAttribute("aria-label", button.title);
    }
    this.fitButton.textContent = speech.t("fit");
    this.fitButton.title = speech.t("fitTitle");
    this.labelBare();
    this.compass.title = speech.t("northCompassTitle");
    this.compass.setAttribute("aria-label", speech.t("northLabel"));
    this.compass.querySelector("text")!.textContent = speech.compassPoint(0);
  }

  /** Says everything again, once the viewer speaks another language; the host has the controls' own words (relabelControls). */
  relabel(): void {
    this.room = undefined;
    this.labelOver();
    this.panel.relabel();
    this.toggle.show();
    if (this.hinted && !this.hint.hidden) this.hint.textContent = this.hintText(this.hinted);
    if (this.failure !== undefined) this.status.textContent = threeFailure(this.failure, this.speech);
    this.viewer?.setLanguage(this.speech.language, this.speech.words);
    this.showWeather();
    this.showModes();
    if (!this.parts.controls.storeyMenu.hidden) this.fillStoreyMenu();
    this.arrange();
  }

  /**
   * Walk armed or not: the button and the hint say so, and the drawing keeps the finger from scrolling the page (full
   * screen keeps it always).
   */
  private showArmed(): void {
    const armed = this.press.armed;
    this.drawing.classList.toggle("plandl-walk-armed", armed);
    this.showHint(armed ? { mouse: "walkInMouse", touch: "walkInTouch" } : undefined, false);
    this.showModes();
  }

  /** How tall the model stands on the page: as tall as the drawing was, within the window. */
  private modelHeight(): number {
    const drawing = this.toggle?.active || this.drawing.hidden ? this.pageHeight : this.drawing.offsetHeight;
    return Math.max(320, Math.min(drawing || 480, window.innerHeight * 0.8));
  }

  /** Shows the drawing or the model, which opens from the top with the roofs off unless asked for from outside. */
  private setMode(mode: "2d" | "3d", look: Look = "top", animated = false): void {
    this.press.arm(false);
    if (mode === this.mode) return;
    this.closeStoreyMenu();
    this.pendingStart = false;
    this.dropPaper();
    if (mode === "2d") this.stopWaiting();
    if (animated && this.moves && !this.moving) {
      if (mode === "2d" && this.viewer && this.shownPlan) {
        void this.move(() => this.landOnPaper());
        return;
      }
      if (mode === "3d") this.paper = this.paperNow();
    }
    if (mode === "2d") {
      this.leaving = true;
      try {
        this.viewer?.stopWalk();
      } finally {
        this.leaving = false;
      }
    } else {
      this.look = this.lookFor(look);
      this.pendingLook = this.look;
      this.box.style.height = `${this.modelHeight()}px`;
    }
    this.mode = mode;
    if (this.paper) this.box.append(this.paper.element);
    this.layout();
    this.parts.redraw();
  }

  /** The drawing as it stands on the stage, and where it has the storeys in the model's box; undefined where it cannot be measured. */
  private paperNow(): Paper | undefined {
    const { plan } = this;
    const drawn = this.drawnPlan();
    const svg = this.drawing.querySelector<SVGSVGElement>(":scope > svg");
    if (!plan || !drawn || !svg) return undefined;
    const { left, top, width } = this.drawing.getBoundingClientRect();
    const height = this.toggle.active ? this.drawing.offsetHeight : this.mode === "3d" ? this.box.offsetHeight : this.modelHeight();
    const box = { left, top, width, height };
    const layout = paperLayout(this.sceneOf(plan), drawn.sheets, box);
    return layout ? { element: paperCopy(svg, box), layout } : undefined;
  }

  /** The storeys' drawings on the page, and the middle of the plan they are of. */
  private drawnPlan(): DrawnPlan {
    const { plan } = this;
    const svg = this.drawing.querySelector<SVGSVGElement>(":scope > svg");
    const frame = svg && this.frameOf(svg);
    if (!plan || !svg || !frame) return undefined;
    const { min, max } = this.sceneOf(plan).bounds;
    const chosen = (plan.storeys?.length ?? 0) > 0 ? this.parts.controls.storeySelect?.value || undefined : undefined;
    return { sheets: sheetsOf(svg, frame, chosen), middle: { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2 } };
  }

  private dropPaper(): void {
    this.paper?.element.remove();
    delete this.paper;
  }

  /** From the model to the drawing: it lies down into it, or from a walk the camera rises to over it. */
  private async landOnPaper(): Promise<void> {
    const { viewer, drawing } = this;
    // Shown for a moment, unseen, to be measured where it will stand.
    drawing.style.visibility = "hidden";
    drawing.style.position = "absolute";
    drawing.style.inset = "0 0 auto";
    drawing.hidden = false;
    this.zoom.apply();
    const paper = this.paperNow();
    drawing.hidden = true;
    drawing.style.visibility = "";
    drawing.style.position = "relative";
    drawing.style.inset = "";
    let fade: (() => Promise<void>) | undefined;
    if (paper && viewer) {
      this.landing = true;
      this.showModes();
      try {
        if (viewer.isWalking) {
          this.leaving = true;
          fade = await viewer.liftToPaper(paper.layout, this.parts.canvas);
        } else {
          paper.element.style.opacity = "0";
          this.box.append(paper.element);
          await viewer.assemble(paper.layout, true, (opacity) => (paper.element.style.opacity = String(opacity)));
        }
      } finally {
        this.leaving = false;
        this.landing = false;
      }
    }
    this.setMode("2d");
    paper?.element.remove();
    await fade?.();
  }

  /** The model shown, stands it up out of the drawing it was asked for from. */
  private async riseFromPaper(viewer: PlanViewer3D, spin: boolean): Promise<void> {
    const { paper } = this;
    if (!paper) return;
    await viewer.assemble(paper.layout, false, (opacity) => (paper.element.style.opacity = String(opacity)));
    paper.element.remove();
    if (this.paper === paper) delete this.paper;
    // Where it stands already, and on round the house from there.
    if (spin && this.mode === "3d" && this.look === "outside" && !viewer.isWalking && viewer.atRest) viewer.resetView(true, true);
  }

  /** Turns what is shown as Rotate or Mirror turns the plan, which `change` then shows. */
  async turn(turn: Turn, change: () => void): Promise<void> {
    this.settle();
    await this.moving;
    const { viewer } = this;
    if (this.mode === "2d") return this.move(() => turnDrawing(turn, change, () => this.drawnPlan(), !this.moves));
    if (!viewer || !this.shownPlan || viewer.isWalking) {
      change();
      return;
    }
    await this.move(async () => {
      const rested = viewer.atRest;
      const spinning = viewer.isSpinning;
      const fade = await viewer.turn(turn);
      let changed = false;
      const once = (): void => {
        if (changed) return;
        changed = true;
        change();
      };
      await this.busy.run("turn", "model", this.speech.t("updating"), once, () => this.picture());
      // Left for the drawing meanwhile, the plan is turned there.
      once();
      await fade?.();
      // The view that fitted the house fits it again, now that it is as wide as it was deep.
      if (this.mode !== "3d" || viewer.isWalking || !(rested || spinning)) return;
      if (this.look === "top") viewer.topView();
      else viewer.resetView(spinning);
    });
  }

  /** Greys Rotate and Mirror where they do nothing: a walker would be turned with the house round them, and a plot lies as it lies. */
  private showTurns(): void {
    const { rotate, mirror } = this.parts.controls;
    const fixed = this.plan?.plot !== undefined || (this.mode === "3d" && this.viewer?.isWalking === true);
    for (const control of [rotate, mirror]) if (control) control.disabled = fixed;
  }

  /** Shows the drawing or the model, and greys what does nothing in it: nothing in the bar goes or moves. */
  private layout(): void {
    const three = this.mode === "3d";
    const { controls } = this.parts;
    this.drawing.hidden = three;
    this.box.hidden = !three;
    controls.root.dataset.mode = this.mode;
    this.parts.canvas.dataset.stageMode = this.mode;
    for (const control of [controls.grid, controls.labels, controls.clearances, controls.issues, ...controls.units]) {
      if (control) control.disabled = three;
    }
    this.showTurns();
    for (const button of controls.style) button.disabled = !three;
    this.showWeather();
    this.showModes();
    this.turnCompass();
  }

  /** The extra options for renderSvg while the Sun strip is open in 2D: the sunlit floor, in the rooms and in the open. */
  svgOptions(plan: ResolvedPlan): { sunlight?: SunPatch[]; sunlitGround?: SunlitGround[] } {
    if (!this.sun) return {};
    const { position, north } = this.panel.state();
    // The shade is the model's. A plan with errors, drawn to mark them, has none.
    if (plan.diagnostics.some(({ severity }) => severity === "error")) return { sunlight: sunPatches(plan, position, north) };
    const model = this.sceneOf(plan);
    return { sunlight: sunPatches(plan, position, north, model), sunlitGround: sunlitGround(plan, model, position, north) };
  }

  /** Whether the Sun strip lights what is shown: while it is open, and the model by what the reader chose there. */
  private get lit(): boolean {
    return this.sun || (this.mode === "3d" && this.panel.chosen());
  }

  /**
   * Moves the sun on the drawing there is, rather than have the host draw it again: the sunlit floors, from a fresh
   * drawing with nothing else in it, and a plot's light and shadows. False where it cannot.
   */
  private sunOnDrawing(): boolean {
    const { plan } = this;
    const svg = this.drawing.querySelector<SVGSVGElement>(":scope > svg");
    if (!plan || !svg || !this.frameOf(svg)) return false;
    const storeys = [...svg.querySelectorAll("g.plandl-storey")];
    const storey = storeys.length === 0 && (plan.storeys?.length ?? 0) > 1 ? this.parts.controls.storeySelect?.value || undefined : undefined;
    for (const gridLabels of [this.sheetLabels.get(svg) ?? "dimensions", "numbers"] as const) {
      const markup = renderSvg(plan, { grid: true, keepGridSpace: true, gridLabels, labels: false, ...(storey !== undefined ? { storey } : {}), ...this.svgOptions(plan) });
      if (!markup.includes(`viewBox="${svg.getAttribute("viewBox")}"`)) continue;
      this.sheetLabels.set(svg, gridLabels);
      if (!moveSunlight(svg, markup)) return false;
      this.lightDrawing();
      return true;
    }
    return false;
  }

  /** The day, the night and the shadows on a plot's land, while the Sun strip is open over its drawing. */
  private lightDrawing(): void {
    const { plan } = this;
    const svg = this.drawing.querySelector<SVGSVGElement>(":scope > svg");
    if (!this.sun || this.mode !== "2d" || !plan?.plot || !svg) return;
    const frame = this.frameOf(svg);
    const { position, north } = this.panel.state();
    if (frame) lightLand(svg, plan, this.sceneOf(plan), frame, position, north);
  }

  private hintText(words: Hint): string {
    return this.speech.t(matchMedia("(pointer: coarse)").matches ? words.touch : words.mouse);
  }

  /** Shows a hint along the top, in the words for a mouse or for a finger, fading after HINT_SECONDS; or none. */
  private showHint(words: Hint | undefined, fades: boolean): void {
    clearTimeout(this.hintTimer);
    this.hint.classList.remove("plandl-hint-fading");
    this.hint.hidden = words === undefined;
    this.hinted = words;
    if (!words) return;
    this.hint.textContent = this.hintText(words);
    if (!fades) return;
    this.hintTimer = setTimeout(() => {
      this.hint.classList.add("plandl-hint-fading");
      this.hintTimer = setTimeout(() => (this.hint.hidden = true), HINT_FADE_MS);
    }, HINT_SECONDS * 1000);
  }

  /**
   * Which north lies at a bearing on screen, as the compass is pulled there: on the drawing the bearing itself, over the
   * model the same turned with the camera.
   */
  private northAt(bearing: number): number {
    return this.mode === "2d" || !this.viewer ? bearing : bearing - this.viewer.northOnScreen(0);
  }

  /** Turns the compass to where north lies on the drawing, or from the camera over the model; hidden without the sun. */
  private turnCompass(): void {
    const three = this.mode === "3d";
    this.compass.hidden = !this.sun || (three && !this.viewer);
    this.parts.controls.sun.toggleAttribute("data-chosen", this.panel.chosen());
    if (this.compass.hidden) return;
    const { north } = this.panel.state();
    this.needle.setAttribute("transform", `rotate(${(three ? this.viewer!.northOnScreen(north) : north).toFixed(1)})`);
    this.compass.setAttribute("aria-valuenow", String(north));
    this.compass.setAttribute("aria-valuetext", `${north}°`);
  }

  /**
   * Called after each redraw with the plan drawn and the storey chosen (undefined for all). With a message, the pill says
   * it while the model of another plan is built; without one, as while its text is typed, nothing does.
   */
  show(plan: ResolvedPlan, storey?: string, message?: string): void {
    this.plan = plan;
    // An apartment is not seen from outside: in the playground a house may have become one.
    this.parts.controls.outside.hidden = plan.apartment !== undefined;
    if (this.look !== this.lookFor(this.look)) {
      this.look = "top";
      if (this.pendingLook) this.pendingLook = "top";
      else if (this.mode === "3d" && !this.viewer?.isWalking) this.viewer?.topView();
    }
    // A plot on the compass says where north starts; a plan alone has none of its own.
    this.panel.startNorth(plan.plot?.north);
    this.showTurns();
    // The zoom goes on the new SVG; a drawing of other proportions (turned, another storey) fits again.
    const sheet = this.drawing.querySelector(":scope > svg")?.getAttribute("viewBox") ?? "";
    if (sheet !== this.sheet) {
      this.sheet = sheet;
      this.zoom.reset();
    } else this.zoom.apply();
    this.lightDrawing();
    // A storey's name, or on a site a level (storey-picker.ts), as the index the model counts storeys by.
    this.storey = storeyIndex(plan, storey);
    // The houses and storeys may have changed (in the playground): the Storey menu follows.
    if (this.walkHouse !== undefined && !(plan.plans ?? []).some((placement) => placement.name === this.walkHouse)) this.walkHouse = undefined;
    this.showModes();
    if (!this.parts.controls.storeyMenu.hidden) this.fillStoreyMenu();
    if (this.mode === "3d") void this.show3d(message);
  }

  /** Leaves full screen and lets the 3D view, its WebGL context with it, go. */
  dispose(): void {
    this.disposed = true;
    this.stopWaiting();
    if (this.toggle.active) void this.toggle.exit();
    this.dropPaper();
    this.viewer?.dispose();
    this.viewer = undefined;
  }

  /** The plan has errors: show the message in the drawing's place. */
  showError(message: HTMLElement): void {
    this.stopWaiting();
    this.settle();
    this.dropPaper();
    this.drawing.replaceChildren(message);
    this.drawing.hidden = false;
    this.box.hidden = true;
  }

  private viewOptions(): ViewOptions {
    // The view decides the roofs: on from Outside, off in 3D; walking puts them on whatever this says (PlanViewer3D). Only
    // 3D cuts the model away above a storey: Outside shows the whole house, and walking every storey.
    const options: ViewOptions = { roof: this.look === "outside" };
    if (this.storey !== undefined && this.look === "top") options.storey = this.storey;
    // The garden's trees are those of the place, whether or not the sun is shown, so opening the panel changes none.
    const { latitude, longitude } = this.panel.state().settings;
    options.place = { latitude, longitude };
    if (this.lit) {
      const { position, north, settings, weather } = this.panel.state();
      options.weather = weather;
      options.sun = { azimuth: position.azimuth, altitude: position.altitude, north };
      // The season follows the day and the latitude (season.ts); with no day chosen the garden is in summer.
      options.season = seasonAt(settings.dayOfYear, settings.latitude);
    }
    return options;
  }

  /** Shows the plan's model, and until its first picture is there, that the 3D view is loading. */
  private async show3d(message?: string): Promise<void> {
    if (this.viewer) return this.showModel(message);
    const loaded = this.busy.begin(this.speech.t("loading"));
    try {
      await this.showModel();
    } finally {
      void this.picture().then(loaded);
    }
  }

  private async showModel(message?: string): Promise<void> {
    const plan = this.plan;
    if (!plan) return;
    this.layout();
    let created = false;
    if (!this.viewer) {
      this.loadingModel = true;
      this.status.textContent = "";
      this.failure = undefined;
      try {
        const [module] = await Promise.all([load3d(), afterPaint()]);
        if (this.disposed) return;
        if (!this.viewer) {
          created = true;
          this.viewer = new module.PlanViewer3D(this.box, { language: this.speech.language, words: this.speech.words });
          this.viewer.setTransitions(this.transitions);
          this.viewer.wheelZooms = this.toggle.active;
          this.viewer.onRender = () => this.rendered();
          this.viewer.onWalkChange = (walking) => this.walkChanged(walking);
          // Dressed before its first picture. What is asked for meanwhile waits for that too.
          this.showWeather();
          this.dressed = this.putOn(this.viewer);
        }
        await this.dressed;
        if (!this.viewer) return;
      } catch (error) {
        this.pendingStart = false;
        this.showModes();
        this.failure = error;
        this.status.textContent = threeFailure(error, this.speech);
        this.dropPaper();
        this.walkBegun?.();
        this.walkBegun = undefined;
        return;
      } finally {
        this.loadingModel = false;
      }
    }
    if (this.plan !== plan) return;
    if (this.shownPlan === plan) this.viewer.set(this.viewOptions(), this.mode === "3d" && !this.paper && !this.pendingLook);
    else {
      const build = (): void => {
        if (this.plan !== plan || this.shownPlan === plan) return;
        this.shownPlan = plan;
        this.viewer?.show(this.sceneOf(plan), this.viewOptions());
      };
      if (message === undefined || !this.shownPlan) build();
      else {
        await this.busy.run("model", "model", message, build, () => this.picture());
        if (this.plan !== plan || !this.viewer) return;
      }
    }
    if (!this.pendingLook && !this.pendingWalk && !this.pendingStart) return;
    // A new view sizes its canvas on the next frame (PlanViewer3D.fit), and the top view fits the model to its shape.
    if (created || this.paper) await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const look = this.pendingLook;
    const spot = this.pendingWalk;
    const begun = this.walkBegun;
    const start = this.pendingStart;
    const spin = this.pendingSpin;
    const paper = this.paper;
    this.pendingStart = false;
    this.pendingSpin = false;
    this.pendingLook = undefined;
    this.pendingWalk = undefined;
    this.walkBegun = undefined;
    try {
      if (this.mode !== "3d" || this.viewer.isWalking) {
        this.dropPaper();
        return;
      }
      if (look === "top") this.viewer.topView(true);
      else if (look) this.viewer.resetView(spin && !paper, paper !== undefined);
      if (paper && !spot && !start) {
        const { viewer } = this;
        void this.move(() => this.riseFromPaper(viewer, spin));
      } else this.dropPaper();
      // A press on the drawing: down from the top into that spot (straight there with reduced motion, PlanViewer3D.fly).
      if (spot && this.plan === plan) {
        this.viewer.startWalk(spot.storey, spot.house, spot);
        this.showModes();
      } else if (start) this.startWalking();
    } finally {
      begun?.();
    }
  }

  /**
   * Walking started or stopped, from here, from a link or from the model itself (Esc, or a plan that leaves no floor to
   * stand on). Stopped from the model, it flies out to the first view, Outside's: from 3D it goes on to the top.
   */
  private walkChanged(walking: boolean): void {
    if (!walking && !this.leaving && !this.applying && this.look === "top") this.viewer?.topView();
    this.closeStoreyMenu();
    this.showHint(walking ? (this.viewer?.hasFires ? WALKING_FIRE_HINT : WALKING_HINT) : undefined, true);
    this.layout();
  }

  /** After each frame of the model: the compass turns with the camera, and Storey says where the walker has got to. */
  private rendered(): void {
    const waiting = this.awaited;
    this.awaited = waiting.filter(({ ready }) => !ready());
    for (const one of waiting) if (!this.awaited.includes(one)) one.seen();
    this.turnCompass();
    if (!this.viewer?.isWalking) {
      this.showZoom();
      return;
    }
    const at = `${this.currentStorey()} ${this.viewer.isOutdoors} ${this.viewer.isInCorridor} ${this.plan && this.currentHouse(this.plan)}`;
    if (at === this.walkerAt) return;
    this.walkerAt = at;
    this.showStorey();
  }

  /** A Sun control moved: light the model again, or draw the plan again once per frame while a slider or compass is dragged. */
  private sunChanged(): void {
    // The panel hears from the other viewers before this stage is built.
    if (!this.needle || !this.panel) return;
    this.turnCompass();
    if (this.mode === "3d") {
      // Weather falls outside, and an open floor has no roof to keep it out.
      const { weather } = this.panel.state();
      if (weather !== this.weather && weather !== "clear" && this.style !== "off" && this.viewer && !this.viewer.isWalking && this.look === "top" && !this.applying) {
        this.weather = weather;
        // An apartment's is seen from its windows.
        if (this.plan?.apartment) this.startWalking();
        else this.chooseLook("outside");
        return;
      }
      const light = (): void => this.viewer?.set(this.viewOptions());
      // The first rain or snow is made as it is first seen; the sliders only move the light.
      const fresh = weather !== this.weather && this.style !== "off" && this.viewer !== undefined && !this.applying;
      this.weather = weather;
      if (fresh) void this.busy.run("weather", this.lookShown(), this.speech.t("updating"), light, () => this.picture());
      else light();
      return;
    }
    if (this.redrawing || !this.sun) return;
    this.redrawing = requestAnimationFrame(() => {
      this.redrawing = 0;
      if (this.mode === "2d" && !this.sunOnDrawing()) this.parts.redraw();
    });
  }
}

/** The stage of a plan viewer figure (partials/plandl-view.html), or undefined when it has no canvas or controls. */
export function figureStage(view: HTMLElement, controls: PlanControls | undefined, redraw: () => void, planKey?: string, fullscreen?: boolean, style?: Style, speech?: Speech, places?: SunPlaces): PlanStage | undefined {
  const canvas = view.querySelector<HTMLElement>(".plandl-view-canvas");
  if (!canvas || !controls) return undefined;
  return new PlanStage({ canvas, controls, redraw, planKey, ...(fullscreen === false ? { fullscreen } : {}), ...(style ? { style } : {}), ...(speech ? { speech } : {}), ...(places ? { places } : {}) });
}
