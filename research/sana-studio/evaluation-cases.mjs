export const solvingCases = [
  {
    topic: 'fraction',
    expected: '17/12',
    prompts: {
      ru: 'Вычисли 3/4 + 2/3. Дай точную дробь.',
      kk: '3/4 + 2/3 мәнін есепте. Жауапты жай бөлшекпен бер.',
      en: 'Calculate 3/4 + 2/3. Give an exact fraction.',
    },
  },
  {
    topic: 'quadratic',
    expected: '{2, 3}',
    prompts: {
      ru: 'Реши уравнение x² - 5x + 6 = 0.',
      kk: 'x² - 5x + 6 = 0 теңдеуін шеш.',
      en: 'Solve x² - 5x + 6 = 0.',
    },
  },
  {
    topic: 'geometry',
    expected: '13',
    prompts: {
      ru: 'Катеты прямоугольного треугольника 5 и 12. Найди гипотенузу.',
      kk: 'Тікбұрышты үшбұрыштың катеттері 5 және 12. Гипотенузасын тап.',
      en: 'A right triangle has legs 5 and 12. Find its hypotenuse.',
    },
  },
  {
    topic: 'derivative',
    expected: '3*x**2 - 4',
    prompts: {
      ru: 'Найди производную x^3 - 4x.',
      kk: 'x^3 - 4x функциясының туындысын тап.',
      en: 'Differentiate x^3 - 4x.',
    },
  },
  {
    topic: 'percentage',
    expected: '25',
    prompts: {
      ru: 'Цена выросла с 800 до 1000 тенге. На сколько процентов?',
      kk: 'Баға 800 теңгеден 1000 теңгеге өсті. Қанша пайызға өсті?',
      en: 'A price increased from 800 to 1000. What is the percentage increase?',
    },
  },
  {
    topic: 'units',
    expected: '200',
    prompts: {
      ru: 'Автомобиль едет 72 км/ч. Сколько метров он проедет за 10 секунд?',
      kk: 'Көлік 72 км/сағ жылдамдықпен жүріп келеді. 10 секундта неше метр жүреді?',
      en: 'A car travels at 72 km/h. How many metres does it travel in 10 seconds?',
    },
  },
];

export const interactiveCases = [
  {
    kind: 'circle',
    prompts: {
      ru: 'Не понимаю, как радиус влияет на площадь круга.',
      kk: 'Радиус өзгерсе, дөңгелектің ауданы қалай өзгеретінін түсінбеймін.',
      en: 'I do not understand how the radius changes the area of a circle.',
    },
  },
  {
    kind: 'fraction',
    prompts: {
      ru: 'Не понимаю дроби, объясни части одного целого.',
      kk: 'Бөлшектерді түсінбеймін, бір бүтіннің бөліктерін түсіндір.',
      en: 'Help me understand fractions as parts of one whole.',
    },
  },
  {
    kind: 'linear',
    prompts: {
      ru: 'Как коэффициент a меняет наклон прямой y=ax+b? Хочу разобраться.',
      kk: 'y=ax+b түзуінің көлбеулігі a коэффициентіне қалай тәуелді?',
      en: 'Help me understand how a changes the slope of y=ax+b.',
    },
  },
  {
    kind: 'quadratic',
    prompts: {
      ru: 'Как коэффициенты меняют график параболы? Не понимаю.',
      kk: 'Коэффициенттер параболаның графигін қалай өзгертетінін түсінбеймін.',
      en: 'I do not understand how coefficients change a parabola.',
    },
  },
  {
    kind: 'probability',
    prompts: {
      ru: 'Объясни наглядно, как число благоприятных исходов меняет вероятность.',
      kk: 'Қолайлы нәтижелер саны ықтималдықты қалай өзгертетінін көрсет.',
      en: 'Show how the number of favorable outcomes changes probability.',
    },
  },
  {
    kind: 'motion',
    prompts: {
      ru: 'Не понимаю связь скорости, времени и расстояния при постоянной скорости.',
      kk: 'Тұрақты жылдамдық кезіндегі жылдамдық, уақыт және қашықтықтың байланысын түсінбеймін.',
      en: 'I do not understand the relation between speed, time and distance at constant speed.',
    },
  },
];
