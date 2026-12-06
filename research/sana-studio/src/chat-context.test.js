import test from 'node:test';
import assert from 'node:assert/strict';
import { conversationContext } from './chat.js';
import { validateMessages } from '../server/chat.mjs';

const text = (value) => ({ type: 'text', text: value });
const photo = { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/' } };
const turn = (id, content = [text('Question')]) => ({
  id,
  content,
  answer: 'Answer',
  status: 'complete',
});

test('repeated interactives retain concise context instead of overflowing with executable HTML', () => {
  const turns = Array.from({ length: 8 }, (_, index) => ({
    ...turn(index),
    answer: '',
    meta: {
      activity: {
        kind: 'circle',
        values: [index + 1],
        title: 'Circle',
        html: '<script>'.repeat(5000),
      },
    },
  }));
  const history = conversationContext(turns, [text('Why?')]);
  assert.equal(history.length, 16);
  assert.equal(JSON.stringify(history).includes('<script>'), false);
  assert.equal(JSON.stringify(history).includes('circle'), true);
  validateMessages([...history, { role: 'user', content: [text('Why?')] }]);
});

test('keeps prior photo for a follow-up and reserves image slots for new uploads', () => {
  const previous = [turn(1, [text('Photo'), photo, photo])];
  assert.equal(conversationContext(previous, [text('Explain')])[0].content.length, 3);
  const current = Array.from({ length: 5 }, () => photo);
  const history = conversationContext(previous, current);
  assert.equal(history[0].content.length, 1);
  validateMessages([...history, { role: 'user', content: current }]);
});

test('bounds long conversations, excludes retries and pending turns, and rejects oversized current text', () => {
  const turns = Array.from({ length: 30 }, (_, index) => turn(index, [text('Q'.repeat(1000))]));
  const current = [text('N'.repeat(5000))];
  const history = conversationContext(
    [...turns, { ...turn('pending'), status: 'pending' }],
    current,
    29,
  );
  assert.ok(history.length <= 18);
  validateMessages([...history, { role: 'user', content: current }]);
  assert.throws(() => conversationContext([], [text('x'.repeat(14001))]), /context/);
});
