import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Spanish (es). What each word is for: ../words.ts.
export default addWords<ModelWords>("es", {
  cities: {
    Honolulu: "Honolulu", "Los Angeles": "Los Ángeles", Vancouver: "Vancouver", Denver: "Denver", "Mexico City": "Ciudad de México", Chicago: "Chicago", "New York": "Nueva York",
    "São Paulo": "São Paulo", "Buenos Aires": "Buenos Aires", Reykjavík: "Reikiavik", London: "Londres", Lisbon: "Lisboa", Madrid: "Madrid", Paris: "París", Berlin: "Berlín",
    Rome: "Roma", Lagos: "Lagos", "Cape Town": "Ciudad del Cabo", Cairo: "El Cairo", Helsinki: "Helsinki", Istanbul: "Estambul", Moscow: "Moscú", Nairobi: "Nairobi", Dubai: "Dubái",
    Tashkent: "Taskent", Almaty: "Almatý", Mumbai: "Bombay", Bangkok: "Bangkok", Singapore: "Singapur", Beijing: "Pekín", Perth: "Perth", Tokyo: "Tokio", Sydney: "Sídney", Auckland: "Auckland"
  },
  weatherClear: "Despejado",
  weatherFog: "Niebla",
  weatherRain: "Lluvia",
  weatherStorm: "Tormenta",
  winter: "Invierno",
  spring: "Primavera",
  summer: "Verano",
  autumn: "Otoño",
  drySeason: "Estación seca",
  wetSeason: "Estación lluviosa",
  tropical: "Tropical",
  styleOff: "Ninguno",
  styleModern: "Moderno",
  styleArtDeco: "Art déco",
  styleCountry: "Rústico",
  drawCurtains: "Correr las cortinas",
  openCurtains: "Abrir las cortinas",
  closeBlinds: "Bajar las persianas",
  openBlinds: "Subir las persianas",
  turnTvOn: "Encender el televisor",
  turnTvOff: "Apagar el televisor",
  turnCup: "Girar la taza",
  turnCupBack: "Volver a girar la taza",
  petCat: "Acariciar al gato",
  openCabinet: "Abrir el armario",
  closeCabinet: "Cerrar el armario",
  pullChairOut: "Sacar la silla",
  pushChairIn: "Meter la silla",
  noWebgl: "La vista 3D necesita WebGL, que este navegador no tiene o tiene desactivado.",
  threeFailed: "No se ha podido cargar la vista 3D.",
  planErrors: "No se puede crear un modelo 3D de un plano con errores.",
  planNoGrid: "No se puede crear un modelo 3D de un plano sin malla."
});
