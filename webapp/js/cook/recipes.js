import { holidayContent } from '../core/holiday.js?v=1';

// what's cooking. his tasks go in order, hers start as soon as what
// they need is done, so either of you can end up waiting on the other

export const MINE = {
  sliceOnion: { kind: 'slice', food: 'onion', cuts: 5, label: (t) => t('cook.t.sliceOnion', 'Slice the onion') },
  sliceCarrot: { kind: 'slice', food: 'carrot', cuts: 6, label: (t) => t('cook.t.sliceCarrot', 'Slice the carrot') },
  sliceStrawberry: { kind: 'slice', food: 'strawberry', cuts: 3, label: (t) => t('cook.t.sliceStrawberry', 'Slice the strawberries') },
  sliceGuanciale: { kind: 'slice', food: 'guanciale', cuts: 6, label: (t) => t('cook.t.sliceGuanciale', 'Slice the guanciale') },
  sliceCucumber: { kind: 'slice', food: 'cucumber', cuts: 7, label: (t) => t('cook.t.sliceCucumber', 'Slice the cucumber') },
  sliceCabbage: { kind: 'slice', food: 'cabbage', cuts: 6, label: (t) => t('cook.t.sliceCabbage', 'Shred the cabbage') },
  sliceMushroom: { kind: 'slice', food: 'mushroom', cuts: 3, label: (t) => t('cook.t.sliceMushroom', 'Slice the mushrooms') },
  sliceTomato: { kind: 'slice', food: 'tomato', cuts: 4, label: (t) => t('cook.t.sliceTomato', 'Slice the tomato') },
  sliceLeek: { kind: 'slice', food: 'leek', cuts: 8, label: (t) => t('cook.t.sliceLeek', 'Chop the spring onion') },
  slicePork: { kind: 'slice', food: 'pork', cuts: 4, label: (t) => t('cook.t.slicePork', 'Slice the chashu') },
  crackEggs: { kind: 'crack', eggs: 2, label: (t) => t('cook.t.crackEggs', 'Crack the eggs') },
  pourMilk: { kind: 'pour', liquid: '#f4f1ea', label: (t) => t('cook.t.pourMilk', 'Pour the milk') },
  pourWater: { kind: 'pour', liquid: '#bcd8ec', label: (t) => t('cook.t.pourWater', 'Pour the water') },
  pourPastaWater: { kind: 'pour', liquid: '#e6dcc0', label: (t) => t('cook.t.pourPastaWater', 'A splash of pasta water') },
  pourBroth: { kind: 'pour', liquid: '#b8804a', label: (t) => t('cook.t.pourBroth', 'Pour the broth') },
  stirEggs: { kind: 'stir', food: '#f6d65a', secs: 7, label: (t) => t('cook.t.stirEggs', 'Scramble the eggs') },
  stirCurry: { kind: 'stir', food: '#a8641e', secs: 9, label: (t) => t('cook.t.stirCurry', 'Stir the curry') },
  stirSauce: { kind: 'stir', food: '#f2dc8a', secs: 8, cool: true, label: (t) => t('cook.t.stirSauce', 'Toss it off the heat') },
  flipOmelette: { kind: 'flip', food: '#f3d24c', shape: 'omelette', flips: 1, label: (t) => t('cook.t.flipOmelette', 'Flip the omelette') },
  flipPancakes: { kind: 'flip', food: '#f0cf8a', shape: 'pancake', flips: 3, label: (t) => t('cook.t.flipPancakes', 'Flip the pancakes') },
  flipCrepe: { kind: 'flip', food: '#f2dfa8', shape: 'crepe', flips: 2, label: (t) => t('cook.t.flipCrepe', 'Flip the crepes') },
  flipBurger: { kind: 'flip', food: '#c4655a', shape: 'patty', flips: 2, brown: '#6a3a22', label: (t) => t('cook.t.flipBurger', 'Flip the burgers') },
  flipOkonomiyaki: { kind: 'flip', food: '#e6cf98', shape: 'okonomiyaki', flips: 1, label: (t) => t('cook.t.flipOkonomiyaki', 'Flip the okonomiyaki') },
  drawKetchup: { kind: 'draw', path: 'heart', color: '#d0141e', at: 'plate', y: 0.07, size: 0.055, label: (t) => t('cook.t.drawKetchup', 'Ketchup heart on top') },
  drawChocolate: { kind: 'draw', path: 'zigzag', color: '#4a2414', at: 'plate', y: 0.035, size: 0.09, label: (t) => t('cook.t.drawChocolate', 'Drizzle the chocolate') },
  drawMayo: { kind: 'draw', path: 'lattice', color: '#f6f0dc', at: 'plate', y: 0.045, size: 0.09, label: (t) => t('cook.t.drawMayo', 'Mayo on top') },
  drawSauce: { kind: 'draw', path: 'spiral', color: '#c8301e', at: 'board', y: 0.012, size: 0.13, base: '#f0d9a8', label: (t) => t('cook.t.drawSauce', 'Spread the sauce') },
  rollDough: { kind: 'roll', size: 0.16, color: '#f0d9a8', label: (t) => t('cook.t.rollDough', 'Roll out the dough') },
  rollWrapper: { kind: 'roll', size: 0.09, color: '#f4e6c4', label: (t) => t('cook.t.rollWrapper', 'Roll the gyoza wrappers') },
  shapeOnigiri: { kind: 'shape', food: 'onigiri', count: 2, presses: 3, label: (t) => t('cook.t.shapeOnigiri', 'Shape the onigiri') },
  shapeGyoza: { kind: 'shape', food: 'gyoza', count: 3, presses: 2, label: (t) => t('cook.t.shapeGyoza', 'Pleat the gyoza') },
  shapePatty: { kind: 'shape', food: 'patty', count: 2, presses: 3, label: (t) => t('cook.t.shapePatty', 'Shape the patties') },
  rollGinger: { kind: 'roll', size: 0.14, color: '#b8743a', label: (t) => t('cook.t.rollGinger', 'Roll out the gingerbread') },
  shapeGinger: { kind: 'shape', food: 'gingerbread', count: 3, presses: 2, label: (t) => t('cook.t.shapeGinger', 'Cut out the cookies') },
  drawIcing: { kind: 'draw', path: 'zigzag', color: '#fbfaf4', at: 'plate', y: 0.03, size: 0.09, label: (t) => t('cook.t.drawIcing', 'Pipe the icing') },
  drawGlaze: { kind: 'draw', path: 'spiral', color: '#c8641e', at: 'plate', y: 0.09, size: 0.07, label: (t) => t('cook.t.drawGlaze', 'Brush on the glaze') },
  rollSponge: { kind: 'roll', size: 0.15, color: '#e9c48a', label: (t) => t('cook.t.rollSponge', 'Roll up the sponge') },
  drawGanache: { kind: 'draw', path: 'lattice', color: '#3a1c0c', at: 'plate', y: 0.085, size: 0.09, label: (t) => t('cook.t.drawGanache', 'Score the ganache bark') },
  fryTempura: { kind: 'fry', food: 'shrimp', pieces: 4, label: (t) => t('cook.t.fryTempura', 'Fry the tempura') },
  fryFries: { kind: 'fry', food: 'fries', pieces: 3, label: (t) => t('cook.t.fryFries', 'Fry the fries') },
  drainPasta: { kind: 'drain', food: '#efd98c', label: (t) => t('cook.t.drainPasta', 'Drain the pasta') },
  drainNoodles: { kind: 'drain', food: '#f0dc90', label: (t) => t('cook.t.drainNoodles', 'Drain the noodles') },
};

