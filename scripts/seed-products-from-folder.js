import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import sharp from 'sharp';
import { pool } from '../src/db/pool.js';
import { deleteManagedImage, getManagedImageBuffer } from '../src/utils/storage.js';

const IMAGE_MIME = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.avif', 'image/avif']
]);
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_EXISTING_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 100_000_000;
const TRUSTED_REMOTE_IMAGE_HOSTS = new Set([
  'cdn.pixabay.com',
  'images.unsplash.com',
  'images.pexels.com'
]);

function parseArgs(argv) {
  const options = {
    directory: process.env.SEED_PRODUCTS_DIR || './product-images',
    dryRun: false,
    groupByFolder: false,
    limit: Infinity,
    delayMs: Number(process.env.SEED_AI_DELAY_MS || 5_500)
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--dir' || argument === '--directory') {
      options.directory = argv[++index] || '';
    } else if (argument === '--dry-run') {
      options.dryRun = true;
    } else if (argument === '--group-by-folder') {
      options.groupByFolder = true;
    } else if (argument === '--limit') {
      options.limit = Number(argv[++index]);
    } else if (argument === '--delay-ms') {
      options.delayMs = Number(argv[++index]);
    } else if (argument === '--help' || argument === '-h') {
      options.help = true;
    } else {
      throw new Error(`Unknown argument: ${argument}`);
    }
  }

  if (options.limit !== Infinity && (!Number.isInteger(options.limit) || options.limit < 1)) {
    throw new Error('--limit must be a positive whole number.');
  }
  if (!Number.isFinite(options.delayMs) || options.delayMs < 0) {
    throw new Error('--delay-ms must be zero or a positive number.');
  }

  return options;
}

function printHelp() {
  console.log(`
Pastel Pro Merchants — AI product folder seeder

Usage:
  npm run products:seed -- --dry-run
  npm run products:seed
  npm run products:seed -- --dir "./another-folder" --dry-run

The default folder comes from SEED_PRODUCTS_DIR in .env (./product-images).
An explicit --dir value overrides that setting.

Options:
  --dir, --directory PATH  Override the source folder in .env
  --group-by-folder        Treat each image-containing subfolder as one product
                           and its images as that product's gallery
  --dry-run                Generate AI metadata and check duplicates without
                           uploading images or creating database products
  --limit NUMBER           Process at most this many product groups
  --delay-ms NUMBER        Delay between AI jobs (default: 5500)
  --help                   Show this help

Default behaviour: each image becomes one product. For multiple views of one
product, put those views in a dedicated subfolder and use --group-by-folder.
`);
}

const sleep = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const normalizeName = (value) => String(value || '')
  .normalize('NFKD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

function slugify(value) {
  return normalizeName(value).replaceAll(' ', '-') || 'product';
}

function safeLabel(value) {
  return path.basename(String(value || 'Product').replace(/\.[^.]+$/, ''))
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function imageSignatureMatches(buffer, mime) {
  if (mime === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8;
  if (mime === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (mime === 'image/webp') return buffer.toString('ascii', 8, 12) === 'WEBP';
  if (mime === 'image/avif') return /ftypavif|ftypavis/.test(buffer.toString('ascii', 4, 16));
  return false;
}

async function fingerprintImage(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > MAX_EXISTING_IMAGE_BYTES) {
    throw new Error('Image is empty or larger than the 20 MB fingerprinting limit.');
  }

  const { data, info } = await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    .rotate()
    .resize(9, 8, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.width !== 9 || info.height !== 8 || data.length < 72) {
    throw new Error('Image could not be normalized for duplicate detection.');
  }

  let differenceHash = 0n;
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      if (data[row * 9 + column] > data[row * 9 + column + 1]) {
        differenceHash |= 1n << BigInt(row * 8 + column);
      }
    }
  }

  return {
    sha256: createHash('sha256').update(buffer).digest('hex'),
    differenceHash
  };
}

function hammingDistance(left, right) {
  let value = left ^ right;
  let count = 0;
  while (value) {
    value &= value - 1n;
    count += 1;
  }
  return count;
}

function findDuplicate(fingerprint, index) {
  for (const known of index) {
    if (known.sha256 === fingerprint.sha256) {
      return { match: known, reason: 'exact image match' };
    }
    // A very small dHash distance catches resized/re-encoded copies without
    // broadly rejecting photographs of similar-looking product models.
    if (hammingDistance(known.differenceHash, fingerprint.differenceHash) <= 2) {
      return { match: known, reason: 'near-identical image match' };
    }
  }
  return null;
}

async function walkImages(directory) {
  const output = [];
  async function walk(current) {
    const entries = await readdir(current, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name, 'en', { numeric: true }));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const absolute = path.join(current, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        await walk(absolute);
        continue;
      }
      if (!entry.isFile()) continue;
      const extension = path.extname(entry.name).toLowerCase();
      if (IMAGE_MIME.has(extension)) output.push(absolute);
    }
  }
  await walk(directory);
  return output;
}

