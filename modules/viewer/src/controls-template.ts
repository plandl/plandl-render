import { STYLES } from "@plandl/3d";
import { english } from "./speech.js";
import type { Speech, WordId } from "./speech.js";
import { sunName, sunTitle } from "./sun-name.js";
import { CARET_ICON, CLEARANCES_ICON, EDIT_ICON, GRID_ICON, ISSUES_ICON, MIRROR_ICON, MORE_ICON, OPTIONS_ICON, OUTSIDE_ICON, ROTATE_ICON, STOREY_ICON, SUN_ICON, WALK_ICON } from "./icons.js";

// The controls under a plan, built here for every viewer (mountViewer) and the playground, so a page carries no copy of
// them. One bar, the same in 2D, in 3D, from outside and while walking, in the page and in full screen:
//   [2D | 3D | Outside | Walk] [Storey ▾] [Options ▾] [Sun] ... [Grid] [Labels] [Clearances] ([Issues]) [More] [Full screen]
// - The four views are one switch, one press from any to any other.
// - A control that does nothing in a view is greyed there, never hidden and never moved, so a button is always where it
//   was: Grid, Labels, Clearances and Issues change the drawing only, and a plan of one storey has none to choose.
// - Sun is "Sun & weather" where its strip offers the weather, outside a styled model, and as wide with either name.
// - Storey opens a menu (stage.ts): the storeys to show, and while walking, where to walk. A hidden select beside it keeps
//   the choice for the hosts (storey-picker.ts). It is beside the views, as it too is where one looks from, and on one line
//   as wide as its longest name, so that Sun stays put (stage.ts).
// - Options opens a menu of the plan's options (OPTION= on its lines), each group as radio buttons or checkboxes
//   (option-picker.ts). It shows only for a plan with options: they are the plan's, not the view's.
// - More holds what is seldom needed, the same rows in every view: Zoom (on a touch screen, where there are no − + buttons
//   on the plan), Rotate and Mirror (where `rotate` is on), Units, Style, Transitions, and Open in editor. Units, Style
//   and Transitions are remembered on the site (storage.ts).
// Full screen is added at the end by stage.ts, where the page allows it. Source, on plandl.org's examples, has a line of
// its own under the bar, as it is about the page's source panel, not about the view.
// The bar is one line where there is room, two rows on a phone, and in full screen on a phone held sideways two columns at
// the right (stage.ts sets data-layout; style/controls.css). The Sun strip opens under it, or over it in full screen,
// where the bar is at the foot of the screen, so the bar stays put. Hidden until connected (controls.ts), so a page
// without the script shows none of it.

/** Which controls show; every one does unless set to false. */
export interface ControlsChoice {
  /** The Sun button and its panel. */
  sun?: boolean;
  /** Rotate and Mirror in More, which turn the plan's JSON (orientPlan). */
  rotate?: boolean;
  /** The m / ft switch in More. */
  units?: boolean;
  /** The Style switch in More: how the 3D view is furnished and lit. */
  style?: boolean;
  /** The Transitions switch in More: whether one view moves into the next. */
  transitions?: boolean;
  /** @deprecated Does nothing: walking is always free, and its switch is gone. */
  walking?: boolean;
  /** The Grid, Labels and Clearances icons. */
  drawing?: boolean;
  /** The id of a Source panel (a <details>) the Source button opens and closes; no button without one. */
  source?: string;
  /** An address More's "Open in editor" goes to, in a new tab; no item without one. */
  editorLink?: string;
}

/** The controls of the playground, which also marks the plan's warnings. The viewers have no such control. */
export interface PlaygroundChoice extends ControlsChoice {
  /** The Issues icon, which marks the warnings and advice on the drawing; only shown when set to true. */
  issues?: boolean;
}

const escape = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const hidden = (shown: boolean | undefined): string => (shown === false ? " hidden" : "");

/** Something shown on the drawing: a checkbox drawn as an icon, its name in its title and for screen readers. Escaped already. */
function chip(className: string, name: string, title: string, icon: string, checked: boolean): string {
  return `<label class="plandl-chip" title="${title}"><input type="checkbox" class="${className}"${checked ? " checked" : ""}><span>${icon}<span class="plandl-word">${name}</span></span></label>`;
}

