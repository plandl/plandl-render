import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Italian (it). What each word is for: ../words.ts.
export default addWords<ModelWords>("it", {
  cities: {
    Honolulu: "Honolulu", "Los Angeles": "Los Angeles", Vancouver: "Vancouver", Denver: "Denver", "Mexico City": "Città del Messico", Chicago: "Chicago", "New York": "New York",
    "São Paulo": "San Paolo", "Buenos Aires": "Buenos Aires", Reykjavík: "Reykjavík", London: "Londra", Lisbon: "Lisbona", Madrid: "Madrid", Paris: "Parigi", Berlin: "Berlino",
    Rome: "Roma", Lagos: "Lagos", "Cape Town": "Città del Capo", Cairo: "Il Cairo", Helsinki: "Helsinki", Istanbul: "Istanbul", Moscow: "Mosca", Nairobi: "Nairobi", Dubai: "Dubai",
    Tashkent: "Tashkent", Almaty: "Almaty", Mumbai: "Mumbai", Bangkok: "Bangkok", Singapore: "Singapore", Beijing: "Pechino", Perth: "Perth", Tokyo: "Tokyo", Sydney: "Sydney", Auckland: "Auckland"
  },
  weatherClear: "Sereno",
  weatherFog: "Nebbia",
  weatherRain: "Pioggia",
  weatherStorm: "Temporale",
  winter: "Inverno",
  spring: "Primavera",
  summer: "Estate",
  autumn: "Autunno",
  drySeason: "Stagione secca",
  wetSeason: "Stagione umida",
  tropical: "Tropicale",
  styleOff: "Nessuno",
  styleModern: "Moderno",
  styleArtDeco: "Art déco",
  styleCountry: "Country",
  drawCurtains: "Chiudi le tende",
  openCurtains: "Apri le tende",
  closeBlinds: "Chiudi le veneziane",
  openBlinds: "Apri le veneziane",
  turnTvOn: "Accendi la TV",
  turnTvOff: "Spegni la TV",
  turnCup: "Gira la tazza",
  turnCupBack: "Rigira la tazza",
  petCat: "Accarezza il gatto",
  openCabinet: "Apri il mobile",
  closeCabinet: "Chiudi il mobile",
  pullChairOut: "Tira fuori la sedia",
  pushChairIn: "Rimetti a posto la sedia",
  noWebgl: "La vista 3D richiede WebGL, che questo browser non ha o ha disattivato.",
  threeFailed: "Impossibile caricare la vista 3D.",
  planErrors: "Impossibile creare il modello 3D di una planimetria con errori.",
  planNoGrid: "Impossibile creare il modello 3D di una planimetria senza griglia."
});
