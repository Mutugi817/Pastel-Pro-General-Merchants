import sharp from 'sharp';
import { getManagedImageBuffer } from '../../utils/storage.js';
/** AI assistance for product enrichment and day-to-day business growth tasks. */
const RETIRED_TEXT_MODELS = new Set(['llama-3.3-70b-versatile']);
const RETIRED_VISION_MODELS = new Set(['meta-llama/llama-4-scout-17b-16e-instruct']);
const configuredModel = (key, fallback, retired) => { const candidate = process.env[key]?.trim(); return candidate && !retired.has(candidate) ? candidate : fallback; };

async function groqChat({ model, messages, temperature = 0.2, max_completion_tokens = 1800 }) {
  if (!process.env.GROQ_API_KEY) {
    const error = new Error('AI is not configured yet. Add GROQ_API_KEY to the backend .env file.');
    error.statusCode = 503;
    throw error;
  }
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: model || configuredModel('GROQ_TEXT_MODEL', 'openai/gpt-oss-120b', RETIRED_TEXT_MODELS), messages, temperature, max_completion_tokens })
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error?.message || 'The AI provider could not complete the request.');
    error.statusCode = response.status === 429 ? 429 : 502;
    throw error;
  }
  return payload.choices?.[0]?.message?.content || '';
}

function parseJson(content) {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const first = cleaned.indexOf('{'); const last = cleaned.lastIndexOf('}');
  if (first < 0 || last < first) throw new Error('AI returned an unreadable result. Please try again.');
  return JSON.parse(cleaned.slice(first, last + 1));
}

