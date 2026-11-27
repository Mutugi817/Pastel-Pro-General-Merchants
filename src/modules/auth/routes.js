import bcrypt from 'bcryptjs';

/** Authentication endpoints issue short-lived JWTs for protected admin APIs. */
export default async function authRoutes(app) {
  app.post('/api/auth/login', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { email, password } = request.body || {};
    if (!email || !password) return reply.code(400).send({ error: 'Email and password are required.' });
    const result = await app.pg.query('SELECT id,name,email,password_hash,role FROM users WHERE email=$1', [String(email).toLowerCase().trim()]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(String(password), user.password_hash))) return reply.code(401).send({ error: 'Invalid email or password.' });
    const token = app.jwt.sign({ sub: String(user.id), email: user.email, role: user.role }, { expiresIn: '8h' });
    return { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } };
  });
  app.get('/api/auth/me', { preHandler: [app.authenticate] }, async (request) => ({ user: { id: request.user.sub, email: request.user.email, role: request.user.role } }));
}
