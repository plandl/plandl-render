import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Chinese, simplified (zh). What each word is for: ../words.ts.
export default addWords<DrawingWords>("zh", {
  floorPlan: "PlanDL 平面图",
  stairUp: "上",
  stairDown: "下",
  openBelow: "挑空",
  corridor: "公共走廊",
  storeyCount: { other: "{n} 层" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "北",
  northAngle: "北方：从图纸正上方顺时针 {n}°",
  exteriorStairs: "室外楼梯",
  headroom: "2 m 净高",
  gridLineAt: "{axis} 网格线 {n}，位于 {length}",
  gridSpan: "{axis} 网格线 {from} 至 {to}：间距 {length}",
  overallOutside: "{axis} 总长，外边到外边：{length}",
  overallGrid: "{axis} 总长，网格线 {from} 至 {to}：{length}",
  plotWidth: "地块 {name}，从左到右：{length}",
  plotDepth: "地块 {name}，从下到上：{length}"
});