export default async function aiRoutes(app) {
  const auth = { preHandler: [app.authenticate], config: { rateLimit: { max: 12, timeWindow: '1 minute' } } };

  app.post('/api/admin/ai/product-enrichment', auth, async (request, reply) => {
    const config = await app.pg.query('SELECT max_product_images, ai_assistance_enabled FROM business_settings WHERE id=1');
    if (config.rows[0]?.ai_assistance_enabled === false) return reply.code(403).send({ error: 'AI assistance is disabled for this workspace.' });
    const maximum = Number(config.rows[0]?.max_product_images || 5);
    let context = {};
    let imageUrls = [];
    const localFiles = [];

    // Multipart uploads are analyzed in memory and are NOT persisted to local disk
    // or Cloudflare R2. They become permanent assets only when the product is saved.
    if (request.isMultipart?.()) {
      try {
        for await (const part of request.parts()) {
          if (part.type === 'field' && part.fieldname === 'context') {
            context = typeof part.value === 'string' ? JSON.parse(part.value || '{}') : {};
          } else if (part.type === 'field' && part.fieldname === 'imageUrls') {
            imageUrls = typeof part.value === 'string' ? JSON.parse(part.value || '[]') : [];
          } else if (part.type === 'file' && ['file', 'image'].includes(part.fieldname)) {
            const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
            if (!allowed.has(part.mimetype)) return reply.code(415).send({ error: 'Use JPG, PNG, WEBP or AVIF product photographs.' });
            const chunks = [];
            let size = 0;
            for await (const chunk of part.file) {
              size += chunk.length;
              if (size > 8 * 1024 * 1024) return reply.code(413).send({ error: 'Each image must be 8 MB or smaller.' });
              chunks.push(chunk);
            }
            if (part.file.truncated) return reply.code(413).send({ error: 'An image is too large.' });
            localFiles.push({ bytes: Buffer.concat(chunks), mime: part.mimetype, filename: part.filename });
          }
        }
      } catch (error) {
        if (error.statusCode) throw error;
        return reply.code(400).send({ error: 'The image-analysis request is malformed. Please select the photographs again.' });
      }
    } else {
      imageUrls = request.body?.imageUrls || [];
      context = request.body?.context || {};
    }

    if (!Array.isArray(imageUrls)) return reply.code(400).send({ error: 'Image references must be a list.' });
    if (localFiles.length + imageUrls.length < 1) {
      return reply.code(400).send({ error: 'Select at least one product photograph first. You can also complete the form manually.' });
    }
    if (localFiles.length + imageUrls.length > maximum) {
      return reply.code(413).send({ error: `This business allows up to ${maximum} images per product.` });
    }

    const images = [];
    const signatureMatches = (bytes, mime) => {
      if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8;
      if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
      if (mime === 'image/webp') return bytes.toString('ascii', 8, 12) === 'WEBP';
      if (mime === 'image/avif') return /ftypavif|ftypavis/.test(bytes.toString('ascii', 4, 16));
      return false;
    };

    // Decode, orient and normalize browser-selected files directly in memory.
    // Source files remain local until Save; no draft asset is uploaded to storage.
    for (let sourceIndex = 0; sourceIndex < localFiles.length; sourceIndex += 1) {
      const file = localFiles[sourceIndex];
      if (!file.bytes.length || !signatureMatches(file.bytes, file.mime)) {
        return reply.code(415).send({ error: `The image ${file.filename || ''} is not a valid supported photograph.`.trim() });
      }
      try {
        const oriented = await sharp(file.bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
          .rotate().toBuffer({ resolveWithObject: true });
        const visionBytes = await sharp(oriented.data, { limitInputPixels: 40_000_000, failOn: 'error' })
          .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality: 86, mozjpeg: true }).toBuffer();
        images.push({
          mime: 'image/jpeg', data: visionBytes.toString('base64'), size: visionBytes.length,
          source_kind: 'local', source_index: sourceIndex,
          width: oriented.info.width, height: oriented.info.height
        });
      } catch {
        return reply.code(415).send({ error: `The image ${file.filename || ''} could not be decoded. Try another JPG, PNG, WEBP or AVIF photograph.`.trim() });
      }
    }

    // Existing saved images can still be analyzed when editing a product. Only
    // references managed by this application are accepted; arbitrary URLs are not fetched.
    for (let sourceIndex = 0; sourceIndex < imageUrls.length; sourceIndex += 1) {
      const url = String(imageUrls[sourceIndex] || '');
      let bytes;
      try { bytes = await getManagedImageBuffer(url, ['products']); }
      catch (error) { request.log.warn({ err: error }, 'Stored product image could not be read for AI analysis'); }
      if (!bytes) return reply.code(404).send({ error: 'One of the saved product images is unavailable. Please select it again or remove it from the gallery.' });
      if (!bytes.length || bytes.length > 8 * 1024 * 1024) return reply.code(413).send({ error: 'A saved product image is invalid or too large for AI analysis.' });
      const oriented = await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' }).rotate().toBuffer({ resolveWithObject: true });
      const visionBytes = await sharp(oriented.data, { limitInputPixels: 40_000_000, failOn: 'error' })
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 86, mozjpeg: true }).toBuffer();
      images.push({
        mime: 'image/jpeg', data: visionBytes.toString('base64'), size: visionBytes.length,
        source_kind: 'remote', source_index: sourceIndex,
        width: oriented.info.width, height: oriented.info.height
      });
    }

    // The model must select only from categories that currently exist in the database.
    const validCategories = (await app.pg.query('SELECT id,name,slug,description FROM categories WHERE is_active=TRUE ORDER BY sort_order,name')).rows;

    const observations = [];
    const cropSuggestions = [];
    const batches = [];
    for (let index = 0; index < images.length; index += 3) batches.push({ start: index, images: images.slice(index, index + 3) });
    for (const { start, images: batch } of batches) {
      const content = [
        { type: 'text', text: `Analyze these ${batch.length} photographs as views of one product. Return ONLY valid JSON with keys: visible_product_name, visual_description, visible_features (array), possible_category, confidence_notes (array), questions_for_owner (array), image_crops (array). For image_crops, return one item for each photograph where the complete physical product is clearly visible and can be isolated from unnecessary margin, a display surface or outer retail packaging. Each item must have image_index (zero-based within this message), crop_box {left,top,right,bottom} using integer coordinates from 0 to 1000 relative to the full upright image, confidence from 0 to 1, and reason. Coordinates must tightly contain the product with a small safety margin. Do NOT crop away product parts, labels attached to the product, cables, handles or components. If the object is partly hidden, inside packaging, mixed with other products, or its boundary is uncertain, omit that crop suggestion. Use no crop suggestion unless confidence is at least 0.60. For product metadata, use only details visibly supported by the photos or supplied context. Do not invent brand, material grade, dimensions, certification, compatibility, stock, warranty or price. Context: ${JSON.stringify(context).slice(0, 4000)}.` },
        ...batch.map(image => ({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.data}` } }))
      ];
      const raw = await groqChat({ model: configuredModel('GROQ_VISION_MODEL', 'qwen/qwen3.8-27b', RETIRED_VISION_MODELS), messages: [{ role: 'user', content }], max_completion_tokens: 1800 });
      const observation = parseJson(raw);
      observations.push(observation);
      const suggestions = Array.isArray(observation.image_crops) ? observation.image_crops : [];
      for (const candidate of suggestions) {
        const imageIndex = Number(candidate?.image_index);
        const source = Number.isInteger(imageIndex) ? batch[imageIndex] : null;
        const box = candidate?.crop_box || {};
        const left = Number(box.left), top = Number(box.top), right = Number(box.right), bottom = Number(box.bottom);
        const confidence = Number(candidate?.confidence);
        const valid = source && [left, top, right, bottom, confidence].every(Number.isFinite)
          && left >= 0 && top >= 0 && right <= 1000 && bottom <= 1000
          && right - left >= 80 && bottom - top >= 80
          && confidence >= 0.60 && confidence <= 1
          && ((right - left) * (bottom - top)) < 970000;
        if (!valid) continue;
        cropSuggestions.push({
          source_kind: source.source_kind,
          source_index: source.source_index,
          crop_box: { left, top, right, bottom, unit: 1000 },
          confidence,
          reason: String(candidate.reason || 'AI detected the visible product area.').slice(0, 220)
        });
      }
    }
    const merged = await groqChat({ messages: [
      { role: 'system', content: `You create careful, customer-ready product-listing drafts from the supplied photos. Never infer hidden specifications. Return ONLY valid JSON with keys: name, short_description, description, suggested_category, category_slug, tags (array), specifications (object), seo_title, seo_description, alt_text, confidence_notes (array), questions_for_owner (array). CATEGORY RULE: choose exactly one best-fit category from the supplied valid category list and copy its slug exactly into category_slug. Never create, rename or invent a category. If no category is appropriate, set category_slug to an empty string and explain the problem in questions_for_owner. Do not invent dimensions, material grade, brand, certifications, compatibility, stock, warranty or price. Leave unsupported specifications out and ask the owner to verify.` },
      { role: 'user', content: `Business context: ${JSON.stringify(context).slice(0, 4000)}\nVALID EXISTING CATEGORIES (choose only from this list): ${JSON.stringify(validCategories)}\nVisual observations from the supplied product photographs: ${JSON.stringify(observations)}\nProduce one coherent, customer-friendly product draft. Return the exact slug of the most relevant existing category.` }
    ], max_completion_tokens: 2400, temperature: 0.2 });
    const draft = parseJson(merged);
    const proposedSlug = String(draft.category_slug || '').trim().toLowerCase();
    const proposedName = String(draft.suggested_category || '').trim().toLowerCase();
    let selectedCategory = validCategories.find(category => category.slug.toLowerCase() === proposedSlug)
      || validCategories.find(category => category.name.toLowerCase() === proposedName)
      || validCategories.find(category => category.slug.toLowerCase() === proposedName)
      || null;
    if (!selectedCategory && validCategories.length) {
      const words = new Set(`${draft.name || ''} ${draft.short_description || ''} ${draft.description || ''} ${draft.tags || ''} ${observations.map(item => `${item.possible_category || ''} ${item.visual_description || ''}`).join(' ')}`.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 2));
      const ranked = validCategories.map(category => {
        const terms = `${category.name} ${category.slug.replaceAll('-', ' ')} ${category.description || ''}`.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 2);
        return { category, score: terms.reduce((score, term) => score + (words.has(term) ? 1 : 0), 0) };
      }).sort((left, right) => right.score - left.score);
      if (ranked[0]?.score > 0) selectedCategory = ranked[0].category;
    }
    draft.category_id = selectedCategory ? String(selectedCategory.id) : '';
    draft.category_slug = selectedCategory?.slug || '';
    draft.suggested_category = selectedCategory?.name || '';
    if (!selectedCategory) {
      draft.questions_for_owner = [...(Array.isArray(draft.questions_for_owner) ? draft.questions_for_owner : []), 'Please select the most suitable category from the available category list.'];
    }
    return { draft, images_analyzed: images.length, vision_batches: observations.length, crop_suggestions: cropSuggestions, crop_count: cropSuggestions.filter(item => item.source_kind === 'local').length, selected_category: selectedCategory, valid_categories: validCategories.map(({ id, name, slug }) => ({ id, name, slug })), requires_review: true, images_persisted: false };
  });

  app.post('/api/ai/catalog-chat', { config: { rateLimit: { max: 12, timeWindow: '10 minutes' } } }, async (request, reply) => {
    const message = String(request.body?.message || '').trim();
    if (!message || message.length > 1200) return reply.code(400).send({ error: 'Ask a question of up to 1,200 characters.' });
    const enabled = await app.pg.query('SELECT ai_assistance_enabled FROM business_settings WHERE id=1');
    if (enabled.rows[0]?.ai_assistance_enabled === false) return reply.code(503).send({ error: 'The catalog assistant is currently unavailable. Please contact our team.' });
    const [profile, products] = await Promise.all([
      app.pg.query('SELECT business_name,tagline,introduction,mission,show_prices,currency FROM business_settings WHERE id=1'),
      app.pg.query(`SELECT p.name,p.short_description,p.description,p.sku,p.availability,c.name AS category FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.is_published=TRUE ORDER BY p.is_featured DESC,p.name LIMIT 80`)
    ]);
    const business = profile.rows[0] || {};
    const system = `You are the helpful product guide for ${business.business_name || 'Pastel Pro Merchants'}. Help visitors discover products and formulate useful questions for the sales team. Use only the supplied catalog context. Never invent product specifications, dimensions, certifications, stock quantities, delivery promises or prices. Prices are ${business.show_prices ? 'available in the public catalog when supplied' : 'not publicly displayed; invite the visitor to enquire'}. If the catalog does not answer a question, say so and recommend contacting the team. Keep replies concise, friendly and persuasive without pressure. Do not expose private business settings or internal analytics.`;
    const replyText = await groqChat({ messages: [{ role: 'system', content: system }, { role: 'user', content: `Business profile: ${JSON.stringify(business)}\nPublished catalog: ${JSON.stringify(products.rows)}\nVisitor question: ${message}` }], max_completion_tokens: 700, temperature: 0.3 });
    return { reply: replyText };
  });

  app.post('/api/admin/ai/assist', auth, async (request, reply) => {
    const config = await app.pg.query('SELECT ai_assistance_enabled FROM business_settings WHERE id=1');
    if (config.rows[0]?.ai_assistance_enabled === false) return reply.code(403).send({ error: 'AI assistance is disabled for this workspace.' });
    const { task, context = {}, instruction = '' } = request.body || {};
    const supported = new Set(['business_profile', 'category_ideas', 'seo_review', 'catalog_copy', 'enquiry_reply', 'growth_plan', 'product_copy']);
    if (!supported.has(task) || !instruction.trim()) return reply.code(400).send({ error: 'Choose a supported AI task and provide a clear instruction.' });
    const system = 'You are a practical small-business growth and catalog assistant. Be specific, honest and actionable. Never invent company facts, product specifications, customer details, market statistics or prices. Clearly label assumptions and ask for missing information. Return helpful Markdown.';
    const content = await groqChat({ messages: [{ role: 'system', content: system }, { role: 'user', content: `Task: ${task}\nContext: ${JSON.stringify(context)}\nInstruction: ${instruction}` }], max_completion_tokens: 2200 });
    return { content, requires_review: true };
  });
}
