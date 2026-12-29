import { english } from "./speech.js";
import type { Speech, WordId } from "./speech.js";
import { ENGLISH } from "./words.js";

// What the 3D view's place says when the model cannot be shown (stage.ts). three.js's own words for a browser without
// WebGL ("Error creating WebGL context") mean nothing to a reader, so they are told what is missing and that 2D works.
// Another failure's own words, which say more of what went wrong, are English: in another language the viewer says only
// that the 3D view could not be loaded, and the console has the rest.

/** A failure the viewer has words for. */
export class ThreeError extends Error {
  constructor(readonly word: WordId) {
    super(ENGLISH[word]);
  }
}

/** The words for an error that kept the 3D view from showing. */
export function threeFailure(error: unknown, speech: Speech = english): string {
  if (error instanceof ThreeError) return speech.t(error.word);
  const message = error instanceof Error ? error.message : String(error);
  if (/webgl/i.test(message)) return speech.t("noWebgl");
  return /^en\b/.test(speech.language) ? message : speech.t("threeFailed");
}
