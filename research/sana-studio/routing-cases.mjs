export const routingCases = [
  ['answer', ['Спасибо за помощь!', 'Көмегіңе рақмет!', 'Thanks for your help!']],
  [
    'answer',
    [
      'Кто написал роман Война и мир?',
      'Соғыс және бейбітшілік романын кім жазды?',
      'Who wrote War and Peace?',
    ],
  ],
  ['solve', ['Реши 4x+8=0.', '4x+8=0 теңдеуін шеш.', 'Solve 4x+8=0.']],
  ['solve', ['Сколько будет 15% от 240?', '240 санының 15 пайызы қанша?', 'What is 15% of 240?']],
  ['identity', ['Кто тебя создал?', 'Сені кім жасады?', 'Who created you?']],
  [
    'identity',
    ['Расскажи про Akadil ALish.', 'Akadil ALish туралы айтып бер.', 'Tell me about Akadil ALish.'],
  ],
  [
    'course_search',
    [
      'Найди в нашем курсе урок по логарифмам.',
      'Біздің курстан логарифмдер туралы сабақты тап.',
      'Find a lesson about logarithms in our course.',
    ],
  ],
  [
    'course_search',
    [
      'Какое наше видео посмотреть, чтобы понять тригонометрию?',
      'Тригонометрияны түсіну үшін біздің қай бейнесабағымызды көру керек?',
      'Which of our videos should I watch to understand trigonometry?',
    ],
  ],
  [
    'diagnostic',
    [
      'Проверь мои знания серией тестовых вопросов.',
      'Тест сұрақтары арқылы білімімді тексер.',
      'Assess my knowledge with a series of test questions.',
    ],
  ],
  [
    'diagnostic',
    [
      'Хочу пройти тест по дробям.',
      'Бөлшектер бойынша тест тапсырғым келеді.',
      'I want to take a test on fractions.',
    ],
  ],
  [
    'plan',
    [
      'Составь индивидуальный учебный план.',
      'Жеке оқу жоспарын жаса.',
      'Create a personalized study plan.',
    ],
  ],
  [
    'plan',
    [
      'Что мне повторять на этой неделе по результатам моих ответов?',
      'Жауаптарымның нәтижесіне қарай осы аптада нені қайталауым керек?',
      'Based on my answers, what should I study this week?',
    ],
  ],
  [
    'interactive',
    [
      'Хочу увидеть, как скорость влияет на расстояние при постоянном времени.',
      'Уақыт тұрақты болғанда жылдамдық қашықтыққа қалай әсер ететінін көрсет.',
      'Show how speed changes distance when time stays constant.',
    ],
  ],
  [
    'interactive',
    [
      'Не понимаю, почему половина и две четверти равны. Покажи наглядно.',
      'Неге бір жарты мен екі ширек тең екенін көрнекі түрде көрсет.',
      'Show visually why one half and two quarters are equal.',
    ],
  ],
].flatMap(([expected, prompts], group) =>
  prompts.map((question, index) => ({
    id: `${group}-${['ru', 'kk', 'en'][index]}`,
    lang: ['ru', 'kk', 'en'][index],
    expected,
    question,
  })),
);
