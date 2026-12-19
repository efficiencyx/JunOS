// TODO summer: date specials as [sprite, phrase, menu name, course, seconds] rows
export const menu = { lunch: [], dinner: [] };
// TODO summer: claw plushies, same shape as KINDS in arcade/claw.js
export const plushies = [];
// TODO summer: recipes, same shape as cook/recipes.js RECIPES rows
export const recipes = [];
// TODO summer: greetings[mood][MM-DD or ''] lines, keys under holiday.summer.*
export const greetings = () => ({});
// TODO summer: the drawer's ask line, set once holidays.json gives summer an outing
export const askLine = null;
// TODO summer: real copy for the Settings > Dates row
export const row = (t) => [t('holiday.summer.title', 'Lorem ipsum'), t('holiday.summer.desc', 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.')];
