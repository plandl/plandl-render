import { english } from "./speech.js";
import type { Speech, WordId } from "./speech.js";
import { ENGLISH } from "./words.js";

// What the 3D view's place says when the model cannot be shown (stage.ts): what @plandl/3d says of the failure
// (ModelSpeech.failure), and without WebGL that 2D works. The console has the rest.

/** A failure the viewer has a word for; without one, the 3D view did not load. */
export class ThreeError extends Error {
  constructor(readonly word?: WordId) {
    super(word ? ENGLISH[word] : "The 3D view's script did not load");
  }
}

/** The words for an error that kept the 3D view from showing. */
export function threeFailure(error: unknown, speech: Speech = english): string {
  if (error instanceof ThreeError) return error.word ? speech.t(error.word) : speech.model.failure();
  const reason = speech.model.failure(error);
  return reason === speech.model.failure("WebGL") ? speech.t("noWebgl2d", { reason }) : reason;
}
