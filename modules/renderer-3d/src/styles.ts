// The styles the 3D view can be drawn in. Off is the plain model: PlanDL's own colours and shapes, without ambient
// occlusion, light enough for any phone. The others dress the same model in materials, furniture, planting and weather
// of their own (styled/), which the viewer loads when one is first chosen. No three.js here.

export type Style = "off" | "modern" | "art-deco" | "country";
/** A style with materials of its own: every one but Off. */
export type StyleName = Exclude<Style, "off">;

/** The styles in the order the viewer's menu lists them. */
export const STYLES: readonly Style[] = Object.freeze(["off", "modern", "art-deco", "country"] as const);

/**
 * The style a viewer with controls starts in until someone chooses one. `PlanViewer3D` by itself starts in Off, so a
 * program that draws pictures with it draws them as before.
 */
export const DEFAULT_STYLE: Style = "modern";

/** What the viewer's menu calls each. */
export const STYLE_NAMES: Readonly<Record<Style, string>> = Object.freeze({
  off: "Off",
  modern: "Modern",
  "art-deco": "Art Deco",
  country: "Country"
});

/** A style from text, an attribute's or what a browser stored: undefined for anything else. */
export function parseStyle(text: string | null | undefined): Style | undefined {
  return STYLES.find((style) => style === text);
}
