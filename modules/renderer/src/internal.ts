// "@plandl/svg/internal": how the three packages find a language, for @plandl/3d and @plandl/viewer, which are released
// with this one. It changes in any release; outside this repo use `language` and `words`, and the files in "/lang".
export { addWords, languageAround, loadedWords, spoken } from "./language.js";
export type { LanguageOptions } from "./language.js";
