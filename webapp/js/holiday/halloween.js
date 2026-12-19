// TODO halloween: date specials as [sprite, phrase, menu name, course, seconds] rows
export const menu = { lunch: [], dinner: [] };
// TODO halloween: claw plushies, same shape as KINDS in arcade/claw.js
export const plushies = [];
// TODO halloween: recipes, same shape as cook/recipes.js RECIPES rows
export const recipes = [];
// TODO halloween: greetings[mood][MM-DD or ''] lines, keys under holiday.halloween.*
export const greetings = () => ({});
// TODO halloween: the drawer's ask line, set once holidays.json gives halloween an outing
export const askLine = null;
// TODO halloween: real copy for the Settings > Dates row
export const row = (t) => [t('holiday.halloween.title', 'Lorem ipsum'), t('holiday.halloween.desc', 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.')];
