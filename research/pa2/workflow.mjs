import { buildPlan } from '../sana-studio/server/learning.mjs';
export async function planFor(ledger, learner, catalog) {
  const session = {
    state: {attempts:ledger.attempts(learner)},
    save() {} // This isolated PoC does not persist or publish plans.
  };
  return buildPlan(session, catalog, {}, undefined);
}
