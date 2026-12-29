import { addWords } from "@plandl/svg/internal";
import type { ModelWords } from "../words.js";

// Japanese (ja). What each word is for: ../words.ts.
export default addWords<ModelWords>("ja", {
  cities: {
    Honolulu: "ホノルル", "Los Angeles": "ロサンゼルス", Vancouver: "バンクーバー", Denver: "デンバー", "Mexico City": "メキシコシティ", Chicago: "シカゴ", "New York": "ニューヨーク",
    "São Paulo": "サンパウロ", "Buenos Aires": "ブエノスアイレス", Reykjavík: "レイキャビク", London: "ロンドン", Lisbon: "リスボン", Madrid: "マドリード", Paris: "パリ", Berlin: "ベルリン",
    Rome: "ローマ", Lagos: "ラゴス", "Cape Town": "ケープタウン", Cairo: "カイロ", Helsinki: "ヘルシンキ", Istanbul: "イスタンブール", Moscow: "モスクワ", Nairobi: "ナイロビ", Dubai: "ドバイ",
    Tashkent: "タシケント", Almaty: "アルマトイ", Mumbai: "ムンバイ", Bangkok: "バンコク", Singapore: "シンガポール", Beijing: "北京", Perth: "パース", Tokyo: "東京", Sydney: "シドニー", Auckland: "オークランド"
  },
  weatherClear: "晴れ",
  weatherFog: "霧",
  weatherRain: "雨",
  weatherStorm: "雷雨",
  winter: "冬",
  spring: "春",
  summer: "夏",
  autumn: "秋",
  drySeason: "乾季",
  wetSeason: "雨季",
  tropical: "熱帯",
  styleOff: "なし",
  styleModern: "モダン",
  styleArtDeco: "アールデコ",
  styleCountry: "カントリー",
  drawCurtains: "カーテンを閉める",
  openCurtains: "カーテンを開ける",
  closeBlinds: "ブラインドを閉じる",
  openBlinds: "ブラインドを開ける",
  turnTvOn: "テレビをつける",
  turnTvOff: "テレビを消す",
  turnCup: "カップを回す",
  turnCupBack: "カップを元に戻す",
  petCat: "猫をなでる",
  openCabinet: "戸棚を開ける",
  closeCabinet: "戸棚を閉める",
  pullChairOut: "椅子を引く",
  pushChairIn: "椅子を戻す",
  noWebgl: "3D ビューには WebGL が必要ですが、このブラウザーにないか、オフになっています。",
  threeFailed: "3D ビューを読み込めませんでした。",
  planErrors: "エラーのある間取り図の 3D モデルは作成できません。",
  planNoGrid: "グリッドのない間取り図の 3D モデルは作成できません。"
});
