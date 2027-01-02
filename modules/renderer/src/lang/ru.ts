import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Russian (ru). What each word is for: ../words.ts.
export default addWords<DrawingWords>("ru", {
  floorPlan: "План PlanDL",
  stairUp: "ВВЕРХ",
  stairDown: "ВНИЗ",
  openBelow: "второй свет",
  corridor: "Коридор",
  storeyCount: { one: "{n} этаж", few: "{n} этажа", many: "{n} этажей", other: "{n} этажа" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "С",
  northAngle: "Север: {n}° по часовой стрелке от верха чертежа",
  exteriorStairs: "Наружная лестница",
  headroom: "2 m свободной высоты",
  gridLineAt: "Линия {n} сетки {axis}, на {length}",
  gridSpan: "Линии {from}–{to} сетки {axis}: между ними {length}",
  overallOutside: "Всего по {axis}, между наружными гранями: {length}",
  overallGrid: "Всего по {axis}, линии сетки {from}–{to}: {length}",
  plotWidth: "Участок {name}, слева направо: {length}",
  plotDepth: "Участок {name}, снизу вверх: {length}"
});
