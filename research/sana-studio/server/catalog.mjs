import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const values = (value) => (Array.isArray(value) ? value : Object.values(value || {}));
export const plain = (value, lang = 'kk') =>
  typeof value === 'string'
    ? value
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : value && typeof value === 'object'
      ? plain(value[lang] || value.kk || value.ru || value.en, lang)
      : '';
export function videoId(url) {
  if (typeof url !== 'string') return null;
  return (
    url.match(/(?:v=|youtu\.be\/|live\/|embed\/)([\w-]{11})(?:[?&#/]|$)/)?.[1] ||
    (/^[\w-]{11}$/.test(url) ? url : null)
  );
}
export function loadCatalog(env) {
  const raw =
    env.SANA_COURSES_FILE && existsSync(env.SANA_COURSES_FILE)
      ? JSON.parse(readFileSync(env.SANA_COURSES_FILE, 'utf8').replace(/^\uFEFF/, ''))
      : {};
  const courses = [],
    lessons = [],
    questions = [];
  for (const [courseId, course] of Object.entries(raw)) {
    courses.push({
      id: courseId,
      title: plain(course.title),
      description: plain(course.description),
    });
    for (const [moduleId, module] of Object.entries(course.modules || {})) {
      for (const [id, lesson] of Object.entries(module.lessons || {})) {
        const item = {
          id,
          courseId,
          moduleId,
          title: plain(lesson.title),
          module: plain(module.title),
          course: plain(course.title),
          description: plain(lesson.description),
          videoId: videoId(lesson.videoUrl),
          durationSeconds: Math.max(0, Number(lesson.duration) || 0) * 60,
          order: Number(lesson.order) || 0,
          segments: [],
          chapters: [],
        };
        const transcriptPath =
          env.SANA_TRANSCRIPTS_DIR && item.videoId
            ? path.join(env.SANA_TRANSCRIPTS_DIR, `${item.videoId}.json`)
            : '';
        if (transcriptPath && existsSync(transcriptPath)) {
          const transcript = JSON.parse(readFileSync(transcriptPath, 'utf8'));
          if (['kk', 'ru', 'en'].includes(transcript.language))
            item.segments = values(transcript.segments)
              .filter(
                (part) =>
                  (transcript.source !== 'local_asr' || part.reviewed === true) &&
                  typeof part.text === 'string' &&
                  Number.isFinite(part.start) &&
                  Number.isFinite(part.duration) &&
                  part.start >= 0 &&
                  part.duration > 0,
              )
              .map((part) => ({
                text: plain(part.text),
                start: part.start,
                end: part.start + part.duration,
                generated: Boolean(transcript.generated),
              }));
        }
        const metadataPath =
          env.SANA_METADATA_DIR && item.videoId
            ? path.join(env.SANA_METADATA_DIR, `${item.videoId}.json`)
            : '';
        if (metadataPath && existsSync(metadataPath)) {
          const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'));
          if (Number.isFinite(metadata.duration)) item.durationSeconds = metadata.duration;
          item.chapters = values(metadata.chapters)
            .filter(
              (chapter) =>
                Number.isFinite(chapter.start_time) &&
                chapter.start_time >= 0 &&
                typeof chapter.title === 'string',
            )
            .map((chapter) => ({
              text: plain(chapter.title),
              start: chapter.start_time,
              end: chapter.end_time,
              chapter: true,
            }));
        }
        for (const question of values(lesson.quiz?.questions)) {
          if (
            !question ||
            typeof question.id !== 'string' ||
            !Array.isArray(question.options) ||
            !Number.isInteger(question.correct) ||
            question.correct < 0 ||
            question.correct >= question.options.length
          )
            continue;
          const text = plain(question.text),
            options = question.options.map((option) => plain(option));
          if (
            !text ||
            options.some((option) => !option) ||
            options.length < 2 ||
            options.length > 8 ||
            question.imageUrl ||
            question.image
          )
            continue;
          questions.push({
            id: question.id,
            lessonId: id,
            text,
            options,
            correct: question.correct,
            explanation: plain(question.explanation),
          });
        }
        lessons.push(item);
      }
    }
  }
  return { courses, lessons, questions };
}
const stopwords = new Set(
  'найди найти наших нашем курс курсе курсов урок уроке видео фрагмент объясни пожалуйста тема теме видеоның курсында сабақ сабақта курсынан туралы find search course courses lesson lessons video fragment please explain the our where this about'.split(
    ' ',
  ),
);
function tokens(text) {
  return (
    plain(text)
      .toLocaleLowerCase()
      .normalize('NFKC')
      .match(/[\p{L}\p{N}]{3,}/gu)
      ?.filter((token) => !stopwords.has(token)) || []
  );
}
function relevance(query, text) {
  const source = tokens(text);
  return [...new Set(tokens(query))].reduce(
    (score, token) =>
      score +
      (source.includes(token)
        ? 3
        : token.length >= 5 &&
            source.some((word) => word.startsWith(token.slice(0, -1)) || token.startsWith(word))
          ? 1
          : 0),
    0,
  );
}
export function searchCatalog(catalog, query, limit = 5) {
  const hits = [];
  for (const lesson of catalog.lessons) {
    const lessonScore = relevance(query, `${lesson.title} ${lesson.module}`);
    const related = catalog.questions
      .filter((question) => question.lessonId === lesson.id)
      .map((question) => ({ question, score: relevance(query, question.text) }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);
    if (lessonScore || related[0]?.score)
      hits.push({
        lesson,
        start: null,
        end: null,
        kind: 'lesson',
        text: `${lesson.title}. ${related
          .slice(0, 2)
          .map((row) => row.question.text)
          .join(' ')}`,
        score: lessonScore * 4 + (related[0]?.score || 0),
      });
    for (const chapter of lesson.chapters) {
      const score = relevance(query, chapter.text);
      if (score) hits.push({ lesson, ...chapter, kind: 'chapter', score: score * 3 + lessonScore });
    }
    for (let index = 0; index < lesson.segments.length; index += 4) {
      const group = lesson.segments.slice(index, index + 6),
        text = group.map((segment) => segment.text).join(' '),
        score = relevance(query, text);
      if (score)
        hits.push({
          lesson,
          text,
          start: group[0].start,
          end: group.at(-1).end,
          kind: 'transcript',
          score: score * 3 + lessonScore,
          generated: group.some((part) => part.generated),
        });
    }
  }
  const ranked = hits.sort((a, b) => b.score - a.score),
    selected = [];
  for (const hit of ranked) {
    if (hit.score < ranked[0].score * 0.5) continue;
    if (
      selected.some(
        (item) =>
          item.lesson.id === hit.lesson.id &&
          (item.start === null || hit.start === null || Math.abs(item.start - hit.start) < 60),
      )
    )
      continue;
    selected.push(hit);
    if (selected.length === limit) break;
  }
  return selected;
}
export function publicSource(hit, env) {
  const lesson = hit.lesson;
  let href = null;
  if (env.SANA_COURSE_ORIGIN) {
    const target = new URL(
      `/courses/${encodeURIComponent(lesson.courseId)}`,
      env.SANA_COURSE_ORIGIN,
    );
    if (!['https:', 'http:'].includes(target.protocol)) throw new Error('unavailable');
    target.searchParams.set('lesson', lesson.id);
    if (hit.start !== null && Number.isFinite(hit.start))
      target.searchParams.set('t', String(Math.floor(hit.start)));
    href = target.href;
  }
  return {
    id: `${lesson.id}:${hit.start ?? 'lesson'}`,
    lessonId: lesson.id,
    title: lesson.title,
    course: lesson.course,
    excerpt: hit.text.slice(0, 500),
    start: hit.start,
    end: hit.end,
    kind: hit.kind,
    generated: Boolean(hit.generated),
    href,
    durationSeconds: lesson.durationSeconds,
  };
}
export function catalogSummary(catalog, env = {}) {
  return {
    courses: catalog.courses.map((course) => ({
      ...course,
      href: env.SANA_COURSE_ORIGIN
        ? new URL(`/courses/${encodeURIComponent(course.id)}`, env.SANA_COURSE_ORIGIN).href
        : null,
      lessons: catalog.lessons.filter((lesson) => lesson.courseId === course.id).length,
    })),
    lessons: catalog.lessons.length,
    questions: catalog.questions.length,
    videos: catalog.lessons.filter((lesson) => lesson.videoId).length,
    captionedVideos: catalog.lessons.filter((lesson) => lesson.segments.length).length,
    chapteredVideos: catalog.lessons.filter((lesson) => lesson.chapters.length).length,
  };
}
