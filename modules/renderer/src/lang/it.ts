import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Italian (it). What each word is for: ../words.ts.
export default addWords<DrawingWords>("it", {
  floorPlan: "Planimetria PlanDL",
  stairUp: "SU",
  stairDown: "GIÙ",
  openBelow: "vuoto sottostante",
  corridor: "Corridoio",
  storeyCount: { one: "{n} piano", other: "{n} piani" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "N",
  northAngle: "Nord a {n}° in senso orario dall’alto del disegno",
  exteriorStairs: "Scala esterna",
  headroom: "2 m di altezza libera",
  gridLineAt: "Linea {n} della griglia {axis}, a {length}",
  gridSpan: "Linee da {from} a {to} della griglia {axis}: {length} tra loro",
  overallOutside: "Totale {axis}, da esterno a esterno: {length}",
  overallGrid: "Totale {axis}, linee da {from} a {to} della griglia: {length}",
  plotWidth: "Terreno {name}, da sinistra a destra: {length}",
  plotDepth: "Terreno {name}, dal basso verso l’alto: {length}"
});
