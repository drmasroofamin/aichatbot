import { pathToFileURL } from 'node:url';
import { createStore } from '../server/store.js';
import { handleWhatsAppMessage } from '../server/whatsapp.js';

function present(body) {
  const marker = '\n\nReply with: ';
  const at = body.lastIndexOf(marker);
  if (at === -1) return body;
  return `${body.slice(0, at)}\n\nQuick replies: ${body.slice(at + marker.length)}`;
}

export async function simulateSunrise() {
  const store = createStore(':memory:');
  const emails = [];
  const outgoing = [];
  const config = {
    profile: 'sunriseai',
    waBusinessId: 'sunriseai',
    waToken: 'test-token',
    waPhoneId: '123456789',
    waVerify: 'verify-token',
    waSecret: 'test-secret',
    waVersion: 'v23.0',
    ownerPhone: '',
    ownerEmail: 'sunrisesolution93@gmail.com',
    ownerWhatsApp: '919000000099',
    calendlyUrl: 'https://calendly.com/sunrisesolution93/30min',
    smtpHost: 'smtp.example.com',
    smtpPort: '587',
    smtpUser: 'desk@example.com',
    smtpPass: 'not-a-real-password',
    notifyEmail: 'sunrisesolution93@gmail.com',
  };
  const send = async (to, body) => { outgoing.push({ to, body }); };
  const sendMail = async (_config, message) => { emails.push({ subject: message.subject, text: message.text }); };
  let sequence = 0;
  async function say(from, text) {
    await handleWhatsAppMessage(store, { id: `sim-${from}-${++sequence}`, from, text, supported: true }, config, send, { sendMail });
    return outgoing.filter(item => item.to === from).at(-1).body;
  }
  try {
    const lead = '919000000001';
    const lines = [];
    async function turn(text) {
      const body = await say(lead, text);
      lines.push(`Customer: ${text}`, '', 'Desk:', present(body), '');
      return body;
    }
    await turn('Hi');
    await turn('1');
    await turn('1');
    const priced = await turn('Parents keep asking about demo classes on WhatsApp. I want those enquiries collected.');
    if (!priced.includes('₹4,999 one-time setup + ₹2,499/month')) throw new Error('Published WhatsApp price was not stated');
    if (!priced.includes('first monthly fee is waived')) throw new Error('Guarantee was not stated');
    if (priced.includes('₹') && (priced.match(/₹[\d,]+/g) || []).some(amount => !['₹4,999', '₹2,499'].includes(amount))) throw new Error('An unpublished price was stated');
    const saved = await turn('Save my enquiry');
    if (!/SA-[A-Z0-9]{8}/.test(saved)) throw new Error('Enquiry was not saved');
    if (!saved.includes('not a confirmed project')) throw new Error('Saved reply did not say the project is unconfirmed');
    if (!saved.includes('has been notified')) throw new Error('Owner notification was not reported');

    const handoverLead = '919000000002';
    const handover = await say(handoverLead, 'Please call me');
    if (!handover.includes('stopped the automated questions')) throw new Error('Handover did not stop the menu');
    if (!handover.includes('sunrisesolution93@gmail.com')) throw new Error('Handover omitted the email');
    if (/^Phone:/m.test(handover)) throw new Error('Handover invented a phone number');
    lines.push('--- Second person asks for a human ---', '', `Customer: Please call me`, '', 'Desk:', present(handover), '');

    if (emails.length !== 2) throw new Error(`Expected 2 owner emails, got ${emails.length}`);
    if (!emails[0].text.includes('+919000000001') || !emails[0].text.includes('demo classes')) throw new Error('Enquiry email missed the lead or the need');
    if (!emails[1].text.includes('+919000000002')) throw new Error('Handover email missed the lead number');
    const ownerTexts = outgoing.filter(item => item.to === '919000000099').map(item => item.body);
    if (ownerTexts.length !== 2) throw new Error('Owner WhatsApp alerts were not sent');

    const transcript = [
      'SunriseAI simulated WhatsApp conversation',
      'Profile: sunriseai',
      'Lead: +919000000001',
      '',
      ...lines,
      '--- Owner email: saved enquiry ---',
      `Subject: ${emails[0].subject}`,
      emails[0].text,
      '',
      '--- Owner email: handover ---',
      `Subject: ${emails[1].subject}`,
      emails[1].text,
      '',
      '--- Owner WhatsApp (same text as the emails, sent to OWNER_WHATSAPP) ---',
      ownerTexts[0],
    ].join('\n');
    return { transcript, emails, bookings: store.listBookings() };
  } finally {
    store.close();
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (invokedDirectly) {
  const { transcript } = await simulateSunrise();
  console.log(transcript);
}