function makeGroups(files, root, groupByFolder, limit) {
  const groups = new Map();
  for (const file of files) {
    const relative = path.relative(root, file);
    const parent = path.dirname(relative);
    const useFolder = groupByFolder && parent !== '.';
    const key = useFolder ? parent : relative;
    const label = useFolder ? path.basename(parent) : safeLabel(path.basename(file));
    const group = groups.get(key) || { key, label, files: [] };
    group.files.push(file);
    groups.set(key, group);
  }
  return [...groups.values()].slice(0, limit);
}

async function readCandidate(file) {
  const extension = path.extname(file).toLowerCase();
  const mime = IMAGE_MIME.get(extension);
  const fileStat = await stat(file);
  if (fileStat.size < 1) throw new Error('File is empty.');
  if (fileStat.size > MAX_FILE_BYTES) throw new Error("File exceeds the application's 8 MB per-image upload limit.");

  const buffer = await readFile(file);
  if (!imageSignatureMatches(buffer, mime)) throw new Error('File content does not match its image extension.');

  const metadata = await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata();
  if (!['jpeg', 'png', 'webp', 'avif'].includes(metadata.format)) {
    throw new Error('Only JPG, PNG, WEBP and AVIF product photographs are supported.');
  }
  return {
    path: file,
    filename: path.basename(file),
    mime,
    buffer,
    fingerprint: await fingerprintImage(buffer),
    width: metadata.width,
    height: metadata.height
  };
}

async function fetchTrustedExternalImage(imageUrl) {
  let current;
  try { current = new URL(imageUrl); }
  catch { return null; }

  for (let hop = 0; hop <= 3; hop += 1) {
    if (current.protocol !== 'https:' || !TRUSTED_REMOTE_IMAGE_HOSTS.has(current.hostname.toLowerCase())) {
      throw new Error(`Cannot safely fingerprint an existing product image hosted at ${current.hostname}.`);
    }
    const response = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(20_000),
      headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.3' }
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location || hop === 3) throw new Error('Existing image exceeded the allowed redirect limit.');
      current = new URL(location, current);
      continue;
    }
    if (!response.ok) throw new Error(`Existing image could not be read (HTTP ${response.status}).`);
    const contentType = response.headers.get('content-type') || '';
    const length = Number(response.headers.get('content-length') || 0);
    if (!contentType.toLowerCase().startsWith('image/')) throw new Error('Existing image URL returned a non-image response.');
    if (length > MAX_EXISTING_IMAGE_BYTES) throw new Error('Existing product image exceeds 20 MB.');
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_EXISTING_IMAGE_BYTES) throw new Error('Existing product image is empty or too large.');
    return bytes;
  }
  return null;
}

