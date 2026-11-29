import test from 'node:test';
import assert from 'node:assert/strict';
import { processChat, completeChat } from '../server/chat.js';
import { createStore } from '../server/store.js';
import { createApp, configFromEnv } from '../server/app.js';
import { handleWhatsAppMessage } from '../server/whatsapp.js';
import { notifyOwner, smtpConfigured, formatOwnerNotice } from '../server/notify.js';
import { pricing } from '../server/sunriseai.js';
import { simulateSunrise } from '../scripts/simulate-sunriseai.js';

const CONTACTS = { ownerEmail: 'sunrisesolution93@gmail.com', calendlyUrl: 'https://calendly.com/sunrisesolution93/30min', ownerPhone: '' };

function conversation(store, { senderPhone = '919876543210', contacts = CONTACTS, source } = {}) {
  let sessionId;
  return message => {
    const result = store.transaction(() => processChat(store, {
      businessId: 'sunriseai', sessionId, message, source: source || 'whatsapp', senderPhone,
    }, { profile: 'sunriseai', contacts }));
    sessionId = result.sessionId;
    return result;
  };
}

function rupees(text) {
  return text.match(/₹[\d,]+/g);
}

test('SunriseAI profile is opt-in and lovelyresorts stays the default', () => {
  const defaults = configFromEnv({});
  assert.equal(defaults.profile, 'lovelyresorts');
  assert.equal(defaults.waBusinessId, 'lovelyresorts');
  assert.equal(defaults.ownerEmail, 'sunrisesolution93@gmail.com');
  assert.equal(defaults.calendlyUrl, 'https://calendly.com/sunrisesolution93/30min');
  const aliased = configFromEnv({ PHONE_NUMBER_ID: '42', VERIFY_TOKEN: 'alias', APP_SECRET: 'alias-secret', WHATSAPP_VERIFY_TOKEN: 'canonical', WHATSAPP_BUSINESS_ID: 'dal-houseboat' });
  assert.equal(aliased.waPhoneId, '42');
  assert.equal(aliased.waVerify, 'canonical');
  assert.equal(aliased.waSecret, 'alias-secret');
  assert.equal(aliased.waBusinessId, 'dal-houseboat');
  const sunrise = configFromEnv({ BOT_PROFILE: 'SunriseAI', WHATSAPP_BUSINESS_ID: 'lovelyresorts' });
  assert.equal(sunrise.profile, 'sunriseai');
  assert.equal(sunrise.waBusinessId, 'sunriseai');
  assert.throws(() => configFromEnv({ BOT_PROFILE: 'hotel' }), /BOT_PROFILE/);
});

test('guided SunriseAI enquiry states only the published WhatsApp price and saves once', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store);
  const welcome = send('');
  assert.equal(welcome.stage, 'service');
  assert.ok(welcome.quickReplies.includes('WhatsApp enquiry bot'));
  assert.ok(welcome.quickReplies.includes('Talk to Masroof'));
  assert.match(welcome.messages[0].text, /PhD in Big Data/);
  assert.match(welcome.messages[0].text, /15\+ years/);
  assert.equal(send('1').stage, 'business');
  assert.equal(send('Coaching institute or tuition centre').stage, 'need');
  const priced = send('Parents keep asking about demo classes on WhatsApp. I want those enquiries collected.');
  assert.equal(priced.stage, 'offer');
  assert.equal(priced.messages[0].text.includes(pricing.whatsappDesk), true);
  assert.deepEqual(rupees(priced.messages[0].text), ['₹4,999', '₹2,499']);
  assert.match(priced.messages[0].text, /Meta\/WhatsApp conversation fees are billed separately/);
  assert.match(priced.messages[0].text, /first monthly fee is waived/);
  assert.match(priced.messages[0].text, /https:\/\/calendly\.com\/sunrisesolution93\/30min/);
  assert.doesNotMatch(priced.messages[0].text, /testimonial|10,000|98%/i);
  assert.equal(store.listBookings().length, 0);
  const saved = send('Save my enquiry');
  assert.equal(saved.stage, 'done');
  assert.match(saved.booking.id, /^SA-[A-Z0-9]{8}$/);
  assert.equal(saved.booking.status, 'enquiry');
  assert.equal(saved.booking.service, 'WhatsApp enquiry bot');
  assert.equal(saved.booking.businessType, 'Coaching institute or tuition centre');
  assert.equal(saved.booking.phone, '+919876543210');
  assert.match(saved.booking.need, /demo classes/);
  assert.equal(saved.ownerNotice.kind, 'enquiry');
  assert.equal(saved.ownerNotice.leadPhone, '+919876543210');
  assert.match(saved.ownerNotice.transcript.map(item => item.text).join('\n'), /demo classes/);
  assert.match(saved.messages[0].text, /not a confirmed project/);
  assert.equal(send('Save my enquiry').stage, 'done');
  assert.equal(store.listBookings().length, 1);
});

