import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// German (de). What each word is for: ../words.ts.
export default addWords<DrawingWords>("de", {
  floorPlan: "PlanDL-Grundriss",
  stairUp: "AUF",
  stairDown: "AB",
  openBelow: "Luftraum",
  corridor: "Hausflur",
  storeyCount: { one: "{n} Geschoss", other: "{n} Geschosse" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "N",
  northAngle: "Norden {n}° im Uhrzeigersinn von der Oberkante der Zeichnung",
  exteriorStairs: "Außentreppe",
  headroom: "2 m lichte Höhe",
  gridLineAt: "{axis}-Rasterlinie {n} bei {length}",
  gridSpan: "{axis}-Rasterlinien {from} bis {to}: {length} Abstand",
  overallOutside: "{axis} gesamt, von Außenkante zu Außenkante: {length}",
  overallGrid: "{axis} gesamt, Rasterlinien {from} bis {to}: {length}",
  plotWidth: "Grundstück {name}, von links nach rechts: {length}",
  plotDepth: "Grundstück {name}, von unten nach oben: {length}"
});
