// TODO valentine: date specials as [sprite, phrase, menu name, course, seconds] rows
export const menu = { lunch: [], dinner: [] };
// TODO valentine: claw plushies, same shape as KINDS in arcade/claw.js
export const plushies = [];
// TODO valentine: recipes, same shape as cook/recipes.js RECIPES rows
export const recipes = [];
// TODO valentine: greetings[mood][MM-DD or ''] lines, keys under holiday.valentine.*
export const greetings = () => ({});
// TODO valentine: the drawer's ask line, set once holidays.json gives valentine an outing
export const askLine = null;
// TODO valentine: real copy for the Settings > Dates row
export const row = (t) => [t('holiday.valentine.title', 'Lorem ipsum'), t('holiday.valentine.desc', 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.')];