test('websites, voice, automation and other services get a custom quote and no invented price', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  for (const choice of ['3', '4', '5', '6']) {
    const send = conversation(store);
    send('Hi');
    assert.equal(send(choice).stage, 'business');
    assert.equal(send('1').stage, 'need');
    const priced = send('We need help answering the same customer questions every day.');
    assert.equal(priced.stage, 'offer');
    assert.equal(priced.messages[0].text.includes('₹'), false);
    assert.match(priced.messages[0].text, /custom quote/i);
    assert.match(priced.messages[0].text, /will not invent one/);
  }
});

test('a hotel WhatsApp enquiry repeats the published package and does not add another fee', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store);
  send('WhatsApp enquiry bot');
  send('2');
  const priced = send('Guests message us about houseboat stays and we reply too slowly.');
  assert.equal(priced.stage, 'offer');
  assert.deepEqual(rupees(priced.messages[0].text), ['₹4,999', '₹2,499']);
  assert.match(priced.messages[0].text, /confirm the scope on the free strategy call/);
});

test('human, Masroof, call me, talk to someone, and the menu stop the flow and do not invent a phone', t => {
  const phrases = ['human', 'I need Masroof', 'please call me', 'talk to someone', 'Talk to Masroof'];
  for (const phrase of phrases) {
    const store = createStore(':memory:');
    const send = conversation(store);
    send('Hi');
    send('1');
    const stopped = send(phrase);
    assert.equal(stopped.stage, 'handover', phrase);
    assert.equal(stopped.ownerNotice.kind, 'handover', phrase);
    assert.match(stopped.messages[0].text, /stopped the automated questions/);
    assert.match(stopped.messages[0].text, /sunrisesolution93@gmail.com/);
    assert.match(stopped.messages[0].text, /calendly\.com\/sunrisesolution93\/30min/);
    assert.doesNotMatch(stopped.messages[0].text, /Phone:/);
    assert.equal(store.listBookings().length, 1);
    assert.equal(store.listBookings()[0].status, 'handover');
    const again = send('1');
    assert.equal(again.stage, 'handover');
    assert.equal(again.ownerNotice, undefined);
    assert.equal(store.listBookings().length, 1);
    store.close();
  }
});

test('a configured owner phone is shared, and human-like copy does not stop a real description', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store, { contacts: { ...CONTACTS, ownerPhone: '+91 98765 00000' } });
  const stopped = send('talk to a human');
  assert.match(stopped.messages[0].text, /Phone: \+91 98765 00000/);
  const restarted = send('Start again');
  assert.equal(restarted.stage, 'service');
  assert.notEqual(restarted.sessionId, stopped.sessionId);
  send('4');
  send('Clinic');
  const described = send('We want a human-like reply for parents asking about demo classes.');
  assert.equal(described.stage, 'offer');
  assert.equal(described.ownerNotice, undefined);
});

test('price and founder questions stay on the current step and do not invent proof', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store);
  const price = send('How much does it cost?');
  assert.equal(price.stage, 'service');
  assert.deepEqual(rupees(price.messages[0].text), ['₹4,999', '₹2,499']);
  assert.match(price.messages[0].text, /custom quote/i);
  const founder = send('Who is the founder?');
  assert.equal(founder.stage, 'service');
  assert.match(founder.messages[0].text, /PhD in Big Data and Data Science/);
  assert.doesNotMatch(founder.messages[0].text, /testimonial|Hours saved|10,000|98%/i);
  assert.equal(send('99').stage, 'service');
  send('1');
  send('Other');
  assert.equal(send('brief').stage, 'need');
});

