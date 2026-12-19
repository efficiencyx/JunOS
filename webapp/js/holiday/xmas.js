export const menu = {
  lunch: [
    ['cocoa', 'a spiced hot chocolate', 'Spiced hot chocolate', 'Something to sip', 35],
    ['toastie', 'a turkey and cranberry toastie', 'Turkey and cranberry toastie', 'From the kitchen', 110],
  ],
  dinner: [
    ['duck', 'roast duck with orange', "Roast duck a l'orange", 'The main affair', 220],
    ['mulled', 'a mug of mulled wine', 'Mulled wine', 'By the glass', 35],
    ['pudding', 'gingerbread pudding', 'Gingerbread pudding', 'A sweet ending', 80],
  ],
};

export const plushies = [
  { name: 'reindeer', label: (t) => t('holiday.xmas.reindeer', 'a little reindeer'), col: '#b87b4b', alt: '#f6dfc4', ears: 'reindeer' },
  { name: 'snowman', label: (t) => t('holiday.xmas.snowman', 'a snowman'), col: '#f4f8ff', alt: '#e2eaf6', ears: 'snowman' },
];

// [key, title, level, asks, his tasks, hers], same rows as cook/recipes.js
export const recipes = [
  ['gingerbread', (t) => t('holiday.xmas.gingerbread', 'Gingerbread cookies'), 1, ['towel'],
    [['rollGinger'], ['shapeGinger'], ['drawIcing', 'bakeCookies']],
    [['heatOven'], ['bakeCookies', 'shapeGinger', 'heatOven'], ['plate', 'drawIcing']]],
  ['roast', (t) => t('holiday.xmas.roast', 'Roast chicken'), 2, ['salt', 'lid'],
    [['sliceOnion'], ['sliceCarrot'], ['pourBroth', 'roastBird'], ['drawGlaze', 'roastBird']],
    [['heatOven'], ['roastBird', 'sliceOnion', 'sliceCarrot'], ['plate', 'drawGlaze']]],
  ['yulelog', (t) => t('holiday.xmas.yulelog', 'Yule log'), 3, ['towel', 'pepper'],
    [['crackEggs'], ['pourMilk'], ['rollSponge', 'bakeSponge'], ['drawGanache', 'plate']],
    [['whiskBatter', 'crackEggs', 'pourMilk'], ['bakeSponge', 'whiskBatter'], ['plate', 'rollSponge']]],
];

// greetings[tier][MM-DD], '' is any day of the season. same register
// as EMPTY_LINES in app/greetings.js, {f_playerName} in happy only
export const greetings = (t) => ({
  happy: {
    '': [t('holiday.xmas.happy.0', 'the lights are up downtown. you are taking me, {f_playerName}'),
      t('holiday.xmas.happy.1', 'it is cold out. come here and be warm with me')],
    '12-25': [t('holiday.xmas.happy.25', 'merry christmas, {f_playerName}. you are my favourite present')],
    '01-01': [t('holiday.xmas.happy.ny', 'happy new year. same as last year, you and me')],
  },
  neutral: {
    '': [t('holiday.xmas.neutral.0', 'everyone is acting festive. it is a little contagious'),
      t('holiday.xmas.neutral.1', 'they put a giant tree up in the square. it is not ugly')],
    '12-25': [t('holiday.xmas.neutral.25', 'merry christmas. did you eat something good?')],
    '01-01': [t('holiday.xmas.neutral.ny', 'new year. any resolutions you will break by friday?')],
  },
  upset: {
    '': [t('holiday.xmas.upset.0', 'everyone else is cheerful. good for them'),
      t('holiday.xmas.upset.1', 'do not think a bit of tinsel fixes anything')],
    '12-25': [t('holiday.xmas.upset.25', 'merry christmas, i suppose. you actually showed up')],
    '01-01': [t('holiday.xmas.upset.ny', 'new year. try being better in this one')],
  },
  nervous: {
    '': [t('holiday.xmas.nervous.0', 'the holidays make everything feel louder'),
      t('holiday.xmas.nervous.1', 'is it strange that the lights make me a little sad?')],
    '12-25': [t('holiday.xmas.nervous.25', 'merry christmas. i was not sure you would come by today')],
    '01-01': [t('holiday.xmas.nervous.ny', 'a whole new year. stay in this one with me?')],
  },
  scared: {
    '': [t('holiday.xmas.scared.0', 'everyone has somewhere to be this month. do you?'),
      t('holiday.xmas.scared.1', 'please do not spend the holidays somewhere else')],
    '12-25': [t('holiday.xmas.scared.25', 'you came on christmas. you actually came')],
    '01-01': [t('holiday.xmas.scared.ny', 'new year. please do not leave in this one')],
  },
});

// goes to her as his chat line, so english like ASK_LINES in app/main.js
export const askLine = "Wanna go to the Christmas market? They've got an ice rink.";

export const row = (t) => [t('holiday.xmas.title', 'Christmas market'),
  t('holiday.xmas.desc', 'Skate the rink together, then swap gifts under the tree. Only until January 6.')];
