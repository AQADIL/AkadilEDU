import { createServer } from 'node:http';
import { EventLedger } from './event-ledger.mjs';
import { catalog, links } from './fixture.mjs';
import { planFor } from './workflow.mjs';

// Synthetic identities and answer key exercise the HTTP boundary only.
const fixtureTokens = new Map([
  ['fixture-web-alice', {channel:'web', subject:'alice'}],
  ['fixture-telegram-alice', {channel:'telegram', subject:'alice-tg'}],
  ['fixture-web-bob', {channel:'web', subject:'bob'}]
]);
const answerKey = new Map([['f1', '2'], ['g1', 'x']]);

export function createFixtureService() {
  const ledger = new EventLedger(links, catalog.questions);
  const server = createServer(async (req, res) => {
    const reply = (status, value) => {
      res.writeHead(status, {'content-type':'application/json'});
      res.end(JSON.stringify(value));
    };
    try {
      const principal = fixtureTokens.get(req.headers.authorization?.replace(/^Bearer /, ''));
      if (!principal) return reply(401, {error:'unauthenticated'});
      const learner = ledger.links.get(`${principal.channel}:${principal.subject}`);
      if (!learner) return reply(403, {error:'unlinked'});
      if (req.method === 'POST' && req.url === '/learning/events') {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) return reply(413, {error:'too_large'});
        }
        const input = JSON.parse(body);
        if (!input || Object.keys(input).some(k => !['eventId','questionId','answer'].includes(k)) ||
            typeof input.answer !== 'string' || !answerKey.has(input.questionId)) {
          return reply(400, {error:'invalid_answer'});
        }
        const result = ledger.accept(principal, {
          eventId:input.eventId, questionId:input.questionId,
          correct:Number(input.answer === answerKey.get(input.questionId))
        });
        return reply(200, result);
      }
      if (req.method === 'GET' && req.url === '/learning/plan') {
        const plan = await planFor(ledger, learner, catalog);
        return reply(200, {observedAnswers:plan.observedAnswers,
          topics:plan.topics.map(t => ({lessonId:t.lessonId,status:t.status}))});
      }
      return reply(404, {error:'not_found'});
    } catch (error) {
      return reply(400, {error:error.message === 'event_conflict' ? 'event_conflict' : 'bad_request'});
    }
  });
  return server;
}
