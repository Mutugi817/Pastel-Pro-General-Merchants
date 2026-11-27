/** Public category listing, ordered for predictable storefront navigation. */
export default async function categoryRoutes(app) {
  app.get('/api/categories', async () => {
    const { rows } = await app.pg.query('SELECT id,name,slug,description,image_url FROM categories WHERE is_active=TRUE ORDER BY sort_order,name');
    return { categories: rows };
  });
}
