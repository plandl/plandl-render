import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Japanese (ja). What each word is for: ../words.ts.
export default addWords<DrawingWords>("ja", {
  floorPlan: "PlanDL の間取り図",
  stairUp: "UP",
  stairDown: "DN",
  openBelow: "吹き抜け",
  corridor: "共用廊下",
  storeyCount: { other: "{n} 階建て" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "北",
  northAngle: "北は図面の上から時計回りに {n}° の方向です",
  exteriorStairs: "屋外階段",
  headroom: "有効高さ 2 m",
  gridLineAt: "{axis} グリッド線 {n}：{length}",
  gridSpan: "{axis} グリッド線 {from}～{to}：間隔 {length}",
  overallOutside: "{axis} 全長（外側から外側まで）：{length}",
  overallGrid: "{axis} 全長（グリッド線 {from}～{to}）：{length}",
  plotWidth: "敷地 {name}、左から右：{length}",
  plotDepth: "敷地 {name}、下から上：{length}"
});
