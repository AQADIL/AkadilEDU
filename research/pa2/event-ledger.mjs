// Trusted adapters authenticate the principal and grade answers before calling this PoC.
export class EventLedger {
  #events = new Map();
  constructor(links, questions) {
    this.links = new Map(links);
    this.questions = new Map(questions.map(q => [q.id, q]));
  }
  accept(principal, event) {
    if (!principal || !['web', 'telegram'].includes(principal.channel) ||
        typeof principal.subject !== 'string') throw new Error('unauthenticated');
    const learner = this.links.get(`${principal.channel}:${principal.subject}`);
    if (!learner) throw new Error('unlinked');
    if (!event || Object.keys(event).some(k => !['eventId','questionId','correct'].includes(k)) ||
        typeof event.eventId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(event.eventId) ||
        ![0, 1].includes(event.correct)) throw new Error('invalid_event');
    const question = this.questions.get(event.questionId);
    if (!question) throw new Error('unknown_question');
    const record = {eventId:event.eventId, learner, channel:principal.channel,
      questionId:question.id, lessonId:question.lessonId, correct:event.correct};
    const prior = this.#events.get(event.eventId);
    if (prior) {
      if (JSON.stringify(prior) !== JSON.stringify(record)) throw new Error('event_conflict');
      return {duplicate:true};
    }
    this.#events.set(event.eventId, record);
    return {duplicate:false};
  }
  attempts(learner) {
    return [...this.#events.values()].filter(e => e.learner === learner)
      .map(e => ({...e}));
  }
}
