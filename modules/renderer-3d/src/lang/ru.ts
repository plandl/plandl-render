import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Russian (ru). What each word is for: ../words.ts.
export default addWords<ModelWords>("ru", {
  cities: {
    Honolulu: "Гонолулу", "Los Angeles": "Лос-Анджелес", Vancouver: "Ванкувер", Denver: "Денвер", "Mexico City": "Мехико", Chicago: "Чикаго", "New York": "Нью-Йорк",
    "São Paulo": "Сан-Паулу", "Buenos Aires": "Буэнос-Айрес", Reykjavík: "Рейкьявик", London: "Лондон", Lisbon: "Лиссабон", Madrid: "Мадрид", Paris: "Париж", Berlin: "Берлин",
    Rome: "Рим", Lagos: "Лагос", "Cape Town": "Кейптаун", Cairo: "Каир", Helsinki: "Хельсинки", Istanbul: "Стамбул", Moscow: "Москва", Nairobi: "Найроби", Dubai: "Дубай",
    Tashkent: "Ташкент", Almaty: "Алматы", Mumbai: "Мумбаи", Bangkok: "Бангкок", Singapore: "Сингапур", Beijing: "Пекин", Perth: "Перт", Tokyo: "Токио", Sydney: "Сидней", Auckland: "Окленд"
  },
  weatherClear: "Ясно",
  weatherFog: "Туман",
  weatherRain: "Дождь",
  weatherStorm: "Гроза",
  winter: "Зима",
  spring: "Весна",
  summer: "Лето",
  autumn: "Осень",
  drySeason: "Сухой сезон",
  wetSeason: "Сезон дождей",
  tropical: "Тропики",
  styleOff: "Нет",
  styleModern: "Современный",
  styleArtDeco: "Ар-деко",
  styleCountry: "Кантри",
  drawCurtains: "Задёрнуть шторы",
  openCurtains: "Раздвинуть шторы",
  closeBlinds: "Закрыть жалюзи",
  openBlinds: "Открыть жалюзи",
  turnTvOn: "Включить телевизор",
  turnTvOff: "Выключить телевизор",
  turnCup: "Повернуть чашку",
  turnCupBack: "Повернуть чашку обратно",
  petCat: "Погладить кошку",
  openCabinet: "Открыть шкаф",
  closeCabinet: "Закрыть шкаф",
  pullChairOut: "Выдвинуть стул",
  pushChairIn: "Задвинуть стул",
  noWebgl: "Для 3D-вида нужен WebGL, а в этом браузере его нет или он выключен.",
  threeFailed: "Не удалось загрузить 3D-вид.",
  planErrors: "Нельзя построить 3D-модель плана с ошибками.",
  planNoGrid: "Нельзя построить 3D-модель плана без сетки."
});