export const HERS = {
  cookRice: { secs: 14, at: 'pot', food: '#f6f4ee', label: (t) => t('cook.h.cookRice', 'Cooking the rice') },
  boilWater: { secs: 10, at: 'pot', food: '#bcd8ec', label: (t) => t('cook.h.boilWater', 'Boiling the water') },
  cookPasta: { secs: 12, at: 'pot', food: '#efd98c', label: (t) => t('cook.h.cookPasta', 'Cooking the pasta') },
  heatOil: { secs: 8, at: 'pot', food: '#e8c050', label: (t) => t('cook.h.heatOil', 'Heating the oil') },
  simmerBroth: { secs: 12, at: 'pot', food: '#b8804a', label: (t) => t('cook.h.simmerBroth', 'Simmering the broth') },
  cookNoodles: { secs: 9, at: 'pot', food: '#f0dc90', label: (t) => t('cook.h.cookNoodles', 'Cooking the noodles') },
  friedRice: { secs: 9, at: 'pan', food: '#d8582e', label: (t) => t('cook.h.friedRice', 'Frying the rice') },
  brownMeat: { secs: 10, at: 'pan', food: '#7a4422', label: (t) => t('cook.h.brownMeat', 'Browning the meat') },
  crispGuanciale: { secs: 8, at: 'pan', food: '#c4705a', label: (t) => t('cook.h.crispGuanciale', 'Crisping the guanciale') },
  grillSalmon: { secs: 10, at: 'pan', food: '#f08a6a', label: (t) => t('cook.h.grillSalmon', 'Grilling the salmon') },
  fryGyoza: { secs: 9, at: 'pan', food: '#e0b070', label: (t) => t('cook.h.fryGyoza', 'Frying the gyoza') },
  bakePizza: { secs: 10, at: 'pan', food: '#e0a050', label: (t) => t('cook.h.bakePizza', 'Baking the pizza') },
  toastBuns: { secs: 6, at: 'pan', food: '#d89a50', label: (t) => t('cook.h.toastBuns', 'Toasting the buns') },
  heatPan: { secs: 6, at: 'pan', food: null, label: (t) => t('cook.h.heatPan', 'Heating the pan') },
  whiskBatter: { secs: 8, at: 'bowl', food: '#f0dca0', label: (t) => t('cook.h.whiskBatter', 'Whisking the batter') },
  mixFilling: { secs: 8, at: 'bowl', food: '#c8a090', label: (t) => t('cook.h.mixFilling', 'Mixing the filling') },
  grateCheese: { secs: 7, at: 'bowl', food: '#f2e2a0', label: (t) => t('cook.h.grateCheese', 'Grating the cheese') },
  heatOven: { secs: 6, at: 'pan', food: null, label: (t) => t('cook.h.heatOven', 'Heating the oven') },
  bakeCookies: { secs: 10, at: 'pan', food: '#b8743a', label: (t) => t('cook.h.bakeCookies', 'Baking the cookies') },
  roastBird: { secs: 14, at: 'pan', food: '#c07a3a', label: (t) => t('cook.h.roastBird', 'Roasting the chicken') },
  bakeSponge: { secs: 10, at: 'pan', food: '#e9c48a', label: (t) => t('cook.h.bakeSponge', 'Baking the sponge') },
  plate: { secs: 5, at: 'plate', food: null, label: (t) => t('cook.h.plate', 'Plating up') },
};

