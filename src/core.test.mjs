import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, layout, article } from './core.mjs';

const date = '2026-01-01';
const { items } = normalize({ title: 'Weekly', items: [
  { id: 'a', title: 'Opening', content_text: 'One\nTwo', date_published: date,
    _edition: { date, section: 'News', context: 'Notes' },
    url: 'https://example.org/a', attachments: [{ mime_type: 'audio/mpeg', url: 'https://example.org/a.mp3' }] },
  { id: 'b', title: 'Later', date_published: '2026-01-01T12:00:00Z', _edition: { date, section: 'Review' } },
  { id: 'c', title: 'Update', date_published: '2026-01-02', url: 'javascript:void(0)' },
] }, 'weekly');

test('timeline sorts by time without changing publisher order', () => {
  const timeline = layout(items);
  assert.deepEqual(timeline.sections.flatMap(s => s.items), [items[2], items[1], items[0]]);
  const issue = layout(items, { mode: 'edition' });
  assert.equal(issue.date, date);
  assert.deepEqual(issue.sections.map(s => s.key), ['News', 'Review']);
  assert.deepEqual(issue.sections.flatMap(s => s.items), items.slice(0, 2));
  assert.deepEqual(layout(items, { query: 'OPEN' }).sections[0].items, [items[0]]);
});

test('article blocks survive a JSON round trip and omit unsupported links', () => {
  const result = article(JSON.parse(JSON.stringify(items[0])));
  assert.deepEqual(result.blocks.map(b => b.type), ['audio', 'paragraph', 'paragraph', 'context', 'source']);
  assert.equal(article(items[2]).blocks.length, 0);
});
