import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Portuguese, as in Brazil (pt). What each word is for: ../words.ts.
export default addWords<ModelWords>("pt", {
  cities: {
    Honolulu: "Honolulu", "Los Angeles": "Los Angeles", Vancouver: "Vancouver", Denver: "Denver", "Mexico City": "Cidade do México", Chicago: "Chicago", "New York": "Nova York",
    "São Paulo": "São Paulo", "Buenos Aires": "Buenos Aires", Reykjavík: "Reykjavik", London: "Londres", Lisbon: "Lisboa", Madrid: "Madri", Paris: "Paris", Berlin: "Berlim",
    Rome: "Roma", Lagos: "Lagos", "Cape Town": "Cidade do Cabo", Cairo: "Cairo", Helsinki: "Helsinque", Istanbul: "Istambul", Moscow: "Moscou", Nairobi: "Nairóbi", Dubai: "Dubai",
    Tashkent: "Tashkent", Almaty: "Almaty", Mumbai: "Mumbai", Bangkok: "Bangkok", Singapore: "Singapura", Beijing: "Pequim", Perth: "Perth", Tokyo: "Tóquio", Sydney: "Sydney", Auckland: "Auckland"
  },
  weatherClear: "Limpo",
  weatherFog: "Neblina",
  weatherRain: "Chuva",
  weatherStorm: "Tempestade",
  winter: "Inverno",
  spring: "Primavera",
  summer: "Verão",
  autumn: "Outono",
  drySeason: "Estação seca",
  wetSeason: "Estação chuvosa",
  tropical: "Tropical",
  styleOff: "Nenhum",
  styleModern: "Moderno",
  styleArtDeco: "Art déco",
  styleCountry: "Rústico",
  drawCurtains: "Fechar as cortinas",
  openCurtains: "Abrir as cortinas",
  closeBlinds: "Fechar as persianas",
  openBlinds: "Abrir as persianas",
  turnTvOn: "Ligar a TV",
  turnTvOff: "Desligar a TV",
  turnCup: "Girar a xícara",
  turnCupBack: "Desvirar a xícara",
  petCat: "Fazer carinho no gato",
  openCabinet: "Abrir o armário",
  closeCabinet: "Fechar o armário",
  pullChairOut: "Puxar a cadeira",
  pushChairIn: "Encostar a cadeira",
  noWebgl: "A vista 3D precisa do WebGL, que este navegador não tem ou está desativado.",
  threeFailed: "Não foi possível carregar a vista 3D.",
  planErrors: "Não é possível criar o modelo 3D de uma planta com erros.",
  planNoGrid: "Não é possível criar o modelo 3D de uma planta sem grade."
});