export const ASKS = {
  salt: (t) => t('cook.ask.salt', 'Pass me the salt?'),
  pepper: (t) => t('cook.ask.pepper', 'Pepper, quick.'),
  soy: (t) => t('cook.ask.soy', 'Hand me the soy sauce.'),
  lid: (t) => t('cook.ask.lid', 'Lid! The lid!'),
  towel: (t) => t('cook.ask.towel', 'Towel, please.'),
  oil: (t) => t('cook.ask.oil', 'Pass the oil?'),
};

export const LEVELS = [null, (t) => t('cook.easy', 'Easy'), (t) => t('cook.medium', 'Medium'), (t) => t('cook.hard', 'Hard')];

const R = (key, title, level, asks, me, her) => ({ key, name: title((k, en) => en).toLowerCase(), title, level, asks, me, her });

export const RECIPES = [
  R('curry', (t) => t('cook.curry', 'Curry rice'), 1, ['lid'],
    [['sliceOnion'], ['sliceCarrot'], ['pourWater'], ['stirCurry', 'brownMeat']],
    [['cookRice'], ['brownMeat', 'sliceOnion'], ['plate', 'stirCurry']]),
  R('pancakes', (t) => t('cook.pancakes', 'Pancakes'), 1, ['towel'],
    [['crackEggs'], ['pourMilk'], ['sliceStrawberry'], ['flipPancakes', 'whiskBatter', 'heatPan']],
    [['heatPan'], ['whiskBatter', 'crackEggs', 'pourMilk'], ['plate', 'flipPancakes']]),
  R('onigiri', (t) => t('cook.onigiri', 'Onigiri'), 1, ['salt'],
    [['sliceCucumber'], ['pourWater'], ['shapeOnigiri', 'cookRice', 'grillSalmon']],
    [['cookRice'], ['grillSalmon'], ['plate', 'shapeOnigiri']]),
  R('omurice', (t) => t('cook.omurice', 'Omurice'), 2, ['salt'],
    [['sliceOnion'], ['crackEggs'], ['stirEggs'], ['flipOmelette', 'friedRice'], ['drawKetchup', 'plate']],
    [['cookRice'], ['friedRice', 'cookRice', 'sliceOnion'], ['plate', 'flipOmelette']]),
  R('carbonara', (t) => t('cook.carbonara', 'Carbonara'), 2, ['pepper'],
    [['sliceGuanciale'], ['crackEggs'], ['pourPastaWater', 'cookPasta'], ['drainPasta'], ['stirSauce', 'crispGuanciale']],
    [['boilWater'], ['crispGuanciale', 'sliceGuanciale'], ['cookPasta', 'boilWater'], ['plate', 'stirSauce']]),
  R('ramen', (t) => t('cook.ramen', 'Ramen'), 2, ['soy'],
    [['sliceLeek'], ['slicePork'], ['drainNoodles', 'cookNoodles'], ['pourBroth']],
    [['simmerBroth'], ['cookNoodles', 'simmerBroth'], ['plate', 'pourBroth']]),
  R('crepes', (t) => t('cook.crepes', 'Crepes'), 2, ['towel'],
    [['crackEggs'], ['pourMilk'], ['flipCrepe', 'whiskBatter', 'heatPan'], ['drawChocolate', 'plate']],
    [['heatPan'], ['whiskBatter', 'crackEggs', 'pourMilk'], ['plate', 'flipCrepe']]),
  R('burger', (t) => t('cook.burger', 'Burger and fries'), 2, ['salt', 'towel'],
    [['sliceTomato'], ['shapePatty'], ['flipBurger', 'heatPan'], ['fryFries', 'heatOil']],
    [['heatPan'], ['heatOil', 'flipBurger'], ['toastBuns', 'heatOil'], ['plate', 'fryFries', 'toastBuns']]),
  R('gyoza', (t) => t('cook.gyoza', 'Gyoza'), 3, ['lid', 'soy'],
    [['sliceCabbage'], ['rollWrapper'], ['shapeGyoza', 'mixFilling'], ['pourWater', 'fryGyoza']],
    [['mixFilling', 'sliceCabbage'], ['fryGyoza', 'shapeGyoza'], ['plate', 'pourWater']]),
  R('pizza', (t) => t('cook.pizza', 'Pizza'), 3, ['oil'],
    [['rollDough'], ['drawSauce'], ['sliceTomato'], ['sliceMushroom', 'grateCheese']],
    [['grateCheese'], ['bakePizza', 'drawSauce', 'sliceMushroom'], ['plate', 'bakePizza']]),
  R('tempura', (t) => t('cook.tempura', 'Tempura'), 3, ['towel', 'salt'],
    [['crackEggs'], ['pourWater'], ['sliceCarrot'], ['fryTempura', 'heatOil']],
    [['cookRice'], ['heatOil'], ['plate', 'fryTempura']]),
  R('okonomiyaki', (t) => t('cook.okonomiyaki', 'Okonomiyaki'), 3, ['oil', 'soy'],
    [['sliceCabbage'], ['crackEggs'], ['flipOkonomiyaki', 'whiskBatter', 'heatPan'], ['drawMayo', 'plate']],
    [['heatPan'], ['whiskBatter', 'sliceCabbage', 'crackEggs'], ['plate', 'flipOkonomiyaki']]),
];

