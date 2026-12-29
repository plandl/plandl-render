import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Polish (pl). What each word is for: ../words.ts.
export default addWords<ModelWords>("pl", {
  cities: {
    Honolulu: "Honolulu", "Los Angeles": "Los Angeles", Vancouver: "Vancouver", Denver: "Denver", "Mexico City": "Meksyk", Chicago: "Chicago", "New York": "Nowy Jork",
    "São Paulo": "São Paulo", "Buenos Aires": "Buenos Aires", Reykjavík: "Reykjavík", London: "Londyn", Lisbon: "Lizbona", Madrid: "Madryt", Paris: "Paryż", Berlin: "Berlin",
    Rome: "Rzym", Lagos: "Lagos", "Cape Town": "Kapsztad", Cairo: "Kair", Helsinki: "Helsinki", Istanbul: "Stambuł", Moscow: "Moskwa", Nairobi: "Nairobi", Dubai: "Dubaj",
    Tashkent: "Taszkent", Almaty: "Ałmaty", Mumbai: "Mumbaj", Bangkok: "Bangkok", Singapore: "Singapur", Beijing: "Pekin", Perth: "Perth", Tokyo: "Tokio", Sydney: "Sydney", Auckland: "Auckland"
  },
  weatherClear: "Bezchmurnie",
  weatherFog: "Mgła",
  weatherRain: "Deszcz",
  weatherStorm: "Burza",
  winter: "Zima",
  spring: "Wiosna",
  summer: "Lato",
  autumn: "Jesień",
  drySeason: "Pora sucha",
  wetSeason: "Pora deszczowa",
  tropical: "Tropiki",
  styleOff: "Brak",
  styleModern: "Nowoczesny",
  styleArtDeco: "Art déco",
  styleCountry: "Rustykalny",
  drawCurtains: "Zasłoń zasłony",
  openCurtains: "Odsłoń zasłony",
  closeBlinds: "Zamknij żaluzje",
  openBlinds: "Otwórz żaluzje",
  turnTvOn: "Włącz telewizor",
  turnTvOff: "Wyłącz telewizor",
  turnCup: "Obróć filiżankę",
  turnCupBack: "Obróć filiżankę z powrotem",
  petCat: "Pogłaszcz kota",
  openCabinet: "Otwórz szafkę",
  closeCabinet: "Zamknij szafkę",
  pullChairOut: "Odsuń krzesło",
  pushChairIn: "Dosuń krzesło",
  noWebgl: "Widok 3D wymaga WebGL, którego ta przeglądarka nie ma albo ma go wyłączonego.",
  threeFailed: "Nie udało się wczytać widoku 3D.",
  planErrors: "Nie można utworzyć modelu 3D planu z błędami.",
  planNoGrid: "Nie można utworzyć modelu 3D planu bez siatki."
});
