/** Public enquiry capture and protected pipeline management. */
export default async function inquiryRoutes(app) {
  app.post('/api/inquiries', { config: { rateLimit: { max: 5, timeWindow: '10 minutes' } } }, async (request, reply) => {
    const { name, phone, email = '', company = '', message } = request.body || {};
    if (!name || !phone || !message || String(message).length > 3000) return reply.code(400).send({ error: 'Name, phone and a message are required.' });
    const reference = `PPM-${Date.now().toString(36).toUpperCase()}`;
    await app.pg.query(`INSERT INTO inquiries(reference,customer_name,phone,email,company,message) VALUES($1,$2,$3,$4,$5,$6)`, [reference, String(name).slice(0,160), String(phone).slice(0,50), String(email).slice(0,190), String(company).slice(0,180), String(message).slice(0,3000)]);
    return reply.code(201).send({ success: true, reference });
  });
  app.get('/api/admin/inquiries', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await app.pg.query(`SELECT id,reference,customer_name,phone,email,company,message,status,created_at FROM inquiries ORDER BY created_at DESC LIMIT 200`);
    return { inquiries: rows };
  });
  app.patch('/api/admin/inquiries/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { status } = request.body || {};
    if (!['new','contacted','quoted','won','lost','spam'].includes(status)) return reply.code(400).send({ error: 'Invalid enquiry status.' });
    const result = await app.pg.query('UPDATE inquiries SET status=$1,updated_at=NOW() WHERE id=$2 RETURNING id,status', [status, request.params.id]);
    if (!result.rowCount) return reply.code(404).send({ error: 'Enquiry not found.' });
    return { inquiry: result.rows[0] };
  });
}