function cloudinaryOriginalUrl(imageUrl) {
  try {
    const source = new URL(imageUrl);
    const configuredHost = process.env.CLOUDINARY_DELIVERY_BASE_URL
      ? new URL(process.env.CLOUDINARY_DELIVERY_BASE_URL).hostname
      : '';
    if (source.hostname !== 'res.cloudinary.com' && source.hostname !== configuredHost) return '';

    const marker = '/image/upload/';
    const markerIndex = source.pathname.indexOf(marker);
    if (markerIndex < 0) return '';

    const parts = source.pathname.slice(markerIndex + marker.length).split('/').filter(Boolean);
    const versionIndex = parts.findIndex((part) => /^v\d+$/.test(part));
    let originalParts = versionIndex >= 0 ? parts.slice(versionIndex) : parts;
    if (versionIndex < 0) {
      const assetStart = originalParts.findIndex((part) =>
        !/^(?:a_|ar_|b_|c_|dpr_|e_|f_|fl_|g_|h_|l_|o_|q_|r_|t_|u_|w_|x_|y_|z_)/.test(part)
      );
      if (assetStart > 0) originalParts = originalParts.slice(assetStart);
    }
    if (!originalParts.length) return '';

    source.pathname = `${source.pathname.slice(0, markerIndex + marker.length)}${originalParts.join('/')}`;
    return source.toString();
  } catch {
    return '';
  }
}

async function readOneExistingProductImage(imageUrl) {
  try {
    const managed = await getManagedImageBuffer(imageUrl, ['products']);
    if (managed) return managed;
  } catch (error) {
    // A safe public-source fallback below handles legacy external images.
    const parsed = (() => { try { return new URL(imageUrl); } catch { return null; } })();
    if (!parsed || !TRUSTED_REMOTE_IMAGE_HOSTS.has(parsed.hostname.toLowerCase())) throw error;
  }
  const external = await fetchTrustedExternalImage(imageUrl);
  if (!external) throw new Error(`Could not fingerprint existing product image: ${imageUrl.slice(0, 100)}`);
  return external;
}

async function readExistingProductImage(imageUrl) {
  // Cloudinary may store a background-removed/cropped delivery URL in the
  // product record while retaining the untouched source asset. Fingerprint
  // both so re-importing the original photograph is still recognised.
  const candidates = [...new Set([imageUrl, cloudinaryOriginalUrl(imageUrl)].filter(Boolean))];
  const buffers = [];
  const hashes = new Set();
  for (const candidateUrl of candidates) {
    const bytes = await readOneExistingProductImage(candidateUrl);
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (!hashes.has(hash)) {
      hashes.add(hash);
      buffers.push(bytes);
    }
  }
  if (!buffers.length) throw new Error(`Could not fingerprint existing product image: ${imageUrl.slice(0, 100)}`);
  return buffers;
}

function parseGallery(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string' || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savedProductMatchesImport(product, productName, uploadedImages) {
  if (!product || normalizeName(product.name) !== normalizeName(productName)) return false;
  const savedGallery = parseGallery(product.gallery);
  const expectedUrls = uploadedImages.map((image) => image.url);
  return expectedUrls.length > 0
    && savedGallery.length === expectedUrls.length
    && expectedUrls.every((url) => savedGallery.includes(url))
    && product.image_url === expectedUrls[0];
}

