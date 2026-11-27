/** Authenticated category management endpoints. */
export default async function categoryManagementRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  app.post('/api/admin/categories', auth, async (request, reply) => {
    const body = request.body || {};
    const name = String(body.name || '').trim(); const slug = String(body.slug || '').trim();
    if (!name || !slug) return reply.code(400).send({ error: 'Category name and slug are required.' });
    const { rows } = await app.pg.query(`INSERT INTO categories(name,slug,description,image_url) VALUES($1,$2,$3,$4) RETURNING *`, [name, slug, String(body.description || '').slice(0, 1200), body.image_url || null]);
    return reply.code(201).send({ category: rows[0] });
  });
  app.patch('/api/admin/categories/:id', auth, async (request, reply) => {
    const allowed = ['name','slug','description','image_url','sort_order','is_active'];
    const entries = Object.entries(request.body || {}).filter(([key]) => allowed.includes(key));
    if (!entries.length) return reply.code(400).send({ error: 'No category fields supplied.' });
    const values = entries.map(([, value]) => value);
    const assignments = entries.map(([key], index) => `${key}=$${index + 1}`).join(',');
    const { rows } = await app.pg.query(`UPDATE categories SET ${assignments} WHERE id=$${values.length + 1} RETURNING *`, [...values, request.params.id]);
    if (!rows[0]) return reply.code(404).send({ error: 'Category not found.' });
    return { category: rows[0] };
  });
  app.delete('/api/admin/categories/:id', auth, async (request, reply) => {
    const result = await app.pg.query('DELETE FROM categories WHERE id=$1', [request.params.id]);
    if (!result.rowCount) return reply.code(404).send({ error: 'Category not found.' });
    return reply.code(204).send();
  });
}
