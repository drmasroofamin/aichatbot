import test from 'node:test';
import assert from 'node:assert/strict';
import { processChat, validDate, todayInKashmir } from '../server/chat.js';
import { createStore } from '../server/store.js';

const today = '2026-11-04';
function conversation(store, businessId = 'lovelyresorts') {
  let sessionId;
  return message => {
    const result = store.transaction(() => processChat(store, { businessId, sessionId, message }, { today }));
    sessionId = result.sessionId;
    return result;
  };
}
function prepareEnquiry(send) {
  assert.equal(send('Request a booking').stage, 'location');
  assert.equal(send('Daksum').stage, 'offering');
  assert.equal(send('Private hut').stage, 'startDate');
  assert.equal(send('2026-12-01').stage, 'endDate');
  assert.equal(send('2026-12-04').stage, 'guests');
  assert.equal(send('4').stage, 'name');
  assert.equal(send('Aamir Khan').stage, 'phone');
  return send('+91 98765 43210');
}

test('Lovelyresorts full enquiry requires consent and creates one persistent request', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store);
  const summary = prepareEnquiry(send);
  assert.equal(summary.stage, 'confirm');
  assert.match(summary.messages[0].text, /Daksum/);
  assert.match(summary.messages[0].text, /Quote on request/);
  assert.doesNotMatch(summary.messages[0].text, /₹|confirmed reservation/i);
  assert.equal(store.listBookings().length, 0);
  const saved = send('Yes, save enquiry');
  assert.equal(saved.stage, 'done');
  assert.equal(saved.booking.businessName, 'Lovelyresorts');
  assert.equal(saved.booking.location, 'Daksum');
  assert.equal(saved.booking.offeringName, 'Private hut');
  assert.equal(saved.booking.phone, '+919876543210');
  assert.equal(saved.booking.guests, 4);
  assert.equal(saved.booking.status, 'enquiry');
  assert.match(saved.messages[0].text, /not a confirmed booking/);
  assert.equal(store.listBookings().length, 1);
  assert.equal(send('Yes, save enquiry').stage, 'done');
  assert.equal(store.listBookings().length, 1);
});

test('cancel abandons current flow and new enquiry can be submitted independently', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store);
  const before = prepareEnquiry(send);
  const cancel = send('Cancel');
  assert.equal(cancel.stage, 'idle');
  assert.notEqual(cancel.sessionId, before.sessionId);
  assert.equal(store.getSession(before.sessionId), null);
  assert.equal(store.listBookings().length, 0);
  prepareEnquiry(send); send('Yes, save enquiry');
  send('Start a new enquiry'); prepareEnquiry(send); send('Yes, save enquiry');
  assert.equal(store.listBookings().length, 2);
});

test('strict date validation rejects impossible, malformed, past and distant dates', () => {
  for (const value of ['2026-02-30','2026-11-03','2026-13-01','2026-11-31','04/11/2026','2029-01-01','not-a-date']) assert.equal(validDate(value,today),false,value);
  for (const value of ['2026-11-04','2027-01-01','2028-02-29']) assert.equal(validDate(value,today),true,value);
  assert.equal(todayInKashmir(new Date('2026-11-04T20:00:00Z')), '2026-11-05');
});

test('invalid stay dates and guest counts retain their stages', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store); send('Request a booking'); send('Pahalgam'); send('1');
  assert.equal(send('2026-02-30').stage,'startDate');
  send('2026-12-01');
  for (const value of ['2026-12-01','2026-11-30','2027-02-01']) assert.equal(send(value).stage,'endDate');
  send('2026-12-03');
  for (const value of ['0','13','-1','2 people']) assert.equal(send(value).stage,'guests');
  assert.equal(send('2').stage,'name');
  assert.equal(send('A').stage,'name');
  send('Sara');
  assert.equal(send('not a phone').stage,'phone');
  assert.equal(send('+91 98765 43210').stage,'confirm');
});

test('business sessions cannot be replayed into another business', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const result = processChat(store,{businessId:'lovelyresorts',message:''});
  assert.throws(() => processChat(store,{businessId:'valley-travels',sessionId:result.sessionId,message:'book'}), /another business/);
  assert.throws(() => processChat(store,{businessId:'unknown',message:'book'}), /valid business/);
  assert.throws(() => processChat(store,{businessId:'lovelyresorts',message:null}), /must be text/);
  assert.throws(() => processChat(store,{businessId:'lovelyresorts',sessionId:{},message:'book'}), /Invalid chat session/);
});

test('Lovelyresorts FAQ answers never invent rates or availability', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store);
  const rates = send('What is the price?').messages[0].text;
  assert.match(rates,/Quote on request/);
  assert.doesNotMatch(rates,/₹|4,500|6,500/);
  assert.match(send('Is breakfast included?').messages[0].text,/need to be confirmed/);
  assert.match(send('Where are you located?').messages[0].text,/Pahalgam and Daksum/);
  assert.match(send('Can I call a human?').messages[0].text,/\+919596327355/);
  assert.match(send('Is a hut available?').messages[0].text,/needs to confirm availability/);
});

test('FAQ interrupts booking without losing selected location or stage', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store); send('Request a booking'); send('Daksum'); send('1');
  const faq = send('Can I get airport pickup?');
  assert.equal(faq.stage,'startDate');
  assert.match(faq.messages[0].text,/pickup arrangements/);
  assert.equal(send('2026-12-01').stage,'endDate');
});

test('travel sample skips check-out and limits guests to four', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store,'valley-travels');
  assert.equal(send('Request a booking').stage,'offering');
  assert.equal(send('Pahalgam day trip').stage,'startDate');
  assert.equal(send('2026-12-01').stage,'guests');
  assert.equal(send('5').stage,'guests');
  assert.equal(send('4').stage,'name');
});


test('Lovelyresorts accepts a destination directly from its first welcome', t => {
  const store = createStore(':memory:'); t.after(() => store.close());
  const send = conversation(store);
  const welcome = send('');
  assert.ok(welcome.quickReplies.includes('Pahalgam'));
  assert.ok(welcome.quickReplies.includes('Daksum'));
  const selected = send('Daksum');
  assert.equal(selected.stage,'offering');
  assert.equal(store.getSession(selected.sessionId).details.location,'Daksum');
});