async function loadExistingCatalog() {
  const { rows } = await pool.query(`
    SELECT id, name, slug, image_url, gallery
    FROM products
    ORDER BY id
  `);
  const productsByName = new Map();
  const usedSlugs = new Set();
  const imageFingerprints = [];
  const seenImageUrls = new Set();

  for (const product of rows) {
    const normalized = normalizeName(product.name);
    if (normalized) productsByName.set(normalized, product);
    if (product.slug) usedSlugs.add(String(product.slug).toLowerCase());

    const gallery = Array.isArray(product.gallery)
      ? product.gallery
      : (typeof product.gallery === 'string' ? JSON.parse(product.gallery || '[]') : []);
    const urls = [product.image_url, ...(Array.isArray(gallery) ? gallery : [])]
      .filter((value) => typeof value === 'string' && value.trim());

    for (const imageUrl of new Set(urls)) {
      if (seenImageUrls.has(imageUrl)) continue;
      seenImageUrls.add(imageUrl);
      let imageBuffers;
      try {
        imageBuffers = await readExistingProductImage(imageUrl);
      } catch (error) {
        throw new Error(`Duplicate-safety check stopped at product #${product.id} (${product.name}): ${error.message}`);
      }
      if (!imageBuffers.length) {
        throw new Error(`Duplicate-safety check could not read a saved image for ${product.name}. Repair or replace that image before importing; no new products have been created.`);
      }
      for (const bytes of imageBuffers) {
        imageFingerprints.push({ ...(await fingerprintImage(bytes)), productId: product.id, productName: product.name });
      }
    }
  }

  return { productsByName, usedSlugs, imageFingerprints, existingCount: rows.length };
}

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const output = process.stdout;
    if (!input.isTTY || typeof input.setRawMode !== 'function') {
      reject(new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in your environment when running without an interactive terminal.'));
      return;
    }

    let value = '';
    const finish = (error = null) => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      output.write('\n');
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003') return finish(new Error('Cancelled.'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1);
        else value += character;
      }
    };

    output.write(question);
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

async function getCredentials() {
  let email = process.env.SEED_ADMIN_EMAIL?.trim();
  let password = process.env.SEED_ADMIN_PASSWORD;
  if (email && password) return { email, password };

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  email ||= (await new Promise((resolve) => rl.question('Admin email: ', resolve))).trim();
  rl.close();
  password ||= await promptHidden('Admin password (input hidden): ');
  if (!email || !password) throw new Error('Admin email and password are required.');
  return { email, password };
}

function createApiClient(baseUrl, credentials) {
  let token = '';

  async function login() {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(credentials),
      signal: AbortSignal.timeout(30_000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.token) throw new Error(result.error || `Admin login failed (${response.status}).`);
    token = result.token;
  }

  async function request(endpoint, options = {}) {
    const { method = 'GET', bodyFactory = null, body = undefined, headers = {}, retries = 3 } = options;
    let reauthenticated = false;

    for (let attempt = 0; attempt <= retries + 1; attempt += 1) {
      if (!token) await login();
      let response;
      try {
        response = await fetch(`${baseUrl}${endpoint}`, {
          method,
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
            ...headers
          },
          body: bodyFactory ? bodyFactory() : body,
          signal: AbortSignal.timeout(180_000)
        });
      } catch (error) {
        if (attempt >= retries) throw new Error(`Could not reach the Pastel Pro API at ${baseUrl}: ${error.message}`);
        await sleep(Math.min(2_000 * (attempt + 1), 8_000));
        continue;
      }

      if (response.status === 401 && !reauthenticated) {
        token = '';
        reauthenticated = true;
        attempt -= 1;
        continue;
      }

      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        const retryAfter = Number(response.headers.get('retry-after') || 0) * 1000;
        await sleep(Math.max(retryAfter, Math.min(5_000 * (attempt + 1), 20_000)));
        continue;
      }

      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(result.error || `API request failed (${response.status}).`);
        error.status = response.status;
        throw error;
      }
      return result;
    }
    throw new Error(`Request to ${endpoint} did not complete.`);
  }

  return { request };
}

function makeMultipart(group, context, cropBoxes = null) {
  const form = new FormData();
  form.append('context', JSON.stringify(context));
  form.append('imageUrls', '[]');
  if (cropBoxes) form.append('cropBoxes', JSON.stringify(cropBoxes));
  for (const file of group) {
    form.append('file', new Blob([file.buffer], { type: file.mime }), file.filename);
  }
  return form;
}

