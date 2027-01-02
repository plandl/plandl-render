import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Polish (pl). What each word is for: ../words.ts.
export default addWords<DrawingWords>("pl", {
  floorPlan: "Plan PlanDL",
  stairUp: "GÓRA",
  stairDown: "DÓŁ",
  openBelow: "pustka",
  corridor: "Korytarz",
  storeyCount: { one: "{n} kondygnacja", few: "{n} kondygnacje", many: "{n} kondygnacji", other: "{n} kondygnacji" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "N",
  northAngle: "Północ: {n}° zgodnie z ruchem wskazówek zegara od góry rysunku",
  exteriorStairs: "Schody zewnętrzne",
  headroom: "2 m wolnej wysokości",
  gridLineAt: "Linia {n} siatki {axis}, na {length}",
  gridSpan: "Linie {from}–{to} siatki {axis}: odstęp {length}",
  overallOutside: "Łącznie {axis}, między zewnętrznymi krawędziami: {length}",
  overallGrid: "Łącznie {axis}, linie siatki {from}–{to}: {length}",
  plotWidth: "Działka {name}, od lewej do prawej: {length}",
  plotDepth: "Działka {name}, od dołu do góry: {length}"
});
