const nodemailer = require('nodemailer');
const config = require('../config');

const sentEmails = [];

/**
 * Creates a nodemailer transporter.
 * Uses SMTP when configured; otherwise falls back to jsonTransport
 * so emails can be generated and verified asynchronously without external SMTP.
 */
function createTransporter() {
  if (config.email.smtpHost) {
    return nodemailer.createTransport({
      host: config.email.smtpHost,
      port: config.email.smtpPort,
      secure: config.email.smtpPort === 465,
      auth: config.email.smtpUser
        ? { user: config.email.smtpUser, pass: config.email.smtpPass }
        : undefined,
    });
  }

  return nodemailer.createTransport({
    jsonTransport: true,
  });
}

const transporter = createTransporter();

/**
 * Sends an event registration confirmation email asynchronously.
 * @param {Object} params
 * @param {string} params.toEmail
 * @param {string} params.userName
 * @param {Object} params.event
 * @returns {Promise<Object>}
 */
async function sendRegistrationConfirmation({ toEmail, userName, event }) {
  const mailOptions = {
    from: config.email.from,
    to: toEmail,
    subject: `Registration Confirmed: ${event.title}`,
    text: [
      `Hi ${userName},`,
      '',
      `You have successfully registered for "${event.title}".`,
      `Date: ${event.date}`,
      `Time: ${event.time}`,
      `Description: ${event.description}`,
      '',
      'We look forward to seeing you there!',
    ].join('\n'),
  };

  const info = await transporter.sendMail(mailOptions);
  sentEmails.push({
    to: toEmail,
    subject: mailOptions.subject,
    eventId: event.id,
    messageId: info.messageId,
    sentAt: new Date().toISOString(),
  });

  return info;
}

function clearSentEmails() {
  sentEmails.length = 0;
}

module.exports = {
  sendRegistrationConfirmation,
  sentEmails,
  clearSentEmails,
};