function uniqueSlug(name, usedSlugs) {
  const base = slugify(name).slice(0, 180) || 'product';
  let slug = base;
  let suffix = 2;
  while (usedSlugs.has(slug.toLowerCase())) {
    const tail = `-${suffix}`;
    slug = `${base.slice(0, 200 - tail.length)}${tail}`;
    suffix += 1;
  }
  usedSlugs.add(slug.toLowerCase());
  return slug;
}

function formatDuplicate(duplicate) {
  const owner = duplicate.match.productName
    ? ` already belongs to “${duplicate.match.productName}”`
    : '';
  return `${duplicate.reason}${owner}`;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) return printHelp();
  if (!options.directory) throw new Error('Set SEED_PRODUCTS_DIR in .env or pass --dir "./product-images".');
  if (typeof FormData === 'undefined' || typeof Blob === 'undefined') {
    throw new Error('This tool requires Node.js 22.12 or newer.');
  }

  const root = path.resolve(options.directory);
  const directoryStat = await stat(root).catch(() => null);
  if (!directoryStat?.isDirectory()) throw new Error(`Image folder does not exist: ${root}`);

  const baseUrl = (process.env.SEED_API_URL || `http://127.0.0.1:${process.env.PORT || 3000}`).replace(/\/$/, '');
  const healthResponse = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!healthResponse?.ok) {
    throw new Error(`The Pastel Pro API is not responding at ${baseUrl}. Start the application with npm start, then run this command again.`);
  }

  const credentials = await getCredentials();
  const api = createApiClient(baseUrl, credentials);
  const settingsResult = await pool.query('SELECT business_name,max_product_images,ai_assistance_enabled FROM business_settings WHERE id=1');
  const settings = settingsResult.rows[0] || {};
  if (settings.ai_assistance_enabled === false) throw new Error('AI assistance is disabled in the Pastel Pro business settings. Enable it before using AI folder seeding.');
  const maxImages = Math.max(1, Number(settings.max_product_images || 5));

  console.log(`\nPastel Pro Merchants — AI product folder seeder`);
  console.log(`Business: ${settings.business_name || 'Pastel Pro Merchants'}`);
  console.log(`Source: ${root}`);
  console.log(`Mode: ${options.dryRun ? 'DRY RUN — no uploads or database writes' : 'IMPORT — products will be uploaded and saved'}`);

  const imagePaths = await walkImages(root);
  if (!imagePaths.length) throw new Error('No JPG, PNG, WEBP or AVIF images were found in the selected folder.');
  const groups = makeGroups(imagePaths, root, options.groupByFolder, options.limit);
  console.log(`Found ${imagePaths.length} supported image(s) in ${groups.length} product group(s).`);
  console.log('Loading current catalog and building the duplicate-image index…');

  const catalog = await loadExistingCatalog();
  console.log(`Indexed ${catalog.existingCount} existing product(s) and ${catalog.imageFingerprints.length} saved image(s).`);

  const result = { discovered: groups.length, created: 0, dryRunReady: 0, skippedDuplicates: 0, skippedFiles: 0, failed: 0 };
  const newImageIndex = [];
  const inputFingerprintIndex = [];
  const createdNames = new Set();

  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    console.log(`\n[${groupIndex + 1}/${groups.length}] ${group.label}`);

    if (group.files.length > maxImages) {
      result.failed += 1;
      console.error(`  Skipped: contains ${group.files.length} images, but this business allows ${maxImages} per product.`);
      continue;
    }

    let candidates;
    try {
      candidates = await Promise.all(group.files.map(readCandidate));
    } catch (error) {
      result.skippedFiles += group.files.length;
      console.error(`  Skipped: ${error.message}`);
      continue;
    }

    const uniqueCandidates = [];
    let imageDuplicate = null;
    for (const candidate of candidates) {
      const duplicateInCatalog = findDuplicate(candidate.fingerprint, catalog.imageFingerprints);
      const duplicateInRun = findDuplicate(candidate.fingerprint, [...inputFingerprintIndex, ...newImageIndex]);
      if (duplicateInCatalog || duplicateInRun) {
        imageDuplicate = duplicateInCatalog || duplicateInRun;
        break;
      }
      const duplicateInGroup = findDuplicate(candidate.fingerprint, uniqueCandidates.map((item) => item.fingerprint));
      if (duplicateInGroup) {
        console.log(`  Removed repeated gallery image: ${candidate.filename}`);
        continue;
      }
      uniqueCandidates.push(candidate);
    }

    if (imageDuplicate) {
      result.skippedDuplicates += 1;
      console.log(`  Skipped duplicate product image: ${formatDuplicate(imageDuplicate)}.`);
      continue;
    }
    if (!uniqueCandidates.length) {
      result.skippedDuplicates += 1;
      console.log('  Skipped: no unique photographs remain.');
      continue;
    }

    const filenameHint = options.groupByFolder ? group.label : safeLabel(uniqueCandidates[0].filename);
    const normalizedHint = normalizeName(filenameHint);
    if (normalizedHint && catalog.productsByName.has(normalizedHint)) {
      result.skippedDuplicates += 1;
      console.log(`  Skipped duplicate product name: ${catalog.productsByName.get(normalizedHint).name}.`);
      continue;
    }
    if (normalizedHint && createdNames.has(normalizedHint)) {
      result.skippedDuplicates += 1;
      console.log('  Skipped: another product in this run already has the same name.');
      continue;
    }

    try {
      if (groupIndex > 0 && options.delayMs > 0) await sleep(options.delayMs);
      const context = {
        name: filenameHint,
        source: 'automated folder seed',
        business_name: settings.business_name || 'Pastel Pro Merchants',
        instruction: 'Generate a complete product draft from the supplied photographs. Treat the file or folder name only as a naming hint. Use existing categories only. Do not invent unsupported specifications.'
      };
      const aiResult = await api.request('/api/admin/ai/product-enrichment', {
        method: 'POST',
        bodyFactory: () => makeMultipart(uniqueCandidates, context)
      });
      const draft = aiResult.draft || {};
      const productName = String(draft.name || '').trim().slice(0, 180);
      const normalizedProductName = normalizeName(productName);
      if (!productName || !normalizedProductName) throw new Error('AI did not return a usable product name.');
      if (!draft.category_id) throw new Error(`AI could not match “${productName}” to an active product category. Add or activate the correct category, then retry.`);

      const matchedProduct = catalog.productsByName.get(normalizedProductName);
      if (matchedProduct || createdNames.has(normalizedProductName)) {
        result.skippedDuplicates += 1;
        console.log(`  Skipped duplicate product: “${productName}” already exists${matchedProduct ? ` as product #${matchedProduct.id}` : ' in this import'}.`);
        continue;
      }

      const slug = uniqueSlug(productName, catalog.usedSlugs);
      console.log(`  AI: ${productName}`);
      console.log(`  Category: ${draft.suggested_category || draft.category_slug || draft.category_id}`);
      console.log(`  Images: ${uniqueCandidates.length}; AI confidence notes: ${Array.isArray(draft.confidence_notes) ? draft.confidence_notes.length : 0}`);

      if (options.dryRun) {
        result.dryRunReady += 1;
        createdNames.add(normalizedProductName);
        inputFingerprintIndex.push(...uniqueCandidates.map((item) => item.fingerprint));
        console.log('  Ready — dry run did not upload or save this product.');
        continue;
      }

      const cropByIndex = new Map((aiResult.crop_suggestions || [])
        .filter((item) => item.source_kind === 'local')
        .map((item) => [Number(item.source_index), item.crop_box || null]));
      const cropBoxes = uniqueCandidates.map((item, index) => cropByIndex.get(index) || null);
      const uploadResult = await api.request('/api/admin/uploads/images', {
        method: 'POST',
        bodyFactory: () => makeMultipart(uniqueCandidates, {}, cropBoxes),
        retries: 0
      });
      const uploadedImages = uploadResult.images || [];
      if (uploadedImages.length !== uniqueCandidates.length || uploadedImages.some((item) => !item.url)) {
        await Promise.allSettled(
          uploadedImages.filter((item) => item?.url)
            .map((image) => deleteManagedImage(image.url, ['products']))
        );
        throw new Error('The image service returned an incomplete upload. Any returned assets were cleaned up; no product record was created.');
      }

      const gallery = uploadedImages.map((image) => image.url);
      const payload = {
        category_id: String(draft.category_id),
        name: productName.slice(0, 180),
        slug,
        short_description: String(draft.short_description || '').slice(0, 300),
        description: String(draft.description || ''),
        seo_title: String(draft.seo_title || '').slice(0, 180),
        seo_description: String(draft.seo_description || '').slice(0, 320),
        alt_text: String(draft.alt_text || '').slice(0, 240),
        gallery,
        image_url: gallery[0] || null,
        specifications: draft.specifications && typeof draft.specifications === 'object' && !Array.isArray(draft.specifications) ? draft.specifications : {},
        tags: Array.isArray(draft.tags) ? draft.tags.map((tag) => String(tag).trim()).filter(Boolean).slice(0, 30) : [],
        price: null,
        currency: 'KES',
        availability: 'available',
        is_featured: false,
        is_published: true
      };

      const recordCreatedProduct = (savedProduct) => {
        result.created += 1;
        createdNames.add(normalizedProductName);
        catalog.productsByName.set(normalizedProductName, savedProduct);
        catalog.usedSlugs.add(slug.toLowerCase());
        newImageIndex.push(...uniqueCandidates.map((item) => ({ ...item.fingerprint, productName })));
        console.log(`  Saved: ${savedProduct.name || productName} · ${savedProduct.sku || 'PPM code assigned'} · product #${savedProduct.id || 'created'}.`);
      };

      try {
        const created = await api.request('/api/admin/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          retries: 0
        });
        recordCreatedProduct(created.product || {});
      } catch (error) {
        // A database commit can succeed even if the HTTP response is lost.
        // Reconcile by slug and uploaded gallery before deleting any image.
        let committedProduct = null;
        try {
          const { rows } = await pool.query(
            'SELECT id,name,slug,sku,image_url,gallery,category_id FROM products WHERE slug=$1 LIMIT 1',
            [slug]
          );
          committedProduct = rows[0] || null;
        } catch (reconcileError) {
          throw new Error(`${error.message} The save outcome could not be verified (${reconcileError.message}); uploaded images were retained to avoid deleting assets that may be referenced by a committed product.`);
        }

        if (savedProductMatchesImport(committedProduct, productName, uploadedImages)) {
          console.warn('  The API response was inconclusive, but the matching product record is present in the database.');
          recordCreatedProduct(committedProduct);
        } else {
          for (const image of uploadedImages) {
            try { await deleteManagedImage(image.url, ['products']); }
            catch (cleanupError) { console.warn(`  Warning: uploaded image cleanup failed: ${cleanupError.message}`); }
          }
          throw error;
        }
      }
    } catch (error) {
      result.failed += 1;
      console.error(`  Failed: ${error.message}`);
    }
  }

  console.log('\nImport summary');
  console.log(`  Product groups scanned: ${result.discovered}`);
  console.log(`  Products created:       ${result.created}`);
  if (options.dryRun) console.log(`  Ready in dry run:       ${result.dryRunReady}`);
  console.log(`  Duplicate skips:        ${result.skippedDuplicates}`);
  console.log(`  Invalid files skipped:  ${result.skippedFiles}`);
  console.log(`  Failed groups:          ${result.failed}`);
  console.log(options.dryRun
    ? '\nDry run complete. No images were uploaded and no product records were written.'
    : '\nFolder seeding complete. Product codes were assigned by the existing product-save endpoint.');
  if (result.failed > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(`\n[product seed] ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => {});
  });
