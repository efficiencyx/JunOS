// TODO easter: date specials as [sprite, phrase, menu name, course, seconds] rows
export const menu = { lunch: [], dinner: [] };
// TODO easter: claw plushies, same shape as KINDS in arcade/claw.js
export const plushies = [];
// TODO easter: recipes, same shape as cook/recipes.js RECIPES rows
export const recipes = [];
// TODO easter: greetings[mood][MM-DD or ''] lines, keys under holiday.easter.*
export const greetings = () => ({});
// TODO easter: the drawer's ask line, set once holidays.json gives easter an outing
export const askLine = null;
// TODO easter: real copy for the Settings > Dates row
export const row = (t) => [t('holiday.easter.title', 'Lorem ipsum'), t('holiday.easter.desc', 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.')];
