import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Spanish (es). What each word is for: ../words.ts.
export default addWords<DrawingWords>("es", {
  floorPlan: "Plano de PlanDL",
  stairUp: "SUBE",
  stairDown: "BAJA",
  openBelow: "abierto abajo",
  corridor: "Pasillo",
  storeyCount: { one: "{n} planta", other: "{n} plantas" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "N",
  northAngle: "Norte a {n}° en sentido horario desde la parte superior del dibujo",
  exteriorStairs: "Escalera exterior",
  headroom: "2 m de altura libre",
  gridLineAt: "Línea {n} de la malla {axis}, a {length}",
  gridSpan: "Líneas {from} a {to} de la malla {axis}: {length} entre ellas",
  overallOutside: "Total {axis}, de exterior a exterior: {length}",
  overallGrid: "Total {axis}, líneas {from} a {to} de la malla: {length}",
  plotWidth: "Terreno {name}, de izquierda a derecha: {length}",
  plotDepth: "Terreno {name}, de abajo arriba: {length}"
});