test('SunriseAI is hidden on the lovelyresorts profile and cannot borrow another session', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  assert.throws(() => processChat(store, { businessId: 'sunriseai', message: 'hi' }), /valid business/);
  assert.throws(() => processChat(store, { businessId: 'lovelyresorts', message: 'hi' }, { profile: 'sunriseai' }), /valid business/);
  const lovely = processChat(store, { businessId: 'lovelyresorts', message: '' });
  assert.match(lovely.messages[0].text, /Lovelyresorts/);
  assert.doesNotMatch(lovely.messages[0].text, /SunriseAI|Masroof/);
  assert.throws(() => processChat(store, { businessId: 'sunriseai', sessionId: lovely.sessionId, message: 'hi' }, { profile: 'sunriseai' }), /another business/);
});

test('optional SunriseAI answers are grounded and refuse placeholder proof', async t => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let system;
  globalThis.fetch = async (_url, options) => {
    system = JSON.parse(options.body).messages[0].content;
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'Forecasting is part of the data and machine learning work.' } }] }) };
  };
  const result = { unanswered: true, followUp: 'Which service should we talk about?', messages: [{ text: 'fallback' }] };
  await completeChat(result, { aiKey: 'test-key', aiModel: 'gpt-4.1-mini', waBusinessId: 'sunriseai' }, { question: 'Do you do forecasting?', businessId: 'sunriseai' });
  assert.match(result.messages[0].text, /Forecasting is part of the data and machine learning work/);
  assert.match(result.messages[0].text, /Which service should we talk about/);
  assert.match(system, /₹4,999 one-time setup \+ ₹2,499\/month/);
  assert.match(system, /sample statistics/);
  assert.match(system, /Never state those/);
  assert.match(system, /sunrisesolution93@gmail.com/);
  assert.match(system, /n8n/);
  assert.match(system, /FastAPI/);
  assert.doesNotMatch(system, /Sample testimonial|Hours saved|10,000/);
  assert.equal(result.unanswered, undefined);
});

test('owner notification is skipped, sent, or reported without losing the enquiry', async t => {
  const notice = { kind: 'enquiry', leadPhone: '+919876543210', source: 'whatsapp', enquiryId: 'SA-TEST1234', answers: { service: 'WhatsApp enquiry bot', businessType: 'Coaching institute or tuition centre', need: 'Demo class questions' }, transcript: [{ role: 'customer', text: 'Demo class questions' }] };
  const skipped = await notifyOwner({}, notice, {});
  assert.deepEqual(skipped, { email: 'skipped', whatsapp: 'skipped' });
  assert.equal(smtpConfigured({}), false);
  const emails = [];
  const sent = await notifyOwner(
    { smtpHost: 'smtp.example.com', smtpPort: '587', smtpUser: 'desk@example.com', notifyEmail: 'sunrisesolution93@gmail.com', ownerWhatsApp: '+91 90000 00099', waToken: 'token', waPhoneId: '12345', waVersion: 'v23.0' },
    notice,
    { sendMail: async (_config, message) => emails.push(message), sendWhatsApp: async (to, body) => emails.push({ to, body }) },
  );
  assert.deepEqual(sent, { email: 'sent', whatsapp: 'sent' });
  assert.match(emails[0].subject, /enquiry/i);
  assert.match(emails[0].text, /\+919876543210/);
  assert.match(emails[0].text, /Demo class questions/);
  assert.equal(emails[1].to, '919000000099');
  const failed = await notifyOwner(
    { smtpHost: 'smtp.example.com', smtpPort: '587', notifyEmail: 'sunrisesolution93@gmail.com', ownerWhatsApp: '919000000099', waToken: 'token', waPhoneId: '12345', waVersion: 'v23.0' },
    notice,
    { sendMail: async () => { throw new Error('smtp down'); }, sendWhatsApp: async () => { throw new Error('meta down'); } },
  );
  assert.deepEqual(failed, { email: 'failed', whatsapp: 'failed' });
  assert.match(formatOwnerNotice(notice), /Lead WhatsApp: \+919876543210/);
});

