import nodemailer from 'nodemailer';

export function smtpConfigured(config = {}) {
  const port = Number(config.smtpPort);
  return Boolean(config.smtpHost && config.notifyEmail && Number.isInteger(port) && port >= 1 && port <= 65535);
}

function whatsAppDigits(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return /^\d{8,15}$/.test(digits) ? digits : '';
}

export function canNotifyOnWhatsApp(config = {}) {
  return Boolean(whatsAppDigits(config.ownerWhatsApp) && config.waToken && /^\d+$/.test(String(config.waPhoneId || '')) && /^v\d+\.\d+$/.test(String(config.waVersion || '')));
}

export function formatOwnerNotice(notice = {}) {
  const answers = notice.answers || {};
  const transcript = Array.isArray(notice.transcript) ? notice.transcript : [];
  const lines = [
    notice.kind === 'handover'
      ? 'SunriseAI enquiry desk — someone asked to stop the automation and talk to you.'
      : 'SunriseAI enquiry desk — a new enquiry was saved.',
    '',
    `Lead WhatsApp: ${notice.leadPhone || 'not shared'}`,
    `Source: ${notice.source || 'unknown'}`,
    `Enquiry id: ${notice.enquiryId || 'n/a'}`,
    `Service: ${answers.service || 'not answered yet'}`,
    `Business type: ${answers.businessType || 'not answered yet'}`,
    `Need: ${answers.need || 'not answered yet'}`,
    '',
    'Recent transcript:',
    ...(transcript.length ? transcript.map(item => `${item.role === 'customer' ? 'Customer' : 'Desk'}: ${item.text}`) : ['(no messages yet)']),
  ];
  return lines.join('\n').slice(0, 6000);
}

export function deliverySentence(delivery = {}) {
  if (delivery.email === 'sent' || delivery.whatsapp === 'sent') return 'Dr. Masroof Amin has been notified with your number and the details shared so far.';
  if (delivery.email === 'failed' || delivery.whatsapp === 'failed') return 'I could not send the automatic notification just now. Please use the email or calendar link so your enquiry still reaches him.';
  return 'Automatic notification is not set up on this server yet. Please use the email or calendar link so he receives your enquiry.';
}

export async function sendOwnerEmail(config, message) {
  const port = Number(config.smtpPort);
  const transporter = nodemailer.createTransport({
    host: config.smtpHost,
    port,
    secure: port === 465,
    auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPass || '' } : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });
  await transporter.sendMail({
    from: config.smtpFrom || config.smtpUser || config.notifyEmail,
    to: config.notifyEmail,
    subject: message.subject,
    text: message.text,
  });
}

export async function notifyOwner(config = {}, notice = {}, { sendWhatsApp, sendMail = sendOwnerEmail } = {}) {
  const result = { email: 'skipped', whatsapp: 'skipped' };
  const text = formatOwnerNotice(notice);
  const subject = notice.kind === 'handover'
    ? `SunriseAI handover requested (${notice.leadPhone || 'no number'})`
    : `SunriseAI enquiry (${notice.leadPhone || 'no number'})`;
  if (smtpConfigured(config)) {
    try {
      await sendMail(config, { subject, text });
      result.email = 'sent';
    } catch (error) {
      console.error('Owner email notification failed:', error.message);
      result.email = 'failed';
    }
  }
  if (canNotifyOnWhatsApp(config)) {
    if (typeof sendWhatsApp !== 'function') result.whatsapp = 'failed';
    else {
      try {
        await sendWhatsApp(whatsAppDigits(config.ownerWhatsApp), text.slice(0, 4000), config);
        result.whatsapp = 'sent';
      } catch (error) {
        console.error('Owner WhatsApp notification failed:', error.message);
        result.whatsapp = 'failed';
      }
    }
  }
  return result;
}
