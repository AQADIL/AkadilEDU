import ActivityPreview from './ActivityPreview';
import { ArrowUpRight, Check, Play } from 'lucide-react';
import ChatResponse from './ChatResponse';

export function timecode(seconds) {
  const value = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(value / 60);
  return minutes >= 60
    ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
    : `${minutes}:${String(value % 60).padStart(2, '0')}`;
}

export function Sources({ sources, t }) {
  if (!sources) return null;
  if (!sources.length) return <p className="learning-caption">{t.noCourseMatch}</p>;
  return (
    <section className="course-sources" aria-label={t.sources}>
      <h3>{t.sources}</h3>
      <p className="learning-caption">
        {sources.some((source) => Number.isFinite(source.start))
          ? t.foundFragments
          : t.foundLessons}
      </p>
      {sources.map((source, index) => (
        <a
          className="course-source"
          key={source.id}
          href={source.href || undefined}
          target="_blank"
          rel="noreferrer"
        >
          <span className="source-number">{index + 1}</span>
          <span className="source-copy">
            <strong>{source.title}</strong>
            <small>{source.course}</small>
            <span className="source-detail">
              <Play size={13} />
              {Number.isFinite(source.start)
                ? `${timecode(source.start)} – ${timecode(source.end ?? source.start)}`
                : t.openLesson}
            </span>
            {source.generated && <small>{t.autoTranscript}</small>}
          </span>
          <ArrowUpRight size={17} />
        </a>
      ))}
    </section>
  );
}

export function StudyPlan({ plan, t, heading = true, onPractice, disabled }) {
  if (!plan) return null;
  return (
    <section className="study-plan" aria-label={t.plan}>
      {heading && <h3>{t.plan}</h3>}
      <p className="learning-caption">{t.planBasis.replace('{count}', plan.observedAnswers)}</p>
      <ol>
        {plan.topics.map((topic) => (
          <li key={topic.lessonId}>
            <a href={topic.source.href || undefined} target="_blank" rel="noreferrer">
              <strong>{topic.title}</strong>
              <ArrowUpRight size={16} />
            </a>
            <p>{t.topicStatus[topic.status]}</p>
            {onPractice && (
              <button
                className="text-button plan-practice"
                disabled={disabled}
                onClick={() => onPractice(topic)}
              >
                <Play size={13} />
                {t.practiceNow}
              </button>
            )}
            {topic.attempts > 0 && (
              <small>
                {t.attemptSummary
                  .replace('{wrong}', topic.wrong)
                  .replace('{total}', topic.attempts)}
              </small>
            )}
          </li>
        ))}
      </ol>
      <p className="learning-caption">{t.planLimit}</p>
    </section>
  );
}

export default function LearningTools({ meta, t, disabled, onAnswer, onPractice }) {
  if (!meta) return null;
  const question = meta.diagnostic;
  const calculation = meta.calculation;
  const calculatedExpression =
    calculation &&
    {
      solve: `${calculation.input} = 0 \\quad ${calculation.variable} \\in ${calculation.latex}`,
      differentiate: `\\frac{d}{d${calculation.variable}}\\left(${calculation.input}\\right) = ${calculation.latex}`,
      integrate: `\\int \\left(${calculation.input}\\right) d${calculation.variable} = ${calculation.latex} + C`,
      evaluate: `${calculation.input} = ${calculation.latex}`,
      simplify: `${calculation.input} = ${calculation.latex}`,
    }[calculation.operation];
  return (
    <>
      {meta.calculation && (
        <section className="answer-feedback">
          <strong>{t.calculation}</strong>
          {calculation.steps?.length ? (
            <ol className="calculation-steps">
              {calculation.steps.map((step, index) => (
                <li key={index}>
                  <span>{t.mathSteps[step.label]}</span>
                  <ChatResponse text={`$$${step.latex}$$`} />
                </li>
              ))}
            </ol>
          ) : (
            <ChatResponse text={`$$${calculatedExpression}$$`} />
          )}
        </section>
      )}
      {meta.activity && <ActivityPreview activity={meta.activity} t={t} />}
      {meta.identity && (
        <p>
          {t.identityAnswer
            .replace('{name}', meta.identity.name)
            .replaceAll('{product}', meta.identity.product)
            .replace('{creator}', meta.identity.creator)
            .replace('{score}', meta.identity.score)
            .replace('{maximum}', meta.identity.maximum)}
        </p>
      )}
      {meta.feedback && (
        <section className={`answer-feedback ${meta.feedback.correct ? 'correct' : ''}`}>
          <strong>
            {meta.feedback.correct && <Check size={17} />}
            {meta.feedback.correct ? t.correct : t.reviewAnswer}
          </strong>
          {!meta.feedback.correct && (
            <ChatResponse text={`${t.expected}: ${meta.feedback.expected}`} />
          )}
          {meta.feedback.explanation && <ChatResponse text={meta.feedback.explanation} />}
        </section>
      )}
      {question && (
        <section className="diagnostic" aria-label={t.diagnostic}>
          <div className="diagnostic-heading">
            <span>{t.diagnostic}</span>
            <span>
              {question.position} / {question.total}
            </span>
          </div>
          <small>{question.lesson}</small>
          <div className="diagnostic-question">
            <ChatResponse text={question.text} />
          </div>
          <div className="diagnostic-options">
            {question.options.map((option, choice) => (
              <button key={choice} disabled={disabled} onClick={() => onAnswer(question, choice)}>
                <span className="option-number">{choice + 1}</span>
                <div className="option-content">
                  <ChatResponse text={option} />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
      <StudyPlan plan={meta.plan} t={t} onPractice={onPractice} disabled={disabled} />
      <Sources sources={meta.sources} t={t} />
    </>
  );
}
