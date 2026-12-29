// What the pointer says over the things that move in a styled model (styled/): each word by its name, for a page in
// another language (PlanViewer3D.words). The details themselves say it in English.

export interface DetailWords {
  drawCurtains: string;
  openCurtains: string;
  closeBlinds: string;
  openBlinds: string;
  turnTvOn: string;
  turnTvOff: string;
  turnCup: string;
  turnCupBack: string;
  petCat: string;
  openCabinet: string;
  closeCabinet: string;
  pullChairOut: string;
  pushChairIn: string;
}

export const DETAIL_WORDS: DetailWords = {
  drawCurtains: "Draw curtains",
  openCurtains: "Open curtains",
  closeBlinds: "Close blinds",
  openBlinds: "Open blinds",
  turnTvOn: "Turn TV on",
  turnTvOff: "Turn TV off",
  turnCup: "Turn the cup",
  turnCupBack: "Turn the cup back",
  petCat: "Pet the cat",
  openCabinet: "Open cabinet",
  closeCabinet: "Close cabinet",
  pullChairOut: "Pull chair out",
  pushChairIn: "Push chair in"
};

/** A detail's label in the words given, or as it is. */
export function detailLabel(label: string, words: Partial<DetailWords> | undefined): string {
  const id = words && (Object.keys(DETAIL_WORDS) as Array<keyof DetailWords>).find((name) => DETAIL_WORDS[name] === label);
  return (id && words[id]) ?? label;
}