/** The controls' markup: a `.plandl-controls` block, hidden until controls.ts connects it. */
export function controlsMarkup(choice: PlaygroundChoice = {}, gridLabels: "numbers" | "dimensions" = "dimensions", speech: Speech = english): string {
  // A page may give the words, so they are escaped like anything else it gives.
  const t = (id: WordId): string => escape(speech.t(id));
  const kept = (id: WordId): string => escape(speech.kept(id));
  const rotate = choice.rotate !== false;
  const source = choice.source ? escape(choice.source) : "";
  const editor = choice.editorLink ? escape(choice.editorLink) : "";
  const moreTitle = escape(speech.t("moreTitle", { things: speech.join(...(rotate ? [speech.t("moreTurn")] : []), speech.t("moreChoices"), ...(editor ? [speech.t("moreEditor")] : [])) }));
  const styleButtons = STYLES.map((style) => `<button type="button" data-style="${style}" aria-pressed="false" title="${escape(speech.styleTitle(style))}">${escape(speech.model.style(style))}</button>`).join("");
  return `<div class="plandl-controls" data-mode="2d" data-layout="line" lang="${escape(speech.language)}" hidden>
  <div class="plandl-view-bar">
    <div class="plandl-bar-views">
      <span class="plandl-segmented plandl-mode" role="group" aria-label="${t("view")}"><button type="button" class="plandl-mode-2d" aria-pressed="true" title="${t("view2dTitle")}">2D</button><button type="button" class="plandl-mode-3d" aria-pressed="false" title="${t("view3dTitle")}">3D</button><button type="button" class="plandl-mode-outside" aria-pressed="false" title="${t("outsideTitle")}">${OUTSIDE_ICON}<span>${t("outside")}</span></button><button type="button" class="plandl-mode-walk" aria-pressed="false">${WALK_ICON}<span>${t("walk")}</span></button></span>
      <label class="plandl-storey-label" hidden>${t("storey")} <select class="plandl-storey-select" tabindex="-1"></select></label>
      <button type="button" class="plandl-tool plandl-storey-button" aria-haspopup="menu" aria-expanded="false" disabled>${STOREY_ICON}<span class="plandl-storey-name">${t("oneStorey")}</span>${CARET_ICON}</button>
      <div class="plandl-menu plandl-storey-menu" role="menu" aria-label="${t("storey")}" hidden></div>
      <button type="button" class="plandl-tool plandl-options-button" aria-haspopup="menu" aria-expanded="false" title="${t("optionsTitle")}" hidden>${OPTIONS_ICON}<span class="plandl-word">${t("options")}</span>${CARET_ICON}</button>
      <div class="plandl-menu plandl-options-menu" role="menu" aria-label="${t("options")}" hidden></div>
    </div>
    <div class="plandl-bar-tools">
      <button type="button" class="plandl-tool plandl-sun-toggle" data-widest="${escape(sunName(true, speech))}" aria-expanded="false" aria-label="${escape(sunName(false, speech))}" title="${escape(sunTitle("2d", false, speech))}"${hidden(choice.sun)}>${SUN_ICON}<span class="plandl-sun-name">${escape(sunName(false, speech))}</span></button>
      <div class="plandl-tools">
        <span class="plandl-show" role="group" aria-label="${t("show")}"${hidden(choice.drawing)}>
          ${chip("plandl-grid-toggle", t("grid"), kept(gridLabels === "numbers" ? "gridNumbersTitle" : "gridTitle"), GRID_ICON, true)}
          ${chip("plandl-label-toggle", t("labels"), t("labelsTitle"), '<b aria-hidden="true">Aa</b>', true)}
          ${chip("plandl-clearance-toggle", t("clearances"), t("clearancesTitle"), CLEARANCES_ICON, false)}${choice.issues ? `
          ${chip("plandl-issues-toggle", t("issues"), kept("issuesTitle"), ISSUES_ICON, true)}` : ""}
        </span>
        <details class="plandl-more">
          <summary class="plandl-tool" title="${moreTitle}">${MORE_ICON}<span class="plandl-word">${t("more")}</span></summary>
          <div class="plandl-menu plandl-more-menu">${rotate ? `
            <button type="button" class="plandl-menu-item plandl-rotate" title="${t("rotateTitle")}">${ROTATE_ICON} ${t("rotate")}</button>
            <button type="button" class="plandl-menu-item plandl-mirror" aria-pressed="false" title="${t("mirrorTitle")}">${MIRROR_ICON} ${t("mirror")}</button>` : ""}
            <div class="plandl-menu-row plandl-menu-units"${hidden(choice.units)}><span>${t("units")}</span><span class="plandl-segmented plandl-units" role="group" aria-label="${t("units")}"><button type="button" data-units="metric" aria-pressed="true" title="${kept("unitMetricTitle")}">${t("unitMetric")}</button><button type="button" data-units="us" aria-pressed="false" title="${kept("unitUsTitle")}">${t("unitUs")}</button></span></div>
            <div class="plandl-menu-row plandl-menu-style"${hidden(choice.style)}><span>${t("style")}</span><span class="plandl-segmented plandl-style" role="group" aria-label="${t("styleTitle")}">${styleButtons}</span></div>
            <div class="plandl-menu-row plandl-menu-transitions"${hidden(choice.transitions)}><span>${t("transitions")}</span><span class="plandl-segmented plandl-transitions" role="group" aria-label="${t("transitionsTitle")}"><button type="button" data-transitions="on" aria-pressed="true" title="${kept("transitionsOnTitle")}">${t("transitionsOn")}</button><button type="button" data-transitions="off" aria-pressed="false" title="${kept("transitionsOffTitle")}">${t("transitionsOff")}</button></span></div>${editor ? `
            <a class="plandl-menu-item plandl-editor-link" href="${editor}" target="_blank" rel="noopener" title="${t("editorTitle")}">${EDIT_ICON} ${t("editor")}</a>` : ""}
          </div>
        </details>
      </div>
    </div>
  </div>${source ? `
  <div class="plandl-source-line"><button type="button" class="plandl-source-toggle" aria-expanded="false" aria-controls="${source}" title="${t("sourceTitle")}"><span aria-hidden="true">&lt;/&gt;</span> ${t("source")}</button></div>` : ""}
</div>`;
}

