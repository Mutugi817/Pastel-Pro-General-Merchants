/** Exposes the business profile publicly; only authenticated administrators can update it. */
export default async function settingsRoutes(app) {
  app.get('/api/settings', async () => {
    const { rows } = await app.pg.query('SELECT * FROM business_settings WHERE id=1');
    return { settings: rows[0] || {} };
  });

  app.put('/api/admin/settings', { preHandler: [app.authenticate] }, async (request, reply) => {
    const allowed = new Set([
      'business_name', 'logo_url', 'favicon_url', 'footer_description', 'tagline', 'location', 'service_area',
      'phone', 'whatsapp', 'email', 'website', 'facebook_url', 'instagram_url', 'tiktok_url', 'introduction',
      'mission', 'cover_title', 'cover_subtitle', 'hero_image', 'catalog_cover_image', 'catalog_intro_image', 'catalog_category_image', 'catalog_closing_image', 'catalog_intro', 'catalog_closing', 'delivery_information',
      'return_policy', 'opening_hours', 'trust_points', 'max_product_images', 'ai_assistance_enabled',
      'show_prices', 'currency', 'order_process', 'payment_information', 'warranty_information',
      'installation_information', 'bulk_order_information', 'availability_information', 'customer_support_information',
      'catalog_show_order_process', 'catalog_show_delivery', 'catalog_show_service_area', 'catalog_show_payment',
      'catalog_show_availability', 'catalog_show_warranty', 'catalog_show_installation', 'catalog_show_returns',
      'catalog_show_bulk_orders', 'catalog_show_customer_support', 'catalog_show_trust_points'
    ]);
    const entries = Object.entries(request.body || {}).filter(([key]) => allowed.has(key));
    if (!entries.length) return reply.code(400).send({ error: 'No supported settings supplied.' });

    const imageCap = entries.find(([key]) => key === 'max_product_images')?.[1];
    if (imageCap !== undefined && (!Number.isInteger(Number(imageCap)) || Number(imageCap) < 1 || Number(imageCap) > 20)) {
      return reply.code(400).send({ error: 'Maximum product images must be between 1 and 20.' });
    }

    const jsonFields = new Set(['opening_hours', 'trust_points']);
    const booleanFields = new Set([
      'ai_assistance_enabled', 'show_prices', 'catalog_show_order_process', 'catalog_show_delivery',
      'catalog_show_service_area', 'catalog_show_payment', 'catalog_show_availability', 'catalog_show_warranty',
      'catalog_show_installation', 'catalog_show_returns', 'catalog_show_bulk_orders',
      'catalog_show_customer_support', 'catalog_show_trust_points'
    ]);

    for (const [key, value] of entries) {
      if (booleanFields.has(key) && typeof value !== 'boolean') {
        return reply.code(400).send({ error: `${key} must be a boolean value.` });
      }
      if (jsonFields.has(key) && value !== null && typeof value !== 'object') {
        return reply.code(400).send({ error: `${key} must be valid structured data.` });
      }
    }

    const assignments = entries.map(([key], index) => `${key}=$${index + 1}`).join(',');
    const values = entries.map(([key, value]) => jsonFields.has(key) ? JSON.stringify(value) : value);
    await app.pg.query(`UPDATE business_settings SET ${assignments},updated_at=NOW() WHERE id=1`, values);
    await app.pg.query(
      'INSERT INTO audit_logs(user_id,action,entity_type,details) VALUES($1,$2,$3,$4)',
      [request.user.sub, 'settings.updated', 'business_settings', JSON.stringify({ fields: entries.map(([key]) => key) })]
    );
    return { success: true };
  });
}
