import { addWords } from "../language.js";
import type { DrawingWords } from "../words.js";

// Turkish (tr). What each word is for: ../words.ts.
export default addWords<DrawingWords>("tr", {
  floorPlan: "PlanDL kat planı",
  stairUp: "ÇIKIŞ",
  stairDown: "İNİŞ",
  openBelow: "galeri boşluğu",
  corridor: "Koridor",
  storeyCount: { other: "{n} kat" },
  metres: "{n} m",
  squareMetres: "{n} m²",
  squareFeet: "{n} ft²",
  northLetter: "K",
  northAngle: "Kuzey, çizimin üstünden saat yönünde {n}° dönük",
  exteriorStairs: "Dış merdiven",
  headroom: "2 m net yükseklik",
  gridLineAt: "{axis} ızgara çizgisi {n}, konumu {length}",
  gridSpan: "{axis} ızgara çizgileri {from}–{to}: aralık {length}",
  overallOutside: "{axis} toplam, dıştan dışa: {length}",
  overallGrid: "{axis} toplam, ızgara çizgileri {from}–{to}: {length}",
  plotWidth: "Arsa {name}, soldan sağa: {length}",
  plotDepth: "Arsa {name}, aşağıdan yukarıya: {length}"
});
