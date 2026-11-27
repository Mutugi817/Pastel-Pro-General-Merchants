import { generateProductCode } from './code.js';
/** Keep the primary image and ordered gallery synchronized. */
function normalizeProductImages(product) {
  const gallery = Array.isArray(product.gallery)
    ? product.gallery.filter((url) => typeof url === 'string' && url.trim())
    : [];
  // The stored gallery order is canonical: index zero is the card and PDF image.
  // image_url is maintained as a compatibility mirror for older integrations.
  const primary = gallery[0] || (typeof product.image_url === 'string' && product.image_url.trim()
    ? product.image_url.trim()
    : null);
  product.image_url = primary;
  product.gallery = [...new Set([...(primary ? [primary] : []), ...gallery])];
  return product;
}

function cleanGallery(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value
    .filter((url) => typeof url === 'string')
    .map((url) => url.trim())
    .filter(Boolean))];
}

/** Product discovery endpoints; public responses respect business price visibility. */
export default async function productRoutes(app) {
  app.get('/api/products', async (request) => {
    const { q = '', category = '', featured = '', limit = 100 } = request.query;
    const settings = await app.pg.query('SELECT show_prices FROM business_settings WHERE id=1');
    const showPrices = Boolean(settings.rows[0]?.show_prices);
    const values = [];
    const where = ['p.is_published=TRUE'];
    if (q) { values.push(`%${String(q).slice(0,100)}%`); where.push(`(p.name ILIKE $${values.length} OR p.description ILIKE $${values.length} OR p.sku ILIKE $${values.length})`); }
    if (category) { values.push(category); where.push(`c.slug=$${values.length}`); }
    if (featured === 'true') where.push('p.is_featured=TRUE');
    values.push(Math.min(Math.max(Number(limit) || 100, 1), 200));
    const priceColumn = showPrices ? 'p.price' : 'NULL::numeric AS price';
    const { rows } = await app.pg.query(
      `SELECT p.id,p.name,p.slug,p.sku,p.short_description,p.description,p.image_url,p.gallery,p.specifications,p.tags,p.availability,p.is_featured,p.created_at,${priceColumn},p.currency,c.name AS category_name,c.slug AS category_slug
       FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE ${where.join(' AND ')} ORDER BY p.is_featured DESC,p.created_at DESC LIMIT $${values.length}`,
      values
    );
    return { products: rows.map(normalizeProductImages), pricesVisible: showPrices };
  });
  app.get('/api/admin/products', { preHandler: [app.authenticate] }, async () => {
    const { rows } = await app.pg.query(`SELECT p.*,c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id ORDER BY p.created_at DESC`);
    return { products: rows.map(normalizeProductImages) };
  });
  app.post('/api/admin/products', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = request.body || {};
    if (!body.name || !body.slug) return reply.code(400).send({ error: 'Product name and slug are required.' });
    if (!body.category_id) return reply.code(400).send({ error: 'Choose a valid product category before saving. PPM product codes are generated from the category.' });
    if (body.gallery !== undefined && !Array.isArray(body.gallery)) {
      return reply.code(400).send({ error: 'Product gallery must be an ordered list of image URLs.' });
    }
    const cap = Number((await app.pg.query('SELECT max_product_images FROM business_settings WHERE id=1')).rows[0]?.max_product_images || 5);
    const gallery = cleanGallery(body.gallery || (body.image_url ? [body.image_url] : []));
    if (gallery.length > cap) return reply.code(400).send({ error: `A product can have at most ${cap} images.` });
    const primaryImage = gallery[0] || body.image_url || null;
    const storedGallery = gallery.length ? gallery : (primaryImage ? [primaryImage] : []);
    const client = await app.pg.connect();
    try {
      await client.query('BEGIN');
      const categoryExists = await client.query('SELECT 1 FROM categories WHERE id=$1 AND is_active=TRUE', [body.category_id]);
      if (!categoryExists.rowCount) { await client.query('ROLLBACK'); return reply.code(400).send({ error: 'Choose an active product category.' }); }
      const sku = String(body.sku || '').trim() || await generateProductCode(client, body.category_id);
      const { rows } = await client.query(
        `INSERT INTO products(category_id,name,slug,sku,short_description,description,seo_title,seo_description,alt_text,image_url,gallery,price,currency,availability,is_featured,is_published,specifications,tags)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id,name,slug,sku,category_id`,
        [body.category_id, body.name, body.slug, sku, body.short_description || '', body.description || '', body.seo_title || '', body.seo_description || '', body.alt_text || '', primaryImage, JSON.stringify(storedGallery), body.price || null, body.currency || 'KES', body.availability || 'available', Boolean(body.is_featured), body.is_published !== false, JSON.stringify(body.specifications || {}), body.tags || []]
      );
      await client.query('COMMIT');
      return reply.code(201).send({ product: rows[0] });
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  });
  app.patch('/api/admin/products/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = { ...(request.body || {}) };
    const allowed = ['category_id','name','slug','sku','short_description','description','seo_title','seo_description','alt_text','image_url','gallery','price','currency','availability','is_featured','is_published','specifications','tags'];
    if (body.gallery !== undefined && !Array.isArray(body.gallery)) {
      return reply.code(400).send({ error: 'Product gallery must be an ordered list of image URLs.' });
    }
    if (Array.isArray(body.gallery)) {
      body.gallery = cleanGallery(body.gallery);
      const cap = Number((await app.pg.query('SELECT max_product_images FROM business_settings WHERE id=1')).rows[0]?.max_product_images || 5);
      if (body.gallery.length > cap) return reply.code(400).send({ error: `A product can have at most ${cap} images.` });
      body.image_url = body.gallery[0] || null;
    } else if (Object.hasOwn(body, 'image_url')) {
      const current = await app.pg.query('SELECT gallery FROM products WHERE id=$1', [request.params.id]);
      if (!current.rowCount) return reply.code(404).send({ error: 'Product not found.' });
      body.gallery = cleanGallery([body.image_url, ...(current.rows[0].gallery || [])].filter(Boolean));
      const cap = Number((await app.pg.query('SELECT max_product_images FROM business_settings WHERE id=1')).rows[0]?.max_product_images || 5);
      if (body.gallery.length > cap) return reply.code(400).send({ error: `A product can have at most ${cap} images.` });
    }

    const client = await app.pg.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query('SELECT category_id,sku FROM products WHERE id=$1 FOR UPDATE', [request.params.id]);
      if (!current.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Product not found.' }); }
      if (body.category_id && (!current.rows[0].sku || String(current.rows[0].sku).startsWith('PPM-'))
        && (String(body.category_id) !== String(current.rows[0].category_id) || !current.rows[0].sku)) {
        body.sku = await generateProductCode(client, body.category_id);
      }
      if (body.category_id) {
        const exists = await client.query('SELECT 1 FROM categories WHERE id=$1 AND is_active=TRUE', [body.category_id]);
        if (!exists.rowCount) { await client.query('ROLLBACK'); return reply.code(400).send({ error: 'Choose an active product category.' }); }
      }
      const entries = Object.entries(body).filter(([key]) => allowed.includes(key));
      if (!entries.length) { await client.query('ROLLBACK'); return reply.code(400).send({ error: 'No editable product fields supplied.' }); }
      const values = entries.map(([key, value]) => ['specifications','gallery'].includes(key) ? JSON.stringify(value) : value);
      const sql = entries.map(([key], index) => `${key}=$${index + 1}`).join(',');
      const { rows } = await client.query(`UPDATE products SET ${sql},updated_at=NOW() WHERE id=$${values.length + 1} RETURNING id,name,slug,sku,category_id`, [...values, request.params.id]);
      await client.query('COMMIT');
      return { product: rows[0] };
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  });
  app.delete('/api/admin/products/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const client = await app.pg.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT id,name FROM products WHERE id=$1 FOR UPDATE', [request.params.id]);
      if (!existing.rowCount) { await client.query('ROLLBACK'); return reply.code(404).send({ error: 'Product not found.' }); }
      // Retain aggregate browsing history without retaining a link to a deleted listing.
      await client.query('UPDATE analytics_events SET product_id=NULL WHERE product_id=$1', [request.params.id]);
      await client.query('DELETE FROM product_variants WHERE product_id=$1', [request.params.id]);
      await client.query('DELETE FROM products WHERE id=$1', [request.params.id]);
      await client.query(`INSERT INTO audit_logs(user_id,action,entity_type,entity_id,details) VALUES($1,'product.deleted','products',$2,$3)`, [request.user.sub, String(request.params.id), JSON.stringify({ name: existing.rows[0].name })]);
      await client.query('COMMIT');
      return reply.code(204).send();
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  });

  app.get('/api/share/products/:slug', async (request, reply) => {
    const [productResult, settingsResult] = await Promise.all([
      app.pg.query(`SELECT p.name,p.slug,p.short_description,p.description,p.image_url,p.sku,p.price,p.currency,c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.slug=$1 AND p.is_published=TRUE`, [request.params.slug]),
      app.pg.query('SELECT business_name,show_prices,currency FROM business_settings WHERE id=1')
    ]);
    const product = productResult.rows[0];
    if (!product) return reply.code(404).send({ error: 'Product not found.' });
    const settings = settingsResult.rows[0] || {};
    const base = (process.env.PUBLIC_BASE_URL || 'http://localhost:5173').replace(/\/$/, '');
    const canonical = `${base}/products/${encodeURIComponent(product.slug)}`;
    const image = product.image_url ? (product.image_url.startsWith('http') ? product.image_url : `${base}${product.image_url}`) : '';
    const title = `${product.name} | ${settings.business_name || 'Pastel Pro Merchants'}`;
    const description = (product.short_description || product.description || `Explore ${product.name} from ${settings.business_name || 'Pastel Pro Merchants'}.`).slice(0, 300);
    const escape = (value) => String(value).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
    const priceMarkup = settings.show_prices && product.price != null ? `<meta property="product:price:amount" content="${Number(product.price)}"><meta property="product:price:currency" content="${escape(product.currency || settings.currency || 'KES')}">` : '';
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title><meta name="description" content="${escape(description)}"><link rel="canonical" href="${escape(canonical)}"><meta property="og:type" content="product"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}"><meta property="og:url" content="${escape(canonical)}">${image ? `<meta property="og:image" content="${escape(image)}"><meta name="twitter:card" content="summary_large_image">` : '<meta name="twitter:card" content="summary">'}${priceMarkup}<meta http-equiv="refresh" content="0;url=${escape(canonical)}"></head><body><p>Opening product details… <a href="${escape(canonical)}">Continue</a></p><script>location.replace(${JSON.stringify(canonical)})</script></body></html>`;
    return reply.type('text/html; charset=utf-8').header('Cache-Control', 'public, max-age=300').send(html);
  });

  app.get('/api/products/:slug', async (request, reply) => {
    const { rows } = await app.pg.query(`SELECT p.*,c.name AS category_name FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.slug=$1 AND p.is_published=TRUE`, [request.params.slug]);
    if (!rows[0]) return reply.code(404).send({ error: 'Product not found.' });
    normalizeProductImages(rows[0]);
    await app.pg.query('UPDATE products SET view_count=view_count+1 WHERE id=$1', [rows[0].id]);
    const settings = await app.pg.query('SELECT show_prices FROM business_settings WHERE id=1');
    if (!settings.rows[0]?.show_prices) rows[0].price = null;
    return { product: rows[0] };
  });
}
