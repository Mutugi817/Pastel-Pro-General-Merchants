import { readdir, readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { spawnSync } from 'node:child_process';

/** Fast source-level validation that does not require a running database. */
async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory() && !['node_modules','dist'].includes(entry.name)) files.push(...await walk(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}
const files = await walk('src');
for (const file of files.filter(path => extname(path) === '.js')) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) { console.error(result.stderr); process.exit(1); }
}
const allFiles = await walk('.');
const svgFiles = allFiles.filter(path => extname(path).toLowerCase() === '.svg');
if (svgFiles.length) { console.error('SVG files are not permitted:', svgFiles); process.exit(1); }
const approvedInlineSvg = new Set([
  'frontend/src/components/BrandIcons.jsx',
  'src/modules/marketing/socialPosterRoutes.js'
]);
for (const file of allFiles.filter(path => ['.jsx','.html','.css','.js'].includes(extname(path)) && !path.endsWith('scripts/check.js'))) {
  const content = await readFile(file, 'utf8');
  if (/<svg\b|data:image\/svg\+xml/i.test(content) && !approvedInlineSvg.has(file)) {
    console.error(`Inline SVG markup found outside the approved social-brand icon component: ${file}`);
    process.exit(1);
  }
}
const pdfSource = await readFile('src/modules/documents/routes.js', 'utf8');
const pdfRequired = [
  ['measureProductCard helper', /function\s+measureProductCard\s*\(/],
  ['continuous-flow drawProductCard helper', /async\s+function\s+drawProductCard\s*\(/],
  ['measured product-card call', /measureProductCard\(\s*doc,\s*product,\s*settings\)/],
  ['continuous product drawing call', /await\s+drawProductCard\(\s*doc,\s*product,\s*layout,\s*settings,\s*\{/],
  ['clickable PDF text links', /function\s+drawPdfLink\s*\([\s\S]*?doc\.link\(/],
  ['category-group headings', /drawCategoryHeading\(category\.name\)/],
  ['automatic product pagination', /ensureSpace\(height\s*=\s*26\)/],
  ['complete text chunking', /takeTextChunk\(\s*doc,\s*remaining/],
  ['product slug for direct link', /slug:\s*safeText\(product\.slug\)/],
  ['transparent-background friendly product photo rendering', /getManagedImageBuffer\(\s*imageUrl,\s*\['products',\s*'branding'\]\s*\)/],
  ['Cloudinary product image host support', /'res\.cloudinary\.com'/],
  ['Cloudinary derivative/original image fallbacks', /cloudinaryImageCandidates\(imageUrl\)/],
  ['visible image-load diagnostics', /\[catalog:pdf\] Product\/artwork image could not be loaded/],
  ['full product short description', /shortDescription/],
  ['full product search metadata', /seoDescription/],
  ['configurable cover artwork', /settings\.catalog_cover_image/],
  ['configurable closing artwork', /settings\.catalog_closing_image/]
];
for (const [label, pattern] of pdfRequired) {
  if (!pattern.test(pdfSource)) {
    console.error(`PDF generator regression: missing ${label}.`);
    process.exit(1);
  }
}
if (/drawPdfButton|startContinuationPage|PRODUCT DETAILS\s+\/\s+CONTINUED/.test(pdfSource)) {
  console.error('PDF generator regression: large button CTAs or product continuation-page layout remain.');
  process.exit(1);
}
const productProfileStart = pdfSource.indexOf('async function drawProductCard');
const productProfileEnd = pdfSource.indexOf('export default async function documentRoutes', productProfileStart);
const productProfileSource = pdfSource.slice(productProfileStart, productProfileEnd);
if (/drawPdfButton|startContinuationPage|VIEW PRODUCT ONLINE|categoryImage|category_image|ellipsis:\s*true|limitedText\(/i.test(productProfileSource)) {
  console.error('PDF product profiles must use complete text, continuous flow, text links and no category artwork.');
  process.exit(1);
}

const pdfRemovedSections = [
  ['search listing title', /section\(['"]Search listing title['"]/i],
  ['search listing description', /section\(['"]Search listing description['"]/i],
  ['main image description', /section\(['"]Main image description['"]/i]
];
for (const [label, pattern] of pdfRemovedSections) {
  if (pattern.test(pdfSource)) {
    console.error(`PDF generator regression: ${label} must not appear in the downloadable catalog.`);
    process.exit(1);
  }
}
const seedSource = await readFile('scripts/seed-products-from-folder.js', 'utf8');
for (const [label, pattern] of [
  ['folder scanning', /async function walkImages\(/],
  ['existing product duplicate checks', /loadExistingCatalog\(/],
  ['SHA-256 image fingerprints', /createHash\('sha256'\)/],
  ['perceptual duplicate detection', /hammingDistance\(/],
  ['same AI product-enrichment endpoint as the admin form', /api\/admin\/ai\/product-enrichment/],
  ['same managed image-upload endpoint as the admin form', /api\/admin\/uploads\/images/],
  ['existing product creation endpoint and generated PPM codes', /api\/admin\/products/]
]) {
  if (!pattern.test(seedSource)) {
    console.error(`Product folder seeder regression: missing ${label}.`);
    process.exit(1);
  }
}
for (const [label, pattern] of [
  ['Cloudinary original-source duplicate checks', /cloudinaryOriginalUrl\(/],
  ['ambiguous product-save reconciliation', /savedProductMatchesImport\(/],
  ['non-retried image upload', /api\/admin\/uploads\/images[\s\S]{0,260}retries:\s*0/],
  ['non-retried product creation', /api\/admin\/products[\s\S]{0,260}retries:\s*0/],
  ['cleanup of uploaded images after an incomplete batch', /deleteManagedImage\(image\.url, \['products'\]\)/]
]) {
  if (!pattern.test(seedSource)) {
    console.error(`Product folder seeder safety regression: missing ${label}.`);
    process.exit(1);
  }
}
const uploadSource = await readFile('src/modules/products/management.js', 'utf8');
if (!/asset === 'logo'[\s\S]{0,260}imagePipeline\.trim/.test(uploadSource)) {
  console.error('Brand logo upload regression: transparent canvas trimming is missing.');
  process.exit(1);
}
if (!/deleteManagedImage/.test(uploadSource)
  || !/Promise\.allSettled/.test(uploadSource)) {
  console.error('Product image upload regression: partial batch failure cleanup is missing.');
  process.exit(1);
}
const posterRouteSource = await readFile('src/modules/marketing/socialPosterRoutes.js', 'utf8');
const serverSource = await readFile('src/server.js', 'utf8');
const adminSource = await readFile('frontend/src/pages/Admin.jsx', 'utf8');
if (!/socialPosterRoutes/.test(serverSource) || !/authenticateAdmin:\s*\[app\.authenticate\]/.test(serverSource)
  || !/ProductPosterGenerator/.test(adminSource) || !/logo_url/.test(posterRouteSource)) {
  console.error('Social poster integration regression: route, admin authentication, product action or uploaded-logo support is missing.');
  process.exit(1);
}
const shellBrandSource = await readFile('frontend/src/components/Shell.jsx', 'utf8');
if (!/has-custom-brand-logo/.test(shellBrandSource)
  || !/brand-lockup-image/.test(shellBrandSource)
  || !/logoBox/.test(posterRouteSource)
  || !/brandFallback\s*=\s*logoUploaded\s*\?\s*''/.test(posterRouteSource)
  || !/if \(logo\)/.test(pdfSource)) {
  console.error('Complete brand-logo integration regression: uploaded wordmark should replace duplicated business-name/tagline text across the storefront, poster and PDF.');
  process.exit(1);
}
for (const [label, pattern] of [
  ['WhatsApp Status 1080x1920 canvas', /story:\s*\{[\s\S]*?width:\s*1080,\s*height:\s*1920/],
  ['portrait feed 1080x1350 canvas', /feed:\s*\{[\s\S]*?width:\s*1080,\s*height:\s*1350/],
  ['square 1080x1080 canvas', /square:\s*\{[\s\S]*?width:\s*1080,\s*height:\s*1080/],
  ['original first-generation cream poster background', /linearGradient id="paper"[\s\S]*?stop-color="#FFFEFC"/],
  ['original rounded product panel, without an arch', /<rect x="\$\{hero\.x\}" y="\$\{hero\.y\}"[\s\S]*?fill="#FFFEFC"/],
  ['category pill and product title hierarchy', /layout\.category\.x[\s\S]*?layout\.title\.y/],
  ['soft cut-out grounding shadow', /\.tint\(\{ r: 37, g: 39, b: 40 \}\)[\s\S]*?\.blur\(/],
  ['product rendered above its shadow', /input:\s*shadowArtwork[\s\S]*?input:\s*productArtwork/],
  ['original first product-poster UI label', /PASTEL PRO PRODUCT POSTER/],
  ['product name headline and description hierarchy', /layout\.title\.y[\s\S]*?layout\.description/],
  ['owner call and WhatsApp contact fallback', /const configuredPhone = '0721589043'/],
  ['genuine transparent product alpha validation', /loadTransparentProductImage\(productImageUrls\(product\)\)/],
  ['full uploaded logo replaces duplicated business-name copy', /brandFallback\s*=\s*logoUploaded\s*\?\s*''/]
]) {
  const source = label === 'original first product-poster UI label'
    ? await readFile('frontend/src/components/ProductPosterGenerator.jsx', 'utf8')
    : posterRouteSource;
  if (!pattern.test(source)) {
    console.error(`Social poster design regression: missing ${label}.`);
    process.exit(1);
  }
}

for (const [label, pattern] of [
  ['authenticated multi-product ZIP poster endpoint', /api\/admin\/products\/social-posters\/bulk[\s\S]*?createStoreZip\(entries\)/],
  ['bulk selection supports up to 250 products', /maxItems:\s*250/],
  ['poster selection state in product library', /selectedPosterIds/],
  ['select all visible products control', /Select all \{filteredProducts\.length\} shown/],
  ['bulk poster ZIP download action', /downloadSelectedPosters/],
  ['product poster action uses icon-only title tooltip', /ProductPosterGenerator product=\{p\} className=\"admin-action-icon\"/],
  ['each poster format uses one platform icon', /function PlatformMark\(\{ platform, name \}\)[\s\S]*?brand=\{platform\}/],
  ['poster formats identify their main platform separately', /platform:\s*'whatsapp'[\s\S]*?platform:\s*'instagram'[\s\S]*?platform:\s*'facebook'/]
]) {
  const source = label.includes('select all') || label.includes('selection state') || label.includes('bulk poster ZIP') || label.includes('product poster action')
    ? adminSource
    : label.includes('platform icon') || label.includes('main platform')
      ? await readFile('frontend/src/components/ProductPosterGenerator.jsx', 'utf8')
      : posterRouteSource;
  if (!pattern.test(source)) {
    console.error(`Social poster batch feature regression: missing ${label}.`);
    process.exit(1);
  }
}

const posterUiSource = await readFile('frontend/src/components/ProductPosterGenerator.jsx', 'utf8');
if (/platforms\.map\(/.test(posterUiSource) || /<PlatformMarks\b/.test(posterUiSource)) {
  console.error('Social poster format selector regression: a format must display one platform icon, not several logos together.');
  process.exit(1);
}

const aiSource = await readFile('src/modules/ai/routes.js', 'utf8');
const storageSource = await readFile('src/utils/storage.js', 'utf8');
if (!/cropBoxes/.test(uploadSource) || !/crop_suggestions/.test(aiSource)
  || !/cloudinarySource/.test(uploadSource) || !/cloudinaryCrop/.test(uploadSource)) {
  console.error('AI crop pipeline regression: validated crop suggestions, full-frame source retention or crop coordinates are missing.');
  process.exit(1);
}
if (!/effect:\s*'background_removal'/.test(storageSource) || !/eager:\s*\[/.test(storageSource)) {
  console.error('Cloudinary eager background-removal transformation is missing.');
  process.exit(1);
}

const frontendPackage = JSON.parse(await readFile('frontend/package.json', 'utf8'));
if (!frontendPackage.dependencies?.['simple-icons']) {
  console.error('The social brand icon package is missing from frontend dependencies.');
  process.exit(1);
}
const storefrontSource = await readFile('frontend/src/pages/Storefront.jsx', 'utf8');
if (!/URLSearchParams\(window\.location\.search\)\.get\('category'\)/.test(storefrontSource)) {
  console.error('PDF category links regression: storefront does not read the category query parameter.'); process.exit(1);
}

const productImageHelperSource = await readFile('frontend/src/lib/product-images.js', 'utf8');
const productCardSource = await readFile('frontend/src/components/ProductCard.jsx', 'utf8');
const productDetailSource = await readFile('frontend/src/pages/ProductDetail.jsx', 'utf8');
if (!/resolveProductImageUrl/.test(productImageHelperSource)
  || !/e_background_removal/.test(productImageHelperSource)
  || !/resolveProductImageUrl/.test(productCardSource)
  || !/resolveProductImageUrl/.test(productDetailSource)) {
  console.error('Transparent product-image delivery regression: storefront product surfaces are not using Cloudinary background-removal URLs.');
  process.exit(1);
}
if (!/folder === 'products'[\s\S]{0,100}CLOUDINARY_BACKGROUND_REMOVAL/.test(storageSource)
  || !/background removal failed/i.test(storageSource)
  || !/loadTransparentProductImage/.test(posterRouteSource)) {
  console.error('Transparent image safety regression: product uploads or social posters can silently use opaque source images.');
  process.exit(1);
}
const envExample = await readFile('.env.example', 'utf8');
if (/postgres\\?:\/\//i.test(envExample)
  || /\[[^\]]+\]\([^)]*\)/.test(envExample)
  || !/^SEED_PRODUCTS_DIR=/m.test(envExample)
  || !/^CLOUDINARY_BACKGROUND_REMOVAL=true$/m.test(envExample)) {
  console.error('Environment example regression: expected a clean PostgreSQL URL, configured seed folder and Cloudinary background removal setting.');
  process.exit(1);
}

console.log(`Source checks passed (${files.length} backend JavaScript files). PDF artwork/link checks passed; no standalone SVG assets found; inline SVG is limited to local social-brand artwork and the server-side poster rasterization source.`);