/** The controls as an element, to put under a plan. */
export function createControls(choice: PlaygroundChoice = {}, gridLabels: "numbers" | "dimensions" = "dimensions", speech: Speech = english): HTMLElement {
  const template = document.createElement("template");
  template.innerHTML = controlsMarkup(choice, gridLabels, speech);
  return template.content.firstElementChild as HTMLElement;
}

/** The elements of the controls as they were built, without what the viewer puts in them itself. */
const built = (root: HTMLElement): Element[] =>
  [root, ...root.querySelectorAll("*")].filter((element) => !element.closest(".plandl-sun-panel, .plandl-fullscreen") && !element.parentElement?.closest("select, [role='menu']"));

const texts = (element: Element): ChildNode[] => [...element.childNodes].filter((node) => node.nodeType === 3 && node.textContent!.trim() !== "");

/**
 * Puts the controls in another language where they stand, with everything pressed, open and focused as it is: their words
 * are those of the same controls built in that language. What a viewer says of its state is stage.ts's (PlanStage.relabel).
 * Controls a page made itself, unlike these, keep their words.
 */
export function relabelControls(root: HTMLElement, choice: PlaygroundChoice, gridLabels: "numbers" | "dimensions", speech: Speech): void {
  const stand = built(root);
  const fresh = built(createControls(choice, gridLabels, speech));
  if (stand.length !== fresh.length || stand.some((element, index) => element.tagName !== fresh[index]!.tagName)) return;
  stand.forEach((element, index) => {
    const model = fresh[index]!;
    for (const name of ["title", "aria-label", "data-widest", "lang"]) {
      const value = model.getAttribute(name);
      if (value !== null) element.setAttribute(name, value);
    }
    const words = texts(model);
    texts(element).forEach((text, place) => {
      if (words[place]) text.textContent = words[place].textContent;
    });
  });
}
