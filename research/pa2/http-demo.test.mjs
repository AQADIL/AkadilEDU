import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createFixtureService } from './http-demo.mjs';

test('synthetic Web and Telegram requests share deduplicated progress', async () => {
  const server = createFixtureService();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const send = async (token, event) => {
      const response = await fetch(base + '/learning/events', {
        method:'POST', headers:{authorization:`Bearer ${token}`,
          'content-type':'application/json'}, body:JSON.stringify(event)
      });
      return [response.status, await response.json()];
    };
    const plan = async token => {
      const response = await fetch(base + '/learning/plan',
        {headers:{authorization:`Bearer ${token}`}});
      return [response.status, await response.json()];
    };
    const wrong = {eventId:'http-1',questionId:'f1',answer:'3'};
    assert.deepEqual(await send('fixture-web-alice', wrong), [200,{duplicate:false}]);
    assert.deepEqual(await send('fixture-web-alice', wrong), [200,{duplicate:true}]);
    assert.deepEqual(await send('fixture-telegram-alice',
      {eventId:'http-2',questionId:'g1',answer:'x'}), [200,{duplicate:false}]);
    const [status, shared] = await plan('fixture-telegram-alice');
    assert.equal(status, 200);
    assert.equal(shared.observedAnswers, 2);
    assert.equal(shared.topics[0].lessonId, 'fractions');
    assert.deepEqual((await plan('fixture-web-alice'))[1], shared);
    assert.equal((await plan('fixture-web-bob'))[1].observedAnswers, 0);
    assert.equal((await plan('bad-token'))[0], 401);
    assert.equal((await send('fixture-web-alice',
      {eventId:'http-1',questionId:'f1',answer:'2'}))[0], 400);
  } finally {
    await new Promise((resolve,reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
