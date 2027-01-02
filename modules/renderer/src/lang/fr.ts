import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// French (fr). What each word is for: ../words.ts.
export default addWords<DrawingWords>("fr", {
  floorPlan: "Plan PlanDL",
  stairUp: "HAUT",
  stairDown: "BAS",
  openBelow: "ouvert en dessous",
  corridor: "Couloir",
  storeyCount: { one: "{n} niveau", other: "{n} niveaux" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "N",
  northAngle: "Nord à {n}° dans le sens horaire depuis le haut du dessin",
  exteriorStairs: "Escalier extérieur",
  headroom: "2 m de hauteur libre",
  gridLineAt: "Ligne {n} de la grille {axis}, à {length}",
  gridSpan: "Lignes {from} à {to} de la grille {axis} : {length} entre elles",
  overallOutside: "Total {axis}, d’extérieur à extérieur : {length}",
  overallGrid: "Total {axis}, lignes {from} à {to} de la grille : {length}",
  plotWidth: "Terrain {name}, de gauche à droite : {length}",
  plotDepth: "Terrain {name}, de bas en haut : {length}"
});
