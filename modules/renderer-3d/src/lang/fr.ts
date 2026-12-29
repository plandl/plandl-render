import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// French (fr). What each word is for: ../words.ts.
export default addWords<ModelWords>("fr", {
  cities: {
    Honolulu: "Honolulu", "Los Angeles": "Los Angeles", Vancouver: "Vancouver", Denver: "Denver", "Mexico City": "Mexico", Chicago: "Chicago", "New York": "New York",
    "São Paulo": "São Paulo", "Buenos Aires": "Buenos Aires", Reykjavík: "Reykjavik", London: "Londres", Lisbon: "Lisbonne", Madrid: "Madrid", Paris: "Paris", Berlin: "Berlin",
    Rome: "Rome", Lagos: "Lagos", "Cape Town": "Le Cap", Cairo: "Le Caire", Helsinki: "Helsinki", Istanbul: "Istanbul", Moscow: "Moscou", Nairobi: "Nairobi", Dubai: "Dubaï",
    Tashkent: "Tachkent", Almaty: "Almaty", Mumbai: "Bombay", Bangkok: "Bangkok", Singapore: "Singapour", Beijing: "Pékin", Perth: "Perth", Tokyo: "Tokyo", Sydney: "Sydney", Auckland: "Auckland"
  },
  weatherClear: "Dégagé",
  weatherFog: "Brouillard",
  weatherRain: "Pluie",
  weatherStorm: "Orage",
  winter: "Hiver",
  spring: "Printemps",
  summer: "Été",
  autumn: "Automne",
  drySeason: "Saison sèche",
  wetSeason: "Saison des pluies",
  tropical: "Tropical",
  styleOff: "Aucun",
  styleModern: "Moderne",
  styleArtDeco: "Art déco",
  styleCountry: "Campagne",
  drawCurtains: "Fermer les rideaux",
  openCurtains: "Ouvrir les rideaux",
  closeBlinds: "Fermer les stores",
  openBlinds: "Ouvrir les stores",
  turnTvOn: "Allumer la télé",
  turnTvOff: "Éteindre la télé",
  turnCup: "Tourner la tasse",
  turnCupBack: "Remettre la tasse",
  petCat: "Caresser le chat",
  openCabinet: "Ouvrir le placard",
  closeCabinet: "Fermer le placard",
  pullChairOut: "Tirer la chaise",
  pushChairIn: "Ranger la chaise",
  noWebgl: "La vue 3D a besoin de WebGL, que ce navigateur n’a pas ou a désactivé.",
  threeFailed: "La vue 3D n’a pas pu être chargée.",
  planErrors: "Impossible de créer le modèle 3D d’un plan qui contient des erreurs.",
  planNoGrid: "Impossible de créer le modèle 3D d’un plan sans grille."
});
