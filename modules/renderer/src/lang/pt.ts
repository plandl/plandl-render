import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Portuguese, as in Brazil (pt). What each word is for: ../words.ts.
export default addWords<DrawingWords>("pt", {
  floorPlan: "Planta do PlanDL",
  stairUp: "SOBE",
  stairDown: "DESCE",
  openBelow: "vazio",
  corridor: "Corredor",
  storeyCount: { one: "{n} andar", other: "{n} andares" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "N",
  northAngle: "Norte a {n}° no sentido horário a partir do topo do desenho",
  exteriorStairs: "Escada externa",
  headroom: "2 m de altura livre",
  gridLineAt: "Linha {n} da grade {axis}, em {length}",
  gridSpan: "Linhas {from} a {to} da grade {axis}: {length} entre elas",
  overallOutside: "Total {axis}, de fora a fora: {length}",
  overallGrid: "Total {axis}, linhas {from} a {to} da grade: {length}",
  plotWidth: "Terreno {name}, da esquerda para a direita: {length}",
  plotDepth: "Terreno {name}, de baixo para cima: {length}"
});
