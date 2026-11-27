/**
 * Generate stable, category-linked Pastel Pro product identifiers.
 *
 * A category's slug determines its short code (for example, `taps-faucets`
 * becomes `TF`). A transaction-scoped advisory lock prevents two simultaneous
 * product creations from receiving the same sequence number.
 */
export function categoryCodeFrom(category = {}) {
  const source = String(category.slug || category.name || 'general')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const words = source.split(/[^a-z0-9]+/).filter(Boolean);
  const code = words.length > 1
    ? words.map((word) => word[0]).join('').slice(0, 5)
    : (words[0] || 'gen').slice(0, 3);
  return (code || 'gen').toUpperCase();
}

export async function generateProductCode(client, categoryId = null) {
  let category = null;
  if (categoryId !== null && categoryId !== undefined && categoryId !== '') {
    const result = await client.query(
      'SELECT id, name, slug FROM categories WHERE id=$1 FOR SHARE',
      [categoryId]
    );
    category = result.rows[0] || null;
    if (!category) {
      const error = new Error('The selected product category does not exist. Refresh the categories and try again.');
      error.statusCode = 400;
      throw error;
    }
  }

  const code = category ? categoryCodeFrom(category) : 'GEN';
  const prefix = `PPM-${code}-`;
  // Use the code, not the category ID, so category acronyms that happen to
  // match still share one unique sequence namespace.
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`pastel-pro-product-code:${prefix}`]);
  const result = await client.query(
    `SELECT COALESCE(MAX(substring(sku FROM $1)::BIGINT), 0) AS last_number
       FROM products
      WHERE sku ~ $2`,
    [`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([0-9]+)$`, `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[0-9]+$`]
  );
  const next = Number(result.rows[0]?.last_number || 0) + 1;
  return `${prefix}${String(next).padStart(4, '0')}`;
}
