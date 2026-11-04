import test from 'node:test';
import assert from 'node:assert/strict';
import { answerWithAI } from '../server/chat.js';
import { getBusiness } from '../server/catalog.js';

test('optional AI uses supplied business facts and returns provider text', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'Please call Lovelyresorts for the latest quote.' } }] }) };
  };
  const result = await answerWithAI(getBusiness('lovelyresorts'), 'Can you recommend a hut?', 'test-key-not-a-credential');
  assert.match(result,/Lovelyresorts/);
  assert.equal(request.url,'https://api.openai.com/v1/chat/completions');
  assert.equal(request.body.messages.length,2);
  assert.equal(request.body.messages[1].content,'Can you recommend a hut?');
  assert.match(request.body.messages[0].content,/never invent availability/i);
  assert.match(request.body.messages[0].content,/Pahalgam/);
  assert.equal(request.body.model,'gpt-4.1-mini');
});

test('optional AI reports provider errors and empty answers for guided fallback', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async () => ({ ok: false, status: 401 });
  await assert.rejects(answerWithAI(getBusiness('lovelyresorts'),'Hello','test-key'),/401/);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ choices: [] }) });
  await assert.rejects(answerWithAI(getBusiness('lovelyresorts'),'Hello','test-key'),/no answer/);
});