export const seasonal = (rows) => rows.map((row) => R(...row));
export const menuRecipes = () => [...RECIPES, ...seasonal(holidayContent().recipes)];

const GRADES = [[0.92, 'S'], [0.8, 'A'], [0.65, 'B'], [0.45, 'C'], [0, 'D']];
export const grade = (scores) => {
  const mean = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  return GRADES.find(([min]) => mean >= min)[1];
};

export function kitchen(recipe) {
  const done = new Set();
  const bare = recipe.me.some(([id]) => MINE[id].kind === 'draw' && MINE[id].at === 'plate');
  const task = (defs) => ([id, ...needs]) => ({ id, needs, ...defs[id], t: 0 });
  const me = recipe.me.map(task(MINE));
  const her = recipe.her.map(task(HERS));
  const ready = (x) => x.needs.every(n => done.has(n));
  const open = (x) => !done.has(x.id);
  const hers = () => her.find(x => open(x) && ready(x)) || null;
  let next = 0;
  return {
    me, her, done, ready, hers, bare,
    mine: () => me[next] || null,
    // his task she's stuck on, null while she has something to do
    blocking: () => {
      if (hers()) return null;
      const need = her.filter(open).flatMap(x => x.needs);
      return me.find(x => open(x) && need.includes(x.id)) || null;
    },
    waitingOn: () => {
      const m = me[next];
      return m && !ready(m) ? her.find(x => open(x) && m.needs.includes(x.id)) || null : null;
    },
    tick(dt) {
      const h = hers();
      if (!h) return null;
      h.t += dt;
      if (h.t < h.secs) return null;
      done.add(h.id);
      return h;
    },
    finish() { done.add(me[next].id); next++; },
    over: () => !me.some(open) && !her.some(open),
  };
}
