import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Chinese, simplified (zh). What each word is for: ../words.ts.
export default addWords<ModelWords>("zh", {
  cities: {
    Honolulu: "檀香山", "Los Angeles": "洛杉矶", Vancouver: "温哥华", Denver: "丹佛", "Mexico City": "墨西哥城", Chicago: "芝加哥", "New York": "纽约",
    "São Paulo": "圣保罗", "Buenos Aires": "布宜诺斯艾利斯", Reykjavík: "雷克雅未克", London: "伦敦", Lisbon: "里斯本", Madrid: "马德里", Paris: "巴黎", Berlin: "柏林",
    Rome: "罗马", Lagos: "拉各斯", "Cape Town": "开普敦", Cairo: "开罗", Helsinki: "赫尔辛基", Istanbul: "伊斯坦布尔", Moscow: "莫斯科", Nairobi: "内罗毕", Dubai: "迪拜",
    Tashkent: "塔什干", Almaty: "阿拉木图", Mumbai: "孟买", Bangkok: "曼谷", Singapore: "新加坡", Beijing: "北京", Perth: "珀斯", Tokyo: "东京", Sydney: "悉尼", Auckland: "奥克兰"
  },
  weatherClear: "晴",
  weatherFog: "雾",
  weatherRain: "雨",
  weatherStorm: "雷雨",
  winter: "冬季",
  spring: "春季",
  summer: "夏季",
  autumn: "秋季",
  drySeason: "旱季",
  wetSeason: "雨季",
  tropical: "热带",
  styleOff: "关闭",
  styleModern: "现代",
  styleArtDeco: "装饰艺术",
  styleCountry: "乡村",
  drawCurtains: "拉上窗帘",
  openCurtains: "拉开窗帘",
  closeBlinds: "合上百叶窗",
  openBlinds: "打开百叶窗",
  turnTvOn: "打开电视",
  turnTvOff: "关闭电视",
  turnCup: "转动杯子",
  turnCupBack: "把杯子转回去",
  petCat: "摸摸猫",
  openCabinet: "打开柜门",
  closeCabinet: "关上柜门",
  pullChairOut: "拉出椅子",
  pushChairIn: "推回椅子",
  noWebgl: "3D 视图需要 WebGL，而此浏览器不支持或已将其关闭。",
  threeFailed: "无法加载 3D 视图。",
  planErrors: "无法为有错误的平面图创建 3D 模型。",
  planNoGrid: "无法为没有网格的平面图创建 3D 模型。"
});
