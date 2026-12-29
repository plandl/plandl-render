import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// German (de). What each word is for: ../words.ts.
export default addWords<ModelWords>("de", {
  cities: {
    Honolulu: "Honolulu", "Los Angeles": "Los Angeles", Vancouver: "Vancouver", Denver: "Denver", "Mexico City": "Mexiko-Stadt", Chicago: "Chicago", "New York": "New York",
    "São Paulo": "São Paulo", "Buenos Aires": "Buenos Aires", Reykjavík: "Reykjavík", London: "London", Lisbon: "Lissabon", Madrid: "Madrid", Paris: "Paris", Berlin: "Berlin",
    Rome: "Rom", Lagos: "Lagos", "Cape Town": "Kapstadt", Cairo: "Kairo", Helsinki: "Helsinki", Istanbul: "Istanbul", Moscow: "Moskau", Nairobi: "Nairobi", Dubai: "Dubai",
    Tashkent: "Taschkent", Almaty: "Almaty", Mumbai: "Mumbai", Bangkok: "Bangkok", Singapore: "Singapur", Beijing: "Peking", Perth: "Perth", Tokyo: "Tokio", Sydney: "Sydney", Auckland: "Auckland"
  },
  weatherClear: "Klar",
  weatherFog: "Nebel",
  weatherRain: "Regen",
  weatherStorm: "Gewitter",
  winter: "Winter",
  spring: "Frühling",
  summer: "Sommer",
  autumn: "Herbst",
  drySeason: "Trockenzeit",
  wetSeason: "Regenzeit",
  tropical: "Tropisch",
  styleOff: "Aus",
  styleModern: "Modern",
  styleArtDeco: "Art déco",
  styleCountry: "Landhaus",
  drawCurtains: "Vorhänge zuziehen",
  openCurtains: "Vorhänge aufziehen",
  closeBlinds: "Jalousien schließen",
  openBlinds: "Jalousien öffnen",
  turnTvOn: "Fernseher einschalten",
  turnTvOff: "Fernseher ausschalten",
  turnCup: "Tasse drehen",
  turnCupBack: "Tasse zurückdrehen",
  petCat: "Katze streicheln",
  openCabinet: "Schrank öffnen",
  closeCabinet: "Schrank schließen",
  pullChairOut: "Stuhl herausziehen",
  pushChairIn: "Stuhl heranschieben",
  noWebgl: "Die 3D-Ansicht braucht WebGL, das dieser Browser nicht hat oder ausgeschaltet hat.",
  threeFailed: "Die 3D-Ansicht konnte nicht geladen werden.",
  planErrors: "Von einem Plan mit Fehlern lässt sich kein 3D-Modell erstellen.",
  planNoGrid: "Von einem Plan ohne Raster lässt sich kein 3D-Modell erstellen."
});
