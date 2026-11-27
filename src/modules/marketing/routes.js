import { getMailer, isMailerConfigured } from '../../utils/mailer.js';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

/** Newsletter signup, unsubscribe and authenticated campaign delivery. */
export default async function marketingRoutes(app) {
  app.post('/api/newsletter/subscribe', { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } }, async (request, reply) => {
    const email = String(request.body?.email || '').trim().toLowerCase();
    const source = String(request.body?.source || 'website').slice(0, 80);
    if (!emailPattern.test(email) || email.length > 254 || request.body?.consent !== true) return reply.code(400).send({ error: 'Enter a valid email and confirm that you want to receive email updates.' });
    await app.pg.query(`INSERT INTO newsletter_subscribers(email,source,status,consented_at) VALUES($1,$2,'active',NOW()) ON CONFLICT(email) DO UPDATE SET source=EXCLUDED.source,status='active',consented_at=NOW(),updated_at=NOW()`, [email, source]);
    return reply.code(201).send({ success: true, message: 'You are subscribed.' });
  });

  app.get('/api/newsletter/unsubscribe/:token', async (request, reply) => {
    const result = await app.pg.query(`UPDATE newsletter_subscribers SET status='unsubscribed',updated_at=NOW() WHERE unsubscribe_token=$1 RETURNING email`, [request.params.token]);
    if (!result.rowCount) return reply.code(404).type('text/plain').send('This unsubscribe link is invalid or has already expired.');
    return reply.type('text/html').send('<main style="font-family:Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px"><h1>You are unsubscribed</h1><p>You will no longer receive marketing emails from Pastel Pro Merchants.</p></main>');
  });

  app.get('/api/admin/newsletter/subscribers', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await app.pg.query('SELECT id,email,source,status,created_at FROM newsletter_subscribers ORDER BY created_at DESC LIMIT 2000');
    return { subscribers: rows };
  });

  app.post('/api/admin/newsletter/broadcast', { preHandler: [app.authenticate], config: { rateLimit: { max: 2, timeWindow: '1 hour' } } }, async (request, reply) => {
    const subject = String(request.body?.subject || '').trim();
    const html = String(request.body?.html || '').trim();
    if (!subject || subject.length > 180 || !html || html.length > 30000) return reply.code(400).send({ error: 'A subject and message (up to 30,000 characters) are required.' });
    if (!isMailerConfigured()) return reply.code(503).send({ error: 'Email delivery is not configured. Set SMTP_USER, SMTP_PASS and EMAIL_FROM in the backend .env file. For Gmail, use a Google App Password or OAuth2.' });
    const mailer = getMailer();
    const { rows: recipients } = await app.pg.query(`SELECT email,unsubscribe_token FROM newsletter_subscribers WHERE status='active' ORDER BY id`);
    if (!recipients.length) return reply.code(400).send({ error: 'There are no active subscribers.' });
    const settings = (await app.pg.query('SELECT business_name FROM business_settings WHERE id=1')).rows[0] || {};
    const campaign = await app.pg.query(`INSERT INTO email_campaigns(subject,body_html,recipient_count,created_by) VALUES($1,$2,$3,$4) RETURNING id`, [subject, html, recipients.length, request.user.sub]);
    let sent = 0; let failed = 0;
    // Limit concurrency to avoid overwhelming the email provider or exhausting sockets.
    for (let index = 0; index < recipients.length; index += 5) {
      const batch = recipients.slice(index, index + 5);
      const outcomes = await Promise.all(batch.map(async (recipient) => {
        const unsubscribe = `${process.env.PUBLIC_BASE_URL || 'http://localhost:5173'}/api/newsletter/unsubscribe/${recipient.unsubscribe_token}`;
        try {
          await mailer.sendMail({
            from: process.env.EMAIL_FROM || process.env.SMTP_USER,
            to: recipient.email,
            subject,
            text: `${html}\n\n${settings.business_name || 'Pastel Pro Merchants'} · Unsubscribe: ${unsubscribe}`,
            html: `<div style="font-family:Arial,sans-serif;line-height:1.7;color:#242b30;white-space:pre-wrap">${escapeHtml(html)}<hr><p style="font-size:12px;color:#687078">${escapeHtml(settings.business_name || 'Pastel Pro Merchants')} · <a href="${unsubscribe}">Unsubscribe</a></p></div>`
          });
          return true;
        } catch (error) { request.log.warn({ err: error, recipient: recipient.email }, 'Newsletter delivery failed'); return false; }
      }));
      sent += outcomes.filter(Boolean).length; failed += outcomes.filter((ok) => !ok).length;
    }
    await app.pg.query('UPDATE email_campaigns SET sent_count=$1,failed_count=$2 WHERE id=$3', [sent, failed, campaign.rows[0].id]);
    await app.pg.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES($1,'newsletter.broadcast','email_campaigns',$2,$3)`, [request.user.sub, String(campaign.rows[0].id), JSON.stringify({ sent, failed, subject })]);
    return { campaignId: campaign.rows[0].id, sent, failed, total: recipients.length };
  });
}
