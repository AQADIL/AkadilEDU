import test from 'node:test';
import assert from 'node:assert/strict';
import { EventLedger } from './event-ledger.mjs';
import { catalog, links, web, telegram } from './fixture.mjs';
import { planFor } from './workflow.mjs';
const make = () => new EventLedger(links, catalog.questions);
const event = {eventId:'a1',questionId:'f1',correct:0};
test('retry counts once', () => {
  const ledger=make();
  assert.equal(ledger.accept(web,event).duplicate,false);
  assert.equal(ledger.accept(web,event).duplicate,true);
  assert.equal(ledger.attempts('learner-a').length,1);
});
test('linked channels contribute to the same learner', () => {
  const ledger=make();
  ledger.accept(web,event);
  ledger.accept(telegram,{eventId:'a2',questionId:'g1',correct:1});
  assert.deepEqual(ledger.attempts('learner-a').map(e=>e.channel),['web','telegram']);
});
test('conflicting reuse of event ID is rejected', () => {
  const ledger=make(); ledger.accept(web,event);
  assert.throws(()=>ledger.accept(web,{...event,correct:1}),/event_conflict/);
  assert.throws(()=>ledger.accept(telegram,event),/event_conflict/);
});
test('other learners do not see the same attempts', () => {
  const ledger=make(); ledger.accept(web,event);
  assert.equal(ledger.attempts('learner-b').length,0);
});
test('missing and unlinked principals are rejected', () => {
  assert.throws(()=>make().accept(null,event),/unauthenticated/);
  assert.throws(()=>make().accept({channel:'web',subject:'unknown'},event),/unlinked/);
});
test('client cannot select a learner or supply unknown questions', () => {
  assert.throws(()=>make().accept(web,{...event,learner:'learner-b'}),/invalid_event/);
  assert.throws(()=>make().accept(web,{...event,questionId:'missing'}),/unknown_question/);
});
test('invalid outcomes and IDs are rejected', () => {
  assert.throws(()=>make().accept(web,{...event,correct:2}),/invalid_event/);
  assert.throws(()=>make().accept(web,{...event,eventId:'../x'}),/invalid_event/);
});
test('returned records cannot mutate the ledger', () => {
  const ledger=make(); ledger.accept(web,event);
  ledger.attempts('learner-a')[0].correct=1;
  assert.equal(ledger.attempts('learner-a')[0].correct,0);
});
test('real Sana planner consumes deduplicated attempts', async () => {
  const ledger=make(); ledger.accept(web,event); ledger.accept(web,event);
  ledger.accept(telegram,{eventId:'a2',questionId:'g1',correct:1});
  const plan=await planFor(ledger,'learner-a',catalog);
  assert.equal(plan.observedAnswers,2);
  assert.equal(plan.topics[0].lessonId,'fractions');
  assert.equal(plan.topics[0].wrong,1);
  assert.equal(plan.modelStatus,'unavailable');
});
