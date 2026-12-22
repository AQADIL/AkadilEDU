export const catalog = {
  lessons: [
    {id:'fractions', courseId:'fixture', title:'Fractions', course:'Synthetic maths'},
    {id:'functions', courseId:'fixture', title:'Functions', course:'Synthetic maths'}
  ],
  questions: [
    {id:'f1', lessonId:'fractions'}, {id:'f2', lessonId:'fractions'},
    {id:'g1', lessonId:'functions'}
  ]
};
// These identities and outcomes are synthetic fixtures, not production credentials.
export const links = [['web:alice','learner-a'], ['telegram:alice-tg','learner-a'],
  ['web:bob','learner-b']];
export const web = {channel:'web',subject:'alice'};
export const telegram = {channel:'telegram',subject:'alice-tg'};
