import { EventLedger } from './event-ledger.mjs';
import { catalog, links, web, telegram } from './fixture.mjs';
import { planFor } from './workflow.mjs';
const ledger = new EventLedger(links, catalog.questions);
const first = {eventId:'attempt-1',questionId:'f1',correct:0};
ledger.accept(web, first);
const retry = ledger.accept(web, first);
ledger.accept(telegram, {eventId:'attempt-2',questionId:'g1',correct:1});
console.log(JSON.stringify({fixture:'synthetic', retry, attempts:ledger.attempts('learner-a'),
  plan:await planFor(ledger,'learner-a',catalog)}, null, 2));