test('WhatsApp handover notifies once and a failed customer send can retry', async t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const emails = [];
  const delivered = [];
  const config = {
    profile: 'sunriseai', waBusinessId: 'sunriseai', waToken: 'token', waPhoneId: '12345678', waVersion: 'v23.0', waVerify: 'v', waSecret: 's',
    smtpHost: 'smtp.example.com', smtpPort: '587', notifyEmail: 'sunrisesolution93@gmail.com', ownerWhatsApp: '919000000099',
  };
  const incoming = { id: 'handover-1', from: '919876543210', text: 'call me', supported: true };
  const sendMail = async (_config, message) => emails.push(message);
  const send = async (to, body) => {
    delivered.push({ to, body });
    if (to === incoming.from && delivered.filter(item => item.to === incoming.from).length === 1) throw new Error('temporary failure');
  };
  await assert.rejects(handleWhatsAppMessage(store, incoming, config, send, { sendMail }), /temporary failure/);
  assert.equal(emails.length, 1);
  assert.match(emails[0].text, /\+919876543210/);
  assert.equal(delivered.filter(item => item.to === '919000000099').length, 1);
  assert.equal(store.listBookings().length, 1);
  assert.equal(store.getEvent(incoming.id).sent, false);
  await handleWhatsAppMessage(store, incoming, config, send, { sendMail });
  assert.equal(emails.length, 1);
  assert.equal(store.getEvent(incoming.id).sent, true);
  assert.equal(store.listBookings().length, 1);
  assert.equal(delivered.filter(item => item.to === '919000000099').length, 1);
  assert.equal(delivered.filter(item => item.to === incoming.from).length, 2);
  assert.match(delivered.findLast(item => item.to === incoming.from).body, /has been notified/);
});

test('a lovelyresorts WhatsApp reply does not alert the SunriseAI owner', async t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const sent = [];
  const config = { profile: 'lovelyresorts', waBusinessId: 'lovelyresorts', waToken: 'token', waPhoneId: '12345678', waVersion: 'v23.0', ownerWhatsApp: '919000000099' };
  await handleWhatsAppMessage(store, { id: 'stay-1', from: '919876543210', text: 'Request a booking', supported: true }, config, async (...args) => sent.push(args));
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], '919876543210');
  assert.match(sent[0][1], /Pahalgam or Daksum/);
});

test('HTTP sunrise profile serves the desk, saves an enquiry, and survives a mail failure', async t => {
  const store = createStore(':memory:');
  const emails = [];
  const config = { ...configFromEnv({}), profile: 'sunriseai', waBusinessId: 'sunriseai', smtpHost: 'smtp.example.com', smtpPort: '587', notifyEmail: 'sunrisesolution93@gmail.com' };
  const server = createApp({ store, config, sendMail: async () => { throw new Error('smtp down'); } });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  t.after(async () => { await new Promise(resolve => server.close(resolve)); store.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const health = await (await fetch(`${base}/api/health`)).json();
  assert.equal(health.profile, 'sunriseai');
  assert.equal(health.demo, false);
  assert.equal(health.notifications.email, true);
  const { businesses } = await (await fetch(`${base}/api/businesses`)).json();
  assert.deepEqual(businesses.map(business => business.id), ['sunriseai']);
  assert.equal(businesses[0].offerings[0].price, null);
  assert.match(businesses[0].offerings[0].priceLabel, /₹4,999/);
  let sessionId;
  async function say(message) {
    const response = await fetch(`${base}/api/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ businessId: 'sunriseai', sessionId, message }) });
    const body = await response.json();
    assert.equal(response.status, 200);
    sessionId = body.sessionId;
    return body;
  }
  assert.equal((await say('')).stage, 'service');
  assert.equal((await say('Website')).stage, 'business');
  assert.equal((await say('Clinic')).stage, 'need');
  const offer = await say('Patients ask the same appointment questions after hours.');
  assert.equal(offer.stage, 'offer');
  assert.equal(offer.messages[0].text.includes('₹'), false);
  const saved = await say('Save my enquiry');
  assert.equal(saved.stage, 'done');
  assert.equal(saved.notification.email, 'failed');
  assert.match(saved.messages.at(-1).text, /could not send the automatic notification/);
  assert.equal(store.listBookings().length, 1);
  assert.equal(emails.length, 0);
});

test('simulated WhatsApp conversation completes and notifies the owner', async () => {
  const { transcript, bookings } = await simulateSunrise();
  assert.match(transcript, /₹4,999 one-time setup \+ ₹2,499\/month/);
  assert.match(transcript, /first monthly fee is waived/);
  assert.match(transcript, /stopped the automated questions/);
  assert.match(transcript, /\+919000000001/);
  assert.match(transcript, /sunrisesolution93@gmail.com/);
  assert.equal(bookings.length, 2);
  assert.equal(bookings.filter(booking => booking.status === 'enquiry').length, 1);
  assert.equal(bookings.filter(booking => booking.status === 'handover').length, 1);
});
