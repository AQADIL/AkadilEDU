import test from 'node:test';
import assert from 'node:assert/strict';
import { fileError, MAX_SIZE, MAX_FILES } from './files.js';
import { messages } from './i18n.js';
test('rejects executable and SVG attachments', () => {
  for (const type of ['image/svg+xml', 'text/html', 'application/javascript', ''])
    assert.equal(fileError({ type, size: 20 }, 0), 'type');
});
test('bounds size and count before creating previews', () => {
  assert.equal(fileError({ type: 'image/png', size: MAX_SIZE }, 0), null);
  assert.equal(fileError({ type: 'image/png', size: MAX_SIZE + 1 }, 0), 'size');
  assert.equal(fileError({ type: 'image/png', size: 0 }, 0), 'size');
  assert.equal(fileError({ type: 'image/png', size: 30 }, MAX_FILES), 'limit');
});
test('all languages expose the same complete message structure', () => {
  const paths = (value) =>
    Object.entries(value).flatMap(([key, item]) =>
      typeof item === 'object' ? paths(item).map((x) => `${key}.${x}`) : [key],
    );
  for (const language of ['kk', 'en'])
    assert.deepEqual(paths(messages[language]).sort(), paths(messages.ru).sort());
});
