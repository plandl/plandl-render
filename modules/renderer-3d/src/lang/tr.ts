import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Turkish (tr). What each word is for: ../words.ts.
export default addWords<ModelWords>("tr", {
  cities: {
    Honolulu: "Honolulu", "Los Angeles": "Los Angeles", Vancouver: "Vancouver", Denver: "Denver", "Mexico City": "Meksiko", Chicago: "Chicago", "New York": "New York",
    "São Paulo": "São Paulo", "Buenos Aires": "Buenos Aires", Reykjavík: "Reykjavik", London: "Londra", Lisbon: "Lizbon", Madrid: "Madrid", Paris: "Paris", Berlin: "Berlin",
    Rome: "Roma", Lagos: "Lagos", "Cape Town": "Cape Town", Cairo: "Kahire", Helsinki: "Helsinki", Istanbul: "İstanbul", Moscow: "Moskova", Nairobi: "Nairobi", Dubai: "Dubai",
    Tashkent: "Taşkent", Almaty: "Almatı", Mumbai: "Mumbai", Bangkok: "Bangkok", Singapore: "Singapur", Beijing: "Pekin", Perth: "Perth", Tokyo: "Tokyo", Sydney: "Sidney", Auckland: "Auckland"
  },
  weatherClear: "Açık",
  weatherFog: "Sis",
  weatherRain: "Yağmur",
  weatherStorm: "Fırtına",
  winter: "Kış",
  spring: "İlkbahar",
  summer: "Yaz",
  autumn: "Sonbahar",
  drySeason: "Kurak mevsim",
  wetSeason: "Yağışlı mevsim",
  tropical: "Tropikal",
  styleOff: "Kapalı",
  styleModern: "Modern",
  styleArtDeco: "Art deco",
  styleCountry: "Kır evi",
  drawCurtains: "Perdeleri kapat",
  openCurtains: "Perdeleri aç",
  closeBlinds: "Jaluzileri kapat",
  openBlinds: "Jaluzileri aç",
  turnTvOn: "Televizyonu aç",
  turnTvOff: "Televizyonu kapat",
  turnCup: "Fincanı çevir",
  turnCupBack: "Fincanı geri çevir",
  petCat: "Kediyi okşa",
  openCabinet: "Dolabı aç",
  closeCabinet: "Dolabı kapat",
  pullChairOut: "Sandalyeyi çek",
  pushChairIn: "Sandalyeyi yerine it",
  noWebgl: "3D görünüm için WebGL gerekir; bu tarayıcıda yok ya da kapalı.",
  threeFailed: "3D görünüm yüklenemedi.",
  planErrors: "Hatalı bir planın 3D modeli oluşturulamaz.",
  planNoGrid: "Izgarası olmayan bir planın 3D modeli oluşturulamaz."
});
