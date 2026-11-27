import { generateProductCode } from './code.js';
import crypto from 'node:crypto';
import sharp from 'sharp';
import { deleteManagedImage, storeImage, storageProvider } from '../../utils/storage.js';

/** Admin-only product operations: image upload, variants and validated bulk import. */
export default async function productManagementRoutes(app) {
  const auth = { preHandler: [app.authenticate] };

  // Stores transparent logos, homepage photography, favicons and category images.
  // Sharp outputs WebP, retaining alpha transparency for backgroundless logos.
  app.post('/api/admin/uploads/branding', auth, async (request, reply) => {
    let asset = 'logo';
    let fileBuffer = null;
    let mimeType = '';
    let size = 0;
    for await (const part of request.parts()) {
      if (part.type === 'field' && part.fieldname === 'asset') asset = String(part.value || 'logo');
      if (part.type === 'file') {
        if (fileBuffer) return reply.code(400).send({ error: 'Upload one branding image at a time.' });
        mimeType = part.mimetype;
        const chunks = [];
        for await (const chunk of part.file) { size += chunk.length; if (size > 8 * 1024 * 1024) return reply.code(413).send({ error: 'Brand images must be smaller than 8 MB.' }); chunks.push(chunk); }
        if (part.file.truncated) return reply.code(413).send({ error: 'The image is too large.' });
        fileBuffer = Buffer.concat(chunks);
      }
    }
    if (!['logo','hero','favicon','category','catalog-cover','catalog-intro','catalog-category','catalog-closing'].includes(asset)) return reply.code(400).send({ error: 'Unsupported branding image type.' });
    if (!fileBuffer?.length) return reply.code(400).send({ error: 'Choose an image to upload.' });
    const allowed = new Set(['image/jpeg','image/png','image/webp','image/avif']);
    if (!allowed.has(mimeType)) return reply.code(415).send({ error: 'Use JPG, PNG, WEBP or AVIF images. SVG is not accepted.' });
    const signatureOk = (mimeType === 'image/jpeg' && fileBuffer[0] === 0xff && fileBuffer[1] === 0xd8)
      || (mimeType === 'image/png' && fileBuffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
      || (mimeType === 'image/webp' && fileBuffer.toString('ascii',8,12) === 'WEBP')
      || (mimeType === 'image/avif' && /ftypavif|ftypavis/.test(fileBuffer.toString('ascii',4,16)));
    if (!signatureOk) return reply.code(415).send({ error: 'The uploaded file does not match its declared image format.' });
    let image;
    try {
      const dimensions = {
        favicon: { width: 256, height: 256 },
        logo: { width: 1400, height: 700 },
        hero: { width: 2400, height: 1500 },
        category: { width: 1400, height: 1100 },
        'catalog-cover': { width: 2400, height: 3400 },
        'catalog-intro': { width: 2400, height: 1600 },
        'catalog-category': { width: 2000, height: 700 },
        'catalog-closing': { width: 2400, height: 3400 }
      }[asset];
      let imagePipeline = sharp(fileBuffer, { limitInputPixels: 40_000_000, failOn: 'error' })
        .rotate();
      if (asset === 'logo') {
        // Remove only transparent canvas padding so the complete wordmark uses
        // its available display area across the site, posters and PDF artwork.
        imagePipeline = imagePipeline.trim({
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          threshold: 3
        });
      }
      image = await imagePipeline
        .resize({ ...dimensions, fit: asset === 'favicon' ? 'contain' : 'inside', withoutEnlargement: true })
        .webp({ quality: 90, alphaQuality: 100, effort: 4 })
        .toBuffer();
    } catch { return reply.code(415).send({ error: 'The image could not be decoded. Upload a valid raster image.' }); }
    const filename = `${asset}-${crypto.randomUUID()}.webp`;
    const stored = await storeImage({ folder: 'branding', filename, body: image, contentType: 'image/webp' });
    return reply.code(201).send({ url: stored.url, asset, format: 'webp', size: stored.size, storage: stored.storage, transparentBackgroundPreserved: asset === 'logo' });
  });

  app.post('/api/admin/uploads/images', auth, async (request, reply) => {
    const setting = await app.pg.query('SELECT max_product_images FROM business_settings WHERE id=1');
    const maximum = Number(setting.rows[0]?.max_product_images || 5);
    const files = [];
    const pendingImages = [];
    let cropBoxes = [];

    // The browser sends cropBoxes before files so each suggestion is aligned with
    // the corresponding local upload. Invalid or missing boxes safely fall back
    // to the complete, EXIF-corrected source photograph.
    for await (const part of request.parts()) {
      if (part.type === 'field' && part.fieldname === 'cropBoxes') {
        try { cropBoxes = JSON.parse(String(part.value || '[]')); }
        catch { return reply.code(400).send({ error: 'The AI crop information is malformed. Run image analysis again or remove the crop suggestion.' }); }
        if (!Array.isArray(cropBoxes)) return reply.code(400).send({ error: 'The crop information must be a list.' });
        continue;
      }
      if (part.type !== 'file' || !['file', 'image'].includes(part.fieldname)) continue;
      if (pendingImages.length >= maximum) return reply.code(413).send({ error: `This workspace allows up to ${maximum} images per product.` });
      const allowed = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/avif': '.avif' };
      const extension = allowed[part.mimetype];
      if (!extension) return reply.code(415).send({ error: 'Use JPG, PNG, WEBP or AVIF images.' });
      const chunks = []; let size = 0;
      for await (const chunk of part.file) { size += chunk.length; if (size > 8 * 1024 * 1024) return reply.code(413).send({ error: 'Each image must be smaller than 8 MB.' }); chunks.push(chunk); }
      if (part.file.truncated) return reply.code(413).send({ error: 'An image is too large.' });
      const bytes = Buffer.concat(chunks);
      const signatures = { '.jpg': bytes[0] === 0xff && bytes[1] === 0xd8, '.png': bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])), '.webp': bytes.toString('ascii',8,12) === 'WEBP', '.avif': bytes.toString('ascii',4,12).includes('ftypavif') || bytes.toString('ascii',4,12).includes('ftypavis') };
      if (!signatures[extension]) return reply.code(415).send({ error: 'An uploaded file does not match its declared image format.' });
      pendingImages.push({ bytes, originalSize: size, cropBox: cropBoxes[pendingImages.length] || null });
    }

    if (!pendingImages.length) return reply.code(400).send({ error: 'Choose at least one image.' });
    for (const image of pendingImages) {
      let optimized;
      let cloudinarySource = null;
      let cloudinaryCrop = null;
      let cropApplied = false;
      try {
        // AI crop coordinates use the EXIF-corrected upright image coordinate space.
        const oriented = await sharp(image.bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
          .rotate().toBuffer({ resolveWithObject: true });
        const width = oriented.info.width;
        const height = oriented.info.height;
        let cropRect = null;
        const box = image.cropBox;
        if (box && box.unit === 1000) {
          const values = [Number(box.left), Number(box.top), Number(box.right), Number(box.bottom)];
          const [leftN, topN, rightN, bottomN] = values;
          const sane = values.every(Number.isFinite)
            && leftN >= 0 && topN >= 0 && rightN <= 1000 && bottomN <= 1000
            && rightN - leftN >= 80 && bottomN - topN >= 80;
          if (sane) {
            const baseLeft = Math.round(leftN / 1000 * width);
            const baseTop = Math.round(topN / 1000 * height);
            const baseRight = Math.round(rightN / 1000 * width);
            const baseBottom = Math.round(bottomN / 1000 * height);
            const padX = Math.round((baseRight - baseLeft) * 0.07);
            const padY = Math.round((baseBottom - baseTop) * 0.07);
            const cropLeft = Math.max(0, baseLeft - padX);
            const cropTop = Math.max(0, baseTop - padY);
            const cropRight = Math.min(width, baseRight + padX);
            const cropBottom = Math.min(height, baseBottom + padY);
            const cropWidth = cropRight - cropLeft;
            const cropHeight = cropBottom - cropTop;
            if (cropWidth >= 80 && cropHeight >= 80 && cropWidth * cropHeight < width * height * 0.97) {
              cropRect = { left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight };
              cropApplied = true;
            }
          }
        }

        if (storageProvider === 'cloudinary') {
          // Store the complete upright frame in Cloudinary. Cropping and
          // background removal are separate derived assets, never destructive.
          const fullFrame = await sharp(oriented.data, { limitInputPixels: 40_000_000, failOn: 'error' })
            .resize({ width: 6144, height: 6144, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 90, alphaQuality: 100, effort: 4 })
            .toBuffer({ resolveWithObject: true });
          cloudinarySource = fullFrame.data;
          optimized = fullFrame.data;
          if (cropRect) {
            const scaleX = fullFrame.info.width / width;
            const scaleY = fullFrame.info.height / height;
            const x = Math.min(fullFrame.info.width - 1, Math.max(0, Math.round(cropRect.left * scaleX)));
            const y = Math.min(fullFrame.info.height - 1, Math.max(0, Math.round(cropRect.top * scaleY)));
            cloudinaryCrop = {
              x,
              y,
              width: Math.max(1, Math.min(fullFrame.info.width - x, Math.round(cropRect.width * scaleX))),
              height: Math.max(1, Math.min(fullFrame.info.height - y, Math.round(cropRect.height * scaleY)))
            };
          }
        } else {
          let pipeline = sharp(oriented.data, { limitInputPixels: 40_000_000, failOn: 'error' });
          if (cropRect) pipeline = pipeline.extract(cropRect);
          optimized = await pipeline
            .resize({ width: 1800, height: 1800, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 88, alphaQuality: 100, effort: 4 })
            .toBuffer();
        }
      } catch {
        return reply.code(415).send({ error: 'The image could not be decoded or cropped. Please upload a valid JPG, PNG, WEBP or AVIF image.' });
      }
      image.optimized = optimized;
      image.cloudinarySource = cloudinarySource;
      image.cloudinaryCrop = cloudinaryCrop;
      image.cropApplied = cropApplied;
    }

    // Persist only after every file has decoded and been processed successfully.
    // If a later provider upload fails, remove any earlier images from this batch
    // so the caller never leaves avoidable unreferenced product assets behind.
    try {
      for (const image of pendingImages) {
        const filename = `${crypto.randomUUID()}.webp`;
        const stored = await storeImage({ folder: 'products', filename, body: image.optimized, contentType: 'image/webp', cloudinarySource: image.cloudinarySource, cloudinaryCrop: image.cloudinaryCrop });
        files.push({
          url: stored.url,
          originalUrl: stored.originalUrl || '',
          filename,
          key: stored.key,
          storage: stored.storage,
          size: stored.size,
          originalSize: image.originalSize,
          format: stored.format || 'webp',
          cropApplied: stored.cropApplied ?? image.cropApplied,
          backgroundRemoved: Boolean(stored.backgroundRemoved),
          backgroundRemovalWarning: stored.backgroundRemovalError || ''
        });
      }
    } catch (uploadError) {
      const cleanup = await Promise.allSettled(
        files.map((file) => deleteManagedImage(file.url, ['products']))
      );
      const cleanupFailures = cleanup.filter((item) => item.status === 'rejected');
      if (cleanupFailures.length) {
        request.log.error({
          err: cleanupFailures.map((item) => item.reason?.message || String(item.reason)),
          uploadedCount: files.length
        }, 'Product image upload batch cleanup was incomplete');
      }
      throw uploadError;
    }
    return reply.code(201).send({ images: files, maximum });
  });

  app.get('/api/admin/products/:id/variants', auth, async (request) => {
    const { rows } = await app.pg.query('SELECT * FROM product_variants WHERE product_id=$1 ORDER BY id', [request.params.id]);
    return { variants: rows };
  });
  app.post('/api/admin/products/:id/variants', auth, async (request, reply) => {
    const body = request.body || {};
    if (!body.name?.trim()) return reply.code(400).send({ error: 'Variant name is required.' });
    const { rows } = await app.pg.query(`INSERT INTO product_variants(product_id,name,sku,attributes,price,stock_label) VALUES($1,$2,$3,$4,$5,$6) RETURNING *`, [request.params.id,body.name.trim(),body.sku || null,JSON.stringify(body.attributes || {}),body.price || null,body.stock_label || 'Enquire for availability']);
    return reply.code(201).send({ variant: rows[0] });
  });
  app.patch('/api/admin/variants/:id', auth, async (request, reply) => {
    const allowed = ['name','sku','attributes','price','stock_label','is_active'];
    const entries = Object.entries(request.body || {}).filter(([key]) => allowed.includes(key));
    if (!entries.length) return reply.code(400).send({ error: 'No editable variant fields supplied.' });
    const values = entries.map(([key,value]) => key === 'attributes' ? JSON.stringify(value) : value);
    const sql = entries.map(([key],i) => `${key}=$${i+1}`).join(',');
    const { rows } = await app.pg.query(`UPDATE product_variants SET ${sql},updated_at=NOW() WHERE id=$${values.length+1} RETURNING *`, [...values,request.params.id]);
    if (!rows[0]) return reply.code(404).send({ error: 'Variant not found.' });
    return { variant: rows[0] };
  });
  app.delete('/api/admin/variants/:id', auth, async (request, reply) => {
    const result = await app.pg.query('DELETE FROM product_variants WHERE id=$1', [request.params.id]);
    if (!result.rowCount) return reply.code(404).send({ error: 'Variant not found.' });
    return reply.code(204).send();
  });

  app.post('/api/admin/products/import', auth, async (request, reply) => {
    const records = request.body?.products;
    if (!Array.isArray(records) || records.length < 1 || records.length > 500) return reply.code(400).send({ error: 'Submit between 1 and 500 product rows.' });
    const valid = [], errors = [];
    records.forEach((row,index) => {
      const name = String(row.name || '').trim();
      const slug = String(row.slug || name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')).trim();
      const categoryRef = String(row.category_slug || row.category_name || row.category || '').trim();
      if (!name || !slug) errors.push({ row: index + 2, reason: 'Product name is required.' });
      else valid.push({ ...row, name, slug, categoryRef, sku: row.sku ? String(row.sku).trim() : null });
    });
    if (errors.length) return reply.code(422).send({ error: 'Fix the highlighted rows before importing.', errors });
    const client = await app.pg.connect();
    let imported = 0;
    try {
      await client.query('BEGIN');
      for (const p of valid) {
        const existing = await client.query('SELECT id,sku,category_id FROM products WHERE slug=$1 FOR UPDATE', [p.slug]);
        let categoryId = p.category_id || existing.rows[0]?.category_id || null;
        if (p.categoryRef) {
          const category = await client.query('SELECT id FROM categories WHERE is_active=TRUE AND (LOWER(slug)=LOWER($1) OR LOWER(name)=LOWER($1)) LIMIT 1', [p.categoryRef]);
          categoryId = category.rows[0]?.id || null;
        }
        if (!categoryId) throw new Error(`Product “${p.name}” needs a valid category_slug or category name before it can be imported.`);
        let sku = p.sku || existing.rows[0]?.sku || null;
        if (!sku || (String(sku).startsWith('PPM-') && existing.rows[0]?.category_id && String(existing.rows[0].category_id) !== String(categoryId))) {
          sku = await generateProductCode(client, categoryId);
        }
        const imageUrl = p.image_url || null;
        await client.query(`INSERT INTO products(category_id,name,slug,sku,short_description,description,image_url,gallery,price,currency,availability,is_featured,is_published,tags)
          VALUES($1,$2,$3,$4,$5,$6,$7,CASE WHEN $7::text IS NULL THEN '[]'::jsonb ELSE jsonb_build_array($7::text) END,$8,$9,$10,$11,$12,$13)
          ON CONFLICT(slug) DO UPDATE SET category_id=EXCLUDED.category_id,name=EXCLUDED.name,sku=EXCLUDED.sku,short_description=EXCLUDED.short_description,description=EXCLUDED.description,image_url=COALESCE(EXCLUDED.image_url,products.image_url),gallery=CASE WHEN EXCLUDED.image_url IS NOT NULL THEN EXCLUDED.gallery ELSE products.gallery END,price=EXCLUDED.price,currency=EXCLUDED.currency,availability=EXCLUDED.availability,is_featured=EXCLUDED.is_featured,is_published=EXCLUDED.is_published,tags=EXCLUDED.tags,updated_at=NOW()`,
          [categoryId,p.name,p.slug,sku,p.short_description || '',p.description || '',imageUrl,p.price || null,p.currency || 'KES',p.availability || 'available',String(p.is_featured).toLowerCase() === 'true',String(p.is_published).toLowerCase() !== 'false',Array.isArray(p.tags) ? p.tags : String(p.tags || '').split('|').filter(Boolean)]);
        imported++;
      }
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
    return { imported, errors: [] };
  });
}
