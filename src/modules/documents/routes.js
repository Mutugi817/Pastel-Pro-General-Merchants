
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { getManagedImageBuffer } from '../../utils/storage.js';

const require = createRequire(import.meta.url);

// QR generation is optional at runtime. Install `qrcode` to enable printed
// product and contact QR codes; the PDF still generates without it.
let QRCode = null;
try {
  QRCode = require('qrcode');
} catch {
  console.info('[catalog:pdf] Optional qrcode package not installed; QR images will be omitted.');
}

const IMAGE_HOSTS = new Set([
  'cdn.pixabay.com',
  'images.unsplash.com',
  'images.pexels.com',
  'res.cloudinary.com',
  'imagedelivery.net'
]);

const MAX_CATALOG_IMAGE_BYTES = 28 * 1024 * 1024;

const PAGE = {
  width: 595.28,
  height: 841.89,
  margin: 42
};

const imageCache = new Map();
const imageMetadataCache = new WeakMap();

const COLORS = {
  ink: '#1E252A',
  muted: '#46515A',
  orange: '#F07828',
  orangeDark: '#A8430C',
  cream: '#F7F4EF',
  line: '#E5E0D9',
  charcoal: '#20262B',
  white: '#FFFFFF',
  pale: '#F3F0EB',
  slate: '#39434A',
  light: '#FDFCFB'
};

const DEFAULT_CATALOG_IMAGES = {
  // Without a configured cover photograph, the catalogue uses its charcoal field.
  cover: '',
  // Modern bathroom interior by Puscas Adryan, available under the Unsplash License.
  // https://unsplash.com/photos/modern-bathroom-with-glass-shower-and-vanity-sAjlPnz0QL4
  about: 'https://images.unsplash.com/photo-1771239048293-72abf673adb2?auto=format&fit=crop&fm=jpg&ixlib=rb-4.1.0&q=85&w=2000',
  closing: 'https://cdn.pixabay.com/photo/2018/04/24/07/15/bathroom-3346387_1280.jpg'
};

// ---------------------------------------------------------
// FONT CONFIGURATION
// ---------------------------------------------------------

function firstFontFile(candidates) {
  return candidates.find(
    (file) => file && existsSync(file)
  ) || '';
}

const windowsFonts = join(
  process.env.WINDIR || process.env.SystemRoot || 'C:\\Windows',
  'Fonts'
);

const userFonts = join(
  homedir(),
  '.local',
  'share',
  'fonts'
);

const georgiaRegular = firstFontFile([
  process.env.PDF_GEORGIA_REGULAR_PATH,
  join(windowsFonts, 'georgia.ttf'),
  join(windowsFonts, 'Georgia.ttf'),
  '/Library/Fonts/Georgia.ttf',
  '/System/Library/Fonts/Supplemental/Georgia.ttf',
  '/usr/share/fonts/truetype/msttcorefonts/georgia.ttf',
  join(userFonts, 'Georgia.ttf'),
  join(homedir(), '.fonts', 'Georgia.ttf')
]);

const georgiaBold = firstFontFile([
  process.env.PDF_GEORGIA_BOLD_PATH,
  join(windowsFonts, 'georgiab.ttf'),
  join(windowsFonts, 'Georgia Bold.ttf'),
  '/Library/Fonts/Georgia Bold.ttf',
  '/System/Library/Fonts/Supplemental/Georgia Bold.ttf',
  '/usr/share/fonts/truetype/msttcorefonts/georgiab.ttf',
  join(userFonts, 'Georgia-Bold.ttf'),
  join(homedir(), '.fonts', 'Georgia-Bold.ttf')
]);

const notoRegular = firstFontFile([
  '/usr/share/fonts/truetype/noto/NotoSerif-Regular.ttf',
  '/usr/share/fonts/truetype/noto/NotoSerif.ttf'
]);

const notoBold = firstFontFile([
  '/usr/share/fonts/truetype/noto/NotoSerif-Bold.ttf'
]);

const headingRegularFile = georgiaRegular || notoRegular;

const headingBoldFile = georgiaBold || (
  georgiaRegular ? georgiaRegular : notoBold
);

const PDF_HEADING_REGULAR = headingRegularFile
  ? 'PastelProHeadingRegular'
  : 'Times-Roman';

const PDF_HEADING_BOLD = headingBoldFile
  ? 'PastelProHeadingBold'
  : 'Times-Bold';

const PDF_HEADING_FAMILY = georgiaRegular
  ? 'Georgia'
  : notoRegular && headingBoldFile
    ? 'Noto Serif'
    : 'Times';

function registerPdfHeadingFonts(doc) {
  if (headingRegularFile) {
    doc.registerFont(
      PDF_HEADING_REGULAR,
      headingRegularFile
    );
  }

  if (headingBoldFile) {
    doc.registerFont(
      PDF_HEADING_BOLD,
      headingBoldFile
    );
  }

  console.info(
    `[catalog:pdf] Heading font: ${PDF_HEADING_FAMILY}`
  );
}

// ---------------------------------------------------------
// GENERAL HELPERS
// ---------------------------------------------------------

function safeText(value, fallback = '') {
  return String(value ?? fallback).trim();
}

function parseJson(value, fallback) {
  if (value && typeof value === 'object') {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }

  return fallback;
}

function printable(value) {
  if (value == null || value === '') {
    return '';
  }

  if (Array.isArray(value)) {
    return value
      .map(printable)
      .filter(Boolean)
      .join(', ');
  }

  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, item]) =>
        `${key}: ${printable(item)}`
      )
      .join(', ');
  }

  return String(value).trim();
}

function titleCase(value) {
  return String(value || '')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (character) =>
      character.toUpperCase()
    );
}

function normaliseWebsite(value) {
  const raw = safeText(value);

  if (!raw) return '';

  try {
    const url = new URL(
      /^https?:\/\//i.test(raw)
        ? raw
        : `https://${raw}`
    );

    if (!['http:', 'https:'].includes(url.protocol)) {
      return '';
    }

    url.hash = '';

    return url.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

function websitePath(base, pathname = '/') {
  if (!base) return '';

  try {
    return new URL(pathname, `${base}/`).toString();
  } catch {
    return '';
  }
}

function whatsappLink(number, message = '') {
  let digits = String(number || '').replace(/\D/g, '');

  if (
    digits.length === 10
    && digits.startsWith('0')
  ) {
    digits = `254${digits.slice(1)}`;
  } else if (
    digits.length === 9
    && /^[17]/.test(digits)
  ) {
    digits = `254${digits}`;
  }

  if (digits.length < 9) return '';

  return `https://wa.me/${digits}${
    message
      ? `?text=${encodeURIComponent(message)}`
      : ''
  }`;
}

/**
 * Returns an absolute public product URL suitable for WhatsApp link previews.
 * Set CATALOG_PRODUCT_URL_TEMPLATE to match the public website route, for
 * example: https://example.com/products/{slug}.
 *
 * WhatsApp builds the image preview from the product page's Open Graph tags;
 * a wa.me link cannot directly attach an image file to a message.
 */
function productPublicUrl(product, settings) {
  const website = normaliseWebsite(settings.website);
  const slug = safeText(product.slug);
  const productId = safeText(product.id);

  const template = safeText(
    process.env.CATALOG_PRODUCT_URL_TEMPLATE
      || settings.catalog_product_url_template
      || settings.product_url_template
  );

  if (template) {
    const expanded = template
      .replaceAll('{slug}', encodeURIComponent(slug))
      .replaceAll('{id}', encodeURIComponent(productId));

    try {
      const parsed = new URL(expanded, website || undefined);

      return ['http:', 'https:'].includes(parsed.protocol)
        ? parsed.toString()
        : '';
    } catch {
      return '';
    }
  }

  if (website && slug) {
    return websitePath(
      website,
      `/products/${encodeURIComponent(slug)}`
    );
  }

  const gallery = parseJson(product.gallery, []);

  const imageUrl = safeText(
    product.image_url
      || (Array.isArray(gallery) ? gallery[0] : '')
  );

  if (imageUrl) {
    try {
      const parsed = new URL(imageUrl, website || undefined);

      return ['http:', 'https:'].includes(parsed.protocol)
        ? parsed.toString()
        : '';
    } catch {
      return '';
    }
  }

  return website || '';
}

function productShortDescription(product) {
  return safeText(product.short_description);
}

function imageHeight(
  doc,
  text,
  width,
  font = 'Helvetica',
  fontSize = 8.5,
  extra = {}
) {
  if (!text) return 0;

  return doc.heightOfString(String(text), {
    width,
    font,
    fontSize,
    lineGap: 2,
    paragraphGap: 2,
    ...extra
  });
}

function drawPdfLink(
  doc,
  label,
  x,
  y,
  url,
  options = {}
) {
  if (!url) return false;

  const font = options.font || 'Helvetica-Bold';
  const fontSize = options.fontSize || 9;
  const color = options.color || COLORS.orangeDark;

  doc
    .font(font)
    .fontSize(fontSize)
    .fillColor(color)
    .text(label, x, y, {
      underline: true,
      lineBreak: false,
      continued: false
    });

  const width = Math.min(
    options.maxWidth || 190,
    Math.max(
      18,
      doc.widthOfString(label, {
        font,
        fontSize
      }) + 3
    )
  );

  doc.link(
    x,
    y - 1,
    width,
    fontSize + 5,
    url
  );

  return true;
}

// ---------------------------------------------------------
// LOGO DRAWING
// ---------------------------------------------------------

function drawLogoWithBacking(
  doc,
  logo,
  x,
  y,
  width,
  height,
  options = {}
) {
  if (!logo) return false;

  const padding = options.padding ?? 5;
  const radius = options.radius ?? 4;

  const backgroundOpacity =
    options.backgroundOpacity ?? 0.6;

  const backgroundColor =
    options.backgroundColor || COLORS.white;

  const backgroundX = x - padding;
  const backgroundY = y - padding;

  const backgroundWidth =
    width + padding * 2;

  const backgroundHeight =
    height + padding * 2;

  doc.save()
    .roundedRect(
      backgroundX,
      backgroundY,
      backgroundWidth,
      backgroundHeight,
      radius
    )
    .fillOpacity(backgroundOpacity)
    .fill(backgroundColor)
    .restore();

  doc.image(
    logo,
    x,
    y,
    {
      fit: [width, height],
      align: 'left',
      valign: 'center'
    }
  );

  return true;
}

// ---------------------------------------------------------
// CLOUDINARY IMAGE URL HANDLING
// ---------------------------------------------------------

function cloudinaryTransparentUrl(imageUrl) {
  if (
    typeof imageUrl !== 'string'
    || !imageUrl.trim()
  ) {
    return imageUrl;
  }

  try {
    const url = new URL(imageUrl);

    const cloudinaryHost =
      url.hostname === 'res.cloudinary.com'
      || (
        process.env.CLOUDINARY_DELIVERY_BASE_URL
        && url.hostname === new URL(
          process.env.CLOUDINARY_DELIVERY_BASE_URL
        ).hostname
      );

    if (
      !cloudinaryHost
      || !url.pathname.includes('/image/upload/')
    ) {
      return imageUrl;
    }

    const marker = '/image/upload/';
    const markerIndex = url.pathname.indexOf(marker);

    const prefix = url.pathname.slice(
      0,
      markerIndex + marker.length
    );

    const parts = url.pathname
      .slice(markerIndex + marker.length)
      .split('/')
      .filter(Boolean);

    const versionIndex = parts.findIndex(
      (part) => /^v\d+$/.test(part)
    );

    const isTransform = (part) =>
      /^(?:a_|ar_|b_|c_|dpr_|e_|f_|fl_|g_|h_|l_|o_|q_|r_|t_|u_|w_|x_|y_|z_)/.test(
        part
      );

    const firstAssetPart = parts.findIndex(
      (part) => !isTransform(part)
    );

    const assetIndex = versionIndex >= 0
      ? versionIndex
      : Math.max(0, firstAssetPart);

    const transforms = parts
      .slice(0, assetIndex)
      .map((part) =>
        part
          .split(',')
          .filter((token) =>
            token !== 'e_background_removal'
            && !/^f_/.test(token)
          )
          .join(',')
      )
      .filter(Boolean);

    const asset = parts.slice(assetIndex);

    if (!asset.length) return imageUrl;

    url.pathname = `${prefix}${[
      ...transforms,
      'e_background_removal,f_png',
      ...asset
    ].join('/')}`;

    return url.toString();
  } catch {
    return imageUrl;
  }
}

function productImages(product) {
  const gallery = parseJson(product.gallery, []);

  const ordered = [
    product.image_url,
    ...(Array.isArray(gallery) ? gallery : [])
  ]
    .filter(
      (item) =>
        typeof item === 'string'
        && item.trim()
    )
    .map((imageUrl) =>
      process.env.CATALOG_REMOVE_IMAGE_BACKGROUNDS === 'true'
        ? cloudinaryTransparentUrl(imageUrl)
        : imageUrl
    );

  return [...new Set(ordered)];
}

// ---------------------------------------------------------
// IMAGE SECURITY AND STORAGE
// ---------------------------------------------------------

function trustedImageHost(url) {
  const host = url.hostname.toLowerCase();

  if (
    IMAGE_HOSTS.has(host)
    || host.endsWith('.imagedelivery.net')
  ) {
    return true;
  }

  for (const envName of [
    'CLOUDINARY_DELIVERY_BASE_URL',
    'CF_IMAGES_DELIVERY_BASE_URL',
    'R2_PUBLIC_BASE_URL'
  ]) {
    const configured = process.env[envName];

    if (!configured) continue;

    try {
      if (
        new URL(configured).hostname.toLowerCase() === host
      ) {
        return true;
      }
    } catch {
      // Ignore malformed optional settings.
    }
  }

  return false;
}

function cloudinaryImageCandidates(rawUrl) {
  try {
    const source = new URL(rawUrl);

    const customCloudinaryHost = (() => {
      try {
        return process.env.CLOUDINARY_DELIVERY_BASE_URL
          && new URL(
            process.env.CLOUDINARY_DELIVERY_BASE_URL
          ).hostname === source.hostname;
      } catch {
        return false;
      }
    })();

    if (
      source.hostname !== 'res.cloudinary.com'
      && !customCloudinaryHost
    ) {
      return [];
    }

    const marker = '/image/upload/';
    const markerIndex = source.pathname.indexOf(marker);

    if (markerIndex < 0) return [];

    const prefix = source.pathname.slice(
      0,
      markerIndex + marker.length
    );

    const parts = source.pathname
      .slice(markerIndex + marker.length)
      .split('/')
      .filter(Boolean);

    const versionIndex = parts.findIndex(
      (part) => /^v\d+$/.test(part)
    );

    let transformEnd = versionIndex;

    if (transformEnd < 0) {
      transformEnd = parts.findIndex(
        (part) =>
          !/^(?:a_|ar_|b_|c_|dpr_|e_|f_|fl_|g_|h_|l_|o_|q_|r_|t_|u_|w_|x_|y_|z_)/.test(
            part
          )
      );

      if (transformEnd < 0) {
        transformEnd = parts.length;
      }
    }

    const transforms = parts.slice(
      0,
      transformEnd
    );

    const assetPath = parts.slice(transformEnd);

    if (!assetPath.length) {
      return [source];
    }

    const candidate = (segments) => {
      const url = new URL(source.toString());

      url.pathname = `${prefix}${segments.join('/')}`;

      return url;
    };

    const requested = source;

    const resizedDerivative = candidate([
      ...transforms,
      'c_limit,w_2400,q_auto,f_png',
      ...assetPath
    ]);

    const original = candidate(assetPath);

    const isBackgroundRemoved =
      source.pathname.includes('e_background_removal');

    const list = isBackgroundRemoved
      ? [requested, resizedDerivative]
      : [requested, resizedDerivative, original];

    return [
      ...new Map(
        list.map((url) => [
          url.toString(),
          url
        ])
      ).values()
    ];
  } catch {
    return [];
  }
}

async function fetchRemoteCatalogImage(url) {
  let current = new URL(url.toString());
  let response;

  for (let hop = 0; hop <= 4; hop += 1) {
    if (
      current.protocol !== 'https:'
      || !trustedImageHost(current)
    ) {
      throw new Error(
        `Image redirect target is not an approved HTTPS host: ${current.hostname}`
      );
    }

    for (let attempt = 0; attempt < 3; attempt += 1) {
      response = await fetch(current, {
        redirect: 'manual',
        signal: AbortSignal.timeout(20_000),
        headers: {
          'User-Agent': 'PastelProCatalog/1.0',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5'
        }
      });

      if (
        ![420, 423].includes(response.status)
        || attempt === 2
      ) {
        break;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, 500 * (attempt + 1))
      );
    }

    if (
      ![301, 302, 303, 307, 308].includes(
        response.status
      )
    ) {
      break;
    }

    const location = response.headers.get('location');

    if (!location) {
      throw new Error(
        `Image server returned HTTP ${response.status} without a redirect target.`
      );
    }

    current = new URL(location, current);

    if (hop === 4) {
      throw new Error(
        'Image server exceeded the allowed redirect limit.'
      );
    }
  }

  if (!response?.ok) {
    throw new Error(
      `Image server responded with HTTP ${response?.status || 'unknown'}.`
    );
  }

  const declaredLength = Number(
    response.headers.get('content-length') || 0
  );

  if (declaredLength > MAX_CATALOG_IMAGE_BYTES) {
    throw new Error(
      `Image is larger than ${Math.round(MAX_CATALOG_IMAGE_BYTES / 1024 / 1024)} MB.`
    );
  }

  const bytes = Buffer.from(
    await response.arrayBuffer()
  );

  if (!bytes.length) {
    throw new Error('Image server returned an empty file.');
  }

  if (bytes.length > MAX_CATALOG_IMAGE_BYTES) {
    throw new Error(
      `Downloaded image is larger than ${Math.round(MAX_CATALOG_IMAGE_BYTES / 1024 / 1024)} MB.`
    );
  }

  return bytes;
}

async function loadCatalogImage(imageUrl, options = {}) {
  if (!imageUrl) return null;

  const trimTransparent =
    options.trimTransparent === true;

  const cacheKey = `${imageUrl}|trim:${
    trimTransparent ? 'yes' : 'no'
  }`;

  if (imageCache.has(cacheKey)) {
    return imageCache.get(cacheKey);
  }

  const pending = (async () => {
    const failures = [];
    let sourceBytes = null;

    try {
      sourceBytes = await getManagedImageBuffer(
        imageUrl,
        ['products', 'branding']
      );
    } catch (error) {
      failures.push(
        `managed storage: ${error.message}`
      );
    }

    if (!sourceBytes) {
      let candidates = [];

      try {
        const parsed = new URL(imageUrl);

        if (
          parsed.protocol === 'https:'
          && trustedImageHost(parsed)
        ) {
          const isCloudinary =
            parsed.hostname === 'res.cloudinary.com'
            || (
              process.env.CLOUDINARY_DELIVERY_BASE_URL
              && parsed.hostname === new URL(
                process.env.CLOUDINARY_DELIVERY_BASE_URL
              ).hostname
            );

          candidates = isCloudinary
            ? cloudinaryImageCandidates(imageUrl)
            : [parsed];
        }
      } catch (error) {
        failures.push(
          `URL parsing: ${error.message}`
        );
      }

      for (const candidate of candidates) {
        try {
          sourceBytes = await fetchRemoteCatalogImage(
            candidate
          );

          break;
        } catch (error) {
          failures.push(
            `${candidate.hostname}: ${error.message}`
          );
        }
      }
    }

    if (
      !sourceBytes
      && imageUrl.startsWith('/uploads/')
    ) {
      failures.push(
        'local upload was not found in the configured uploads directory'
      );
    }

    if (!sourceBytes) {
      const parsed = (() => {
        try {
          return new URL(imageUrl);
        } catch {
          return null;
        }
      })();

      console.warn(
        '[catalog:pdf] Image could not be loaded',
        {
          host: parsed?.hostname || 'local',
          file: parsed?.pathname
            ?.split('/')
            .filter(Boolean)
            .slice(-2)
            .join('/') || imageUrl.slice(0, 90),
          reasons: failures.slice(0, 4)
        }
      );

      return null;
    }

    try {
      const sourceMetadata = await sharp(sourceBytes, {
        limitInputPixels: 100_000_000,
        failOn: 'error'
      }).metadata();

      let imagePipeline = sharp(sourceBytes, {
        limitInputPixels: 100_000_000,
        failOn: 'error'
      }).rotate();

      if (
        trimTransparent
        && sourceMetadata.hasAlpha
      ) {
        try {
          imagePipeline = imagePipeline.trim({
            background: {
              r: 0,
              g: 0,
              b: 0,
              alpha: 0
            },
            threshold: 8
          });
        } catch (trimError) {
          console.warn(
            '[catalog:pdf] Transparent-edge trim skipped',
            {
              error: trimError.message
            }
          );

          imagePipeline = sharp(sourceBytes, {
            limitInputPixels: 100_000_000,
            failOn: 'error'
          }).rotate();
        }
      }

      // A4 print layouts do not need 3000 x 3600 pixels for every image.
      // Keep transparent product cut-outs as PNG, but encode ordinary photos
      // as JPEG: this is substantially faster and produces smaller PDFs.
      const resizedPipeline = imagePipeline.resize({
        width: options.maxWidth || 2200,
        height: options.maxHeight || 2600,
        fit: 'inside',
        withoutEnlargement: true,
        fastShrinkOnLoad: true
      });

      const optimized = sourceMetadata.hasAlpha
        ? await resizedPipeline
            .png({
              compressionLevel: 4,
              adaptiveFiltering: false
            })
            .toBuffer()
        : await resizedPipeline
            .jpeg({
              quality: 86,
              mozjpeg: false,
              chromaSubsampling: '4:2:0'
            })
            .toBuffer();

      imageMetadataCache.set(optimized, {
        width: sourceMetadata.width || 0,
        height: sourceMetadata.height || 0,
        hasAlpha: Boolean(sourceMetadata.hasAlpha),
        format: sourceMetadata.format || ''
      });

      console.info(
        '[catalog:pdf] Image ready',
        {
          bytes: sourceBytes.length,
          trimmedTransparentEdges:
            trimTransparent
            && Boolean(sourceMetadata.hasAlpha)
        }
      );

      return optimized;
    } catch (error) {
      console.warn(
        '[catalog:pdf] Image could not be decoded',
        {
          error: error.message,
          bytes: sourceBytes.length
        }
      );

      return null;
    }
  })();

  imageCache.set(cacheKey, pending);

  pending.then((image) => {
    if (
      !image
      && imageCache.get(cacheKey) === pending
    ) {
      imageCache.delete(cacheKey);
    }
  }).catch(() => {
    if (imageCache.get(cacheKey) === pending) {
      imageCache.delete(cacheKey);
    }
  });

  if (imageCache.size > 80) {
    imageCache.delete(
      imageCache.keys().next().value
    );
  }

  return pending;
}

// ---------------------------------------------------------
// PRODUCT SPECIFICATIONS
// ---------------------------------------------------------

function productSpecificationRows(product) {
  const raw = parseJson(
    product.specifications,
    {}
  );

  const entries = Array.isArray(raw)
    ? raw.map((item, index) => {
        if (
          item
          && typeof item === 'object'
          && !Array.isArray(item)
        ) {
          return [
            item.name
              || item.label
              || item.key
              || `Specification ${index + 1}`,
            item.value
              ?? item.description
              ?? item.details
              ?? item
          ];
        }

        return [
          `Specification ${index + 1}`,
          item
        ];
      })
    : Object.entries(
        raw && typeof raw === 'object'
          ? raw
          : {}
      );

  return entries
    .map(([label, value]) => ({
      label: titleCase(label),
      value: printable(value)
    }))
    .filter((entry) =>
      entry.label && entry.value
    );
}

// ---------------------------------------------------------
// TEXT CHUNKING
// ---------------------------------------------------------

function takeTextChunk(
  doc,
  text,
  width,
  font,
  fontSize,
  maxHeight,
  lineGap = 3
) {
  const words = String(text ?? '')
    .replace(/\r/g, '')
    .replace(/\n+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!words.length) {
    return {
      chunk: '',
      rest: ''
    };
  }

  let chunk = '';
  let consumed = 0;

  const measure = (value) =>
    imageHeight(
      doc,
      value,
      width,
      font,
      fontSize,
      {
        lineGap,
        paragraphGap: 1
      }
    );

  for (const word of words) {
    const candidate = chunk
      ? `${chunk} ${word}`
      : word;

    if (measure(candidate) <= maxHeight) {
      chunk = candidate;
      consumed += 1;
      continue;
    }

    if (!chunk) {
      let fragment = '';
      let usedCharacters = 0;

      for (const character of word) {
        const candidateFragment =
          fragment + character;

        if (
          doc.widthOfString(
            candidateFragment,
            { font, fontSize }
          ) > width
          && fragment
        ) {
          break;
        }

        fragment = candidateFragment;
        usedCharacters += 1;
      }

      if (!fragment) {
        fragment = word.slice(0, 1);
        usedCharacters = 1;
      }

      const restOfWord = word.slice(
        usedCharacters
      );

      return {
        chunk: fragment,
        rest: [
          restOfWord,
          ...words.slice(1)
        ].filter(Boolean).join(' ')
      };
    }

    break;
  }

  return {
    chunk,
    rest: words.slice(consumed).join(' ')
  };
}

// ---------------------------------------------------------
// PRODUCT CONTENT BLOCKS
// ---------------------------------------------------------

function buildProductContentBlocks(product) {
  const blocks = [];

  const shortDescription = productShortDescription(product);

  if (shortDescription) {
    blocks.push({
      heading: 'PRODUCT OVERVIEW',
      text: shortDescription
    });
  }

  const specifications = productSpecificationRows(product).slice(0, 4);

  if (specifications.length) {
    blocks.push({
      heading: 'KEY SPECIFICATIONS',
      text: specifications
        .map((row) => `${row.label}: ${row.value}`)
        .join('   ·   ')
    });
  }

  return blocks;
}

// ---------------------------------------------------------
// PRODUCT IMAGE PRESENTATION
// ---------------------------------------------------------

function getImageMetadata(image) {
  if (!image || typeof image !== 'object') return null;
  return imageMetadataCache.get(image) || null;
}

function getProductImageMode(product, primaryImage, imageCount) {
  const requested = safeText(
    product.pdf_image_mode
      || product.catalog_image_mode
      || product.image_presentation
      || product.image_mode
  ).toLowerCase();

  if (['isolated', 'lifestyle', 'detail', 'studio'].includes(requested)) {
    return requested;
  }

  const metadata = getImageMetadata(primaryImage);

  if (metadata?.hasAlpha) return 'isolated';
  if (imageCount > 1) return 'detail';

  // Default to a full, uncropped product view. Wide product photos must not
  // automatically become cover-cropped lifestyle images.
  return 'studio';
}

function drawImageContain(doc, image, x, y, width, height) {
  if (!image) return false;

  try {
    doc.image(image, x, y, {
      fit: [width, height],
      align: 'center',
      valign: 'center'
    });

    return true;
  } catch (error) {
    console.warn('[catalog:pdf] Image placement failed', {
      error: error.message
    });

    return false;
  }
}

function drawImageCover(doc, image, x, y, width, height) {
  if (!image) return false;

  let clipped = false;

  try {
    doc.save()
      .roundedRect(x, y, width, height, 5)
      .clip();

    clipped = true;

    doc.image(image, x, y, {
      cover: [width, height],
      align: 'center',
      valign: 'center'
    });

    return true;
  } catch (error) {
    console.warn('[catalog:pdf] Lifestyle image placement failed', {
      error: error.message
    });

    return false;
  } finally {
    if (clipped) doc.restore();
  }
}

function drawProductImageStage(
  doc,
  product,
  imageAssets,
  x,
  y,
  width,
  height
) {
  const assets = Array.isArray(imageAssets)
    ? imageAssets.filter((item) => item?.buffer)
    : [];

  const primary = assets[0]?.buffer || null;
  const mode = getProductImageMode(product, primary, assets.length);
  const thumbnails = assets.slice(1, 3);
  const hasGallery = thumbnails.length > 0;
  const thumbnailHeight = hasGallery ? 43 : 0;
  const mainHeight = height - (hasGallery ? thumbnailHeight + 15 : 8);

  // Keep the image stage elegant and unobtrusive. Product photography is
  // contained by default so taps, shower heads and accessories are not cropped.
  doc.save()
    .roundedRect(x, y, width, height, 7)
    .fill(mode === 'lifestyle' ? '#D8D1C7' : '#E7E1D8')
    .restore();

  if (mode === 'isolated' && primary) {
    doc.save()
      .ellipse(
        x + width * 0.5,
        y + mainHeight - 4,
        width * 0.19,
        6
      )
      .fillOpacity(0.09)
      .fill(COLORS.charcoal)
      .restore();
  }

  if (primary) {
    if (mode === 'lifestyle') {
      drawImageCover(
        doc,
        primary,
        x + 7,
        y + 7,
        width - 14,
        mainHeight - 7
      );
    } else {
      drawImageContain(
        doc,
        primary,
        x + 19,
        y + 15,
        width - 38,
        mainHeight - 27
      );
    }
  } else {
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(
        'PRODUCT IMAGE NOT AVAILABLE',
        x + 12,
        y + height / 2 - 5,
        {
          width: width - 24,
          align: 'center'
        }
      );
  }

  if (hasGallery) {
    const thumbY = y + height - thumbnailHeight - 4;
    const thumbGap = 8;
    const thumbWidth = (width - 20 - thumbGap * 2) / 3;
    const thumbX = x + 10;

    thumbnails.forEach((asset, index) => {
      const tx = thumbX + index * (thumbWidth + thumbGap);

      doc.save()
        .roundedRect(tx, thumbY, thumbWidth, 39, 4)
        .fill('#F8F5F0')
        .restore();

      drawImageContain(
        doc,
        asset.buffer,
        tx + 3,
        thumbY + 3,
        thumbWidth - 6,
        33
      );
    });
  }
}

async function makeQrCodeBuffer(value) {
  if (!QRCode || typeof QRCode.toDataURL !== 'function' || !value) {
    return null;
  }

  try {
    const dataUrl = await QRCode.toDataURL(value, {
      errorCorrectionLevel: 'Q',
      margin: 3,
      width: 520,
      color: {
        dark: '#20262BFF',
        light: '#FFFFFFFF'
      }
    });

    const base64 = String(dataUrl).split(',')[1];

    return base64
      ? Buffer.from(base64, 'base64')
      : null;
  } catch (error) {
    console.warn('[catalog:pdf] QR generation failed', {
      error: error.message
    });

    return null;
  }
}

function drawQrEnquiry(doc, qrBuffer, url, x, y, options = {}) {
  const size = options.size || 46;

  if (qrBuffer) {
    doc.save()
      .roundedRect(x - 4, y - 4, size + 8, size + 8, 3)
      .fill(COLORS.white)
      .restore();

    doc.image(qrBuffer, x, y, {
      width: size,
      height: size
    });

    if (url) {
      // The QR opens WhatsApp with the product URL included in the draft.
      doc.link(x, y, size, size, url);
    }

    const labelX = x + size + 10;

    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(COLORS.orangeDark)
      .text('TAP OR SCAN', labelX, y + 10, {
        width: 112,
        characterSpacing: 0.65,
        lineBreak: false
      });

    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(COLORS.muted)
      .text('WhatsApp product enquiry', labelX, y + 24, {
        width: 112,
        lineGap: 1.8
      });

    return;
  }

  if (url) {
    drawPdfLink(doc, 'TAP TO ENQUIRE ON WHATSAPP', x, y + 15, url, {
      fontSize: 7.5,
      maxWidth: 180,
      color: COLORS.orangeDark
    });
  }
}

// ---------------------------------------------------------
// EDITORIAL PRODUCT PAGE
// ---------------------------------------------------------

function drawProductCard(
  doc,
  product,
  card,
  categoryName,
  productNumber,
  prepared = {}
) {
  const { x, y, width, height } = card;
  const padding = 18;
  const cardBottom = y + height;

  const cardFill = productNumber % 2 === 0
    ? '#F1ECE4'
    : COLORS.cream;

  doc.save()
    .roundedRect(x, y, width, height, 8)
    .fillAndStroke(cardFill, '#D9D1C7')
    .restore();

  // This orange accent belongs to the product panel, not the page header.
  doc.save()
    .roundedRect(x + 1, y + 1, width - 2, 3, 1.5)
    .fill(COLORS.orange)
    .restore();

  // Restore the earlier, balanced product image proportion. It remains large,
  // but it no longer fills more than half the panel or crops the product.
  const imageX = x + width * 0.505;
  const imageY = y + 12;
  const imageWidth = width * 0.475 - 12;
  const imageHeightValue = height - 24;

  const textX = x + padding;
  const textWidth = imageX - textX - 17;
  const qrSize = 46;
  const qrY = cardBottom - 66;
  const textBottom = qrY - 12;

  drawProductImageStage(
    doc,
    product,
    prepared.images || [],
    imageX,
    imageY,
    imageWidth,
    imageHeightValue
  );

  let labelY = y + 22;

  if (categoryName) {
    doc
      .font('Helvetica-Bold')
      .fontSize(7.5)
      .fillColor(COLORS.orangeDark)
      .text(categoryName.toUpperCase(), textX, labelY, {
        width: textWidth,
        lineBreak: false,
        ellipsis: true,
        characterSpacing: 0.65
      });

    labelY += 15;
  }

  if (product.is_featured) {
    doc
      .font('Helvetica-Bold')
      .fontSize(6.7)
      .fillColor(COLORS.orangeDark)
      .text('FEATURED SELECTION', textX, labelY, {
        width: textWidth,
        lineBreak: false,
        characterSpacing: 0.5
      });

    labelY += 15;
  }

  const productName = safeText(product.name, 'Unnamed product');

  const titleFontSize = productName.length > 70
    ? 17
    : productName.length > 44
      ? 19
      : 22;

  const titleResult = takeTextChunk(
    doc,
    productName,
    textWidth,
    PDF_HEADING_BOLD,
    titleFontSize,
    Math.min(61, Math.max(42, height * 0.18)),
    2.3
  );

  const titleText = `${titleResult.chunk || productName}${titleResult.rest ? '…' : ''}`;

  doc
    .font(PDF_HEADING_BOLD)
    .fontSize(titleFontSize)
    .fillColor(COLORS.charcoal)
    .text(titleText, textX, labelY, {
      width: textWidth,
      height: Math.min(65, Math.max(42, height * 0.18)),
      lineGap: 2.3,
      ellipsis: true
    });

  let contentY = doc.y + 8;

  doc.save()
    .moveTo(textX, contentY)
    .lineTo(textX + Math.min(46, textWidth), contentY)
    .lineWidth(2)
    .strokeColor(COLORS.orange)
    .stroke()
    .restore();

  contentY += 12;

  const blocks = buildProductContentBlocks(product);

  for (const block of blocks) {
    const remainingHeight = textBottom - contentY;
    if (remainingHeight < 24) break;

    doc
      .font('Helvetica-Bold')
      .fontSize(7.1)
      .fillColor(COLORS.orangeDark)
      .text(block.heading, textX, contentY, {
        width: textWidth,
        lineBreak: false,
        ellipsis: true,
        characterSpacing: 0.48
      });

    contentY += 11;

    const availableHeight = Math.max(0, textBottom - contentY);
    const fontSize = block.heading === 'PRODUCT OVERVIEW' ? 9.4 : 8.3;

    const result = takeTextChunk(
      doc,
      block.text,
      textWidth,
      'Helvetica',
      fontSize,
      Math.min(
        availableHeight,
        block.heading === 'PRODUCT OVERVIEW' ? 76 : 64
      ),
      2.2
    );

    if (!result.chunk) break;

    const fittedText =
      `${result.chunk.trimEnd()}${result.rest ? '…' : ''}`;

    const renderedHeight = imageHeight(
      doc,
      fittedText,
      textWidth,
      'Helvetica',
      fontSize,
      { lineGap: 2.2, paragraphGap: 0 }
    );

    doc
      .font('Helvetica')
      .fontSize(fontSize)
      .fillColor(COLORS.ink)
      .text(fittedText, textX, contentY, {
        width: textWidth,
        height: Math.min(availableHeight, renderedHeight + 2),
        lineGap: 2.2,
        paragraphGap: 0,
        ellipsis: true
      });

    contentY += renderedHeight + 8;
  }

  drawQrEnquiry(
    doc,
    prepared.qrBuffer || null,
    prepared.enquiryUrl || '',
    textX,
    qrY,
    { size: qrSize }
  );

  doc
    .font('Helvetica-Bold')
    .fontSize(6.4)
    .fillColor(COLORS.muted)
    .text(
      `PRODUCT ${String(productNumber).padStart(2, '0')}`,
      textX,
      cardBottom - 11,
      {
        width: textWidth,
        lineBreak: false,
        ellipsis: true,
        characterSpacing: 0.2
      }
    );
}

// ---------------------------------------------------------
// EDITORIAL CONTENTS
// ---------------------------------------------------------

function addInternalLink(
  doc,
  label,
  x,
  y,
  width,
  height,
  destination,
  options = {}
) {
  const color = options.color || COLORS.orangeDark;
  const font = options.font || 'Helvetica-Bold';
  const fontSize = options.fontSize || 8.5;

  doc
    .font(font)
    .fontSize(fontSize)
    .fillColor(color)
    .text(label, x, y, {
      width,
      height,
      lineGap: options.lineGap || 1.5,
      ellipsis: options.ellipsis !== false
    });

  try {
    doc.goTo(x, y, width, height, destination);
  } catch (error) {
    console.warn('[catalog:pdf] Internal navigation link could not be added', {
      destination,
      error: error.message
    });
  }
}

function drawContentsPage(
  doc,
  pageIndex,
  pageCount,
  items,
  addPage,
  addPageHeader,
  addPageFooter
) {
  const destination = `contents-${pageIndex + 1}`;

  addPage(COLORS.cream, destination);

  addPageHeader(
    pageIndex ? 'Contents - continued' : 'Inside this collection'
  );

  doc
    .font('Helvetica-Bold')
    .fontSize(8)
    .fillColor(COLORS.orangeDark)
    .text('PASTEL PRO GENERAL MERCHANTS', 46, 69, {
      characterSpacing: 1.2,
      lineBreak: false
    });

  doc
    .font(PDF_HEADING_BOLD)
    .fontSize(30)
    .fillColor(COLORS.charcoal)
    .text(
      pageIndex
        ? 'More to explore.'
        : 'A clear route to the right product.',
      46,
      91,
      { width: 500, lineGap: 3 }
    );

  // Measure after the title so the subtitle always sits beneath both title
  // lines instead of appearing between them.
  const subtitleY = doc.y + 10;

  doc
    .font('Helvetica')
    .fontSize(9.4)
    .fillColor(COLORS.muted)
    .text(
      'Use this guide to move directly to a collection and its product pages.',
      48,
      subtitleY,
      { width: 490, lineGap: 2.1 }
    );

  const startY = Math.max(193, doc.y + 19);
  const cardGapX = 14;
  const cardGapY = 11;
  const cardWidth = (PAGE.width - 92 - cardGapX) / 2;
  const cardHeight = 151;

  items.forEach((item, localIndex) => {
    const column = localIndex % 2;
    const row = Math.floor(localIndex / 2);
    const x = 46 + column * (cardWidth + cardGapX);
    const y = startY + row * (cardHeight + cardGapY);

    doc.save()
      .roundedRect(x, y, cardWidth, cardHeight, 6)
      .fillAndStroke('#FFFEFC', '#E2DBD1')
      .restore();

    doc.save()
      .roundedRect(x, y, 4, cardHeight, 2)
      .fill(COLORS.orange)
      .restore();

    doc
      .font('Helvetica-Bold')
      .fontSize(7)
      .fillColor(COLORS.orangeDark)
      .text(
        item.eyebrow || `SECTION ${String(item.number).padStart(2, '0')}`,
        x + 14,
        y + 13,
        { characterSpacing: 0.65, lineBreak: false }
      );

    addInternalLink(
      doc,
      item.title,
      x + 14,
      y + 33,
      cardWidth - 28,
      40,
      item.destination,
      {
        font: PDF_HEADING_BOLD,
        fontSize: item.title.length > 25 ? 14 : 17,
        color: COLORS.charcoal,
        lineGap: 2
      }
    );

    doc
      .font('Helvetica')
      .fontSize(7.9)
      .fillColor(COLORS.muted)
      .text(item.description || '', x + 14, y + 77, {
        width: cardWidth - 28,
        height: 35,
        lineGap: 2,
        ellipsis: true
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(7.2)
      .fillColor(COLORS.orangeDark)
      .text(
        `${item.countLabel || ''}${item.pageNumber ? `  ·  PAGE ${String(item.pageNumber).padStart(2, '0')}` : ''}`,
        x + 14,
        y + cardHeight - 21,
        {
          width: cardWidth - 28,
          lineBreak: false,
          ellipsis: true,
          characterSpacing: 0.2
        }
      );

    try {
      doc.goTo(x, y, cardWidth, cardHeight, item.destination);
    } catch (error) {
      console.warn('[catalog:pdf] Contents card link failed', {
        destination: item.destination,
        error: error.message
      });
    }
  });

  doc
    .font('Helvetica')
    .fontSize(7.5)
    .fillColor(COLORS.slate)
    .text(`CONTENTS ${pageIndex + 1} OF ${pageCount}`, 46, 744, {
      characterSpacing: 0.7,
      lineBreak: false
    });

  addPageFooter();
}

// ---------------------------------------------------------
// ABOUT PASTEL PRO
// ---------------------------------------------------------

function drawAboutPage(
  doc,
  settings,
  aboutImage,
  pageNumber,
  addPage,
  addPageHeader,
  addPageFooter
) {
  addPage(COLORS.cream, 'about-pastel-pro');

  addPageHeader('About Pastel Pro');

  doc
    .font('Helvetica-Bold')
    .fontSize(7.8)
    .fillColor(COLORS.orangeDark)
    .text('THE BUSINESS BEHIND THE COLLECTION', 46, 76, {
      characterSpacing: 1.1,
      lineBreak: false
    });

  doc
    .font(PDF_HEADING_BOLD)
    .fontSize(31)
    .fillColor(COLORS.charcoal)
    .text('Good products.\nClearer choices.', 46, 105, {
      width: 270,
      lineGap: 4
    });

  const description = safeText(
    settings.about_us
      || settings.business_description
      || settings.business_profile
      || settings.catalog_about,
    'Pastel Pro General Merchants brings together a considered selection of hardware and plumbing products. Explore the collection, review the key product details and contact the team to discuss the right options for your project.'
  );

  const descriptionY = doc.y + 15;

  const descriptionResult = takeTextChunk(
    doc,
    description,
    250,
    'Helvetica',
    10,
    180,
    3.8
  );

  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor(COLORS.ink)
    .text(
      `${descriptionResult.chunk || description}${descriptionResult.rest ? '…' : ''}`,
      48,
      descriptionY,
      {
        width: 250,
        height: 180,
        lineGap: 3.8,
        paragraphGap: 2,
        ellipsis: true
      }
    );

  const tagline = safeText(
    settings.tagline,
    'Hardware & Plumbing Solutions'
  );

  doc.save()
    .roundedRect(46, 498, 250, 77, 5)
    .fill(COLORS.charcoal)
    .restore();

  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor('#FFD0AE')
    .text('OUR FOCUS', 60, 512, {
      characterSpacing: 0.9,
      lineBreak: false
    });

  doc
    .font(PDF_HEADING_BOLD)
    .fontSize(16)
    .fillColor(COLORS.white)
    .text(tagline, 60, 533, {
      width: 220,
      height: 31,
      lineGap: 2,
      ellipsis: true
    });

  // A real architectural photograph replaces the previous abstract vector art.
  const imageX = 326;
  const imageY = 72;
  const imageWidth = 236;
  const imageHeightValue = 677;

  doc.save()
    .roundedRect(imageX, imageY, imageWidth, imageHeightValue, 7)
    .fill(COLORS.charcoal)
    .restore();

  if (aboutImage) {
    drawImageCover(
      doc,
      aboutImage,
      imageX,
      imageY,
      imageWidth,
      imageHeightValue
    );

    doc.save()
      .rect(imageX, imageY + imageHeightValue - 112, imageWidth, 112)
      .fillOpacity(0.68)
      .fill(COLORS.charcoal)
      .restore();

    doc
      .font('Helvetica-Bold')
      .fontSize(7.1)
      .fillColor('#FFD0AE')
      .text('PASTEL PRO GENERAL MERCHANTS', imageX + 16, imageY + imageHeightValue - 85, {
        width: imageWidth - 32,
        lineBreak: false,
        ellipsis: true,
        characterSpacing: 0.6
      });

    doc
      .font(PDF_HEADING_BOLD)
      .fontSize(17)
      .fillColor(COLORS.white)
      .text('Hardware for considered spaces.', imageX + 16, imageY + imageHeightValue - 62, {
        width: imageWidth - 32,
        height: 43,
        lineGap: 2
      });
  } else {
    // Keep the page clean if the remote image is temporarily unavailable.
    doc
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(COLORS.white)
      .text('PASTEL PRO', imageX + 18, imageY + imageHeightValue / 2 - 8, {
        width: imageWidth - 36,
        align: 'center',
        characterSpacing: 1
      });
  }

  addPageFooter();
}

// ---------------------------------------------------------
// COLLECTION INTRODUCTION
// ---------------------------------------------------------

function drawCategoryIntroductionPage(
  doc,
  category,
  categoryImage,
  pageNumber,
  addPage,
  addPageHeader,
  addPageFooter
) {
  addPage(COLORS.charcoal, category.destination);

  // The category photograph covers the entire page at full source opacity.
  // A charcoal overlay subdues it behind the text without washing it out.
  if (categoryImage) {
    try {
      doc.image(categoryImage, 0, 0, {
        cover: [PAGE.width, PAGE.height],
        align: 'center',
        valign: 'center'
      });
    } catch (error) {
      console.warn('[catalog:pdf] Category background image placement failed', {
        category: category.name,
        error: error.message
      });
    }

    doc.save()
      .rect(0, 0, PAGE.width, PAGE.height)
      .fillOpacity(0.72)
      .fill(COLORS.charcoal)
      .restore();
  }

  addPageHeader('Collection introduction', { dark: true });

  doc
    .font('Helvetica-Bold')
    .fontSize(8)
    .fillColor('#F5A36C')
    .text(
      `COLLECTION ${String(category.index + 1).padStart(2, '0')}`,
      48,
      111,
      {
        characterSpacing: 1.1,
        lineBreak: false
      }
    );

  doc
    .font(PDF_HEADING_BOLD)
    .fontSize(category.name.length > 27 ? 27 : 35)
    .fillColor(COLORS.white)
    .text(category.name, 48, 149, {
      width: 270,
      lineGap: 4
    });

  const titleBottom = doc.y;

  doc.save()
    .moveTo(48, titleBottom + 14)
    .lineTo(112, titleBottom + 14)
    .lineWidth(2.5)
    .strokeColor(COLORS.orange)
    .stroke()
    .restore();

  const description = safeText(
    category.description,
    'Explore this collection of products. Each product profile includes a concise overview and key specifications where supplied.'
  );

  const descriptionResult = takeTextChunk(
    doc,
    description,
    262,
    'Helvetica',
    10,
    190,
    3.7
  );

  doc
    .font('Helvetica')
    .fontSize(10)
    .fillColor('#F1ECE6')
    .text(
      `${descriptionResult.chunk || description}${descriptionResult.rest ? '…' : ''}`,
      48,
      titleBottom + 36,
      {
        width: 262,
        height: 190,
        lineGap: 3.7,
        ellipsis: true
      }
    );

  // The inset picture is the same image, shown at full strength. It fills the
  // card edge-to-edge instead of being placed inside a padded white frame.
  const imageX = 337;
  const imageY = 145;
  const imageWidth = 225;
  const imageHeightValue = 395;

  if (categoryImage) {
    drawImageCover(
      doc,
      categoryImage,
      imageX,
      imageY,
      imageWidth,
      imageHeightValue
    );

    doc.save()
      .roundedRect(imageX, imageY, imageWidth, imageHeightValue, 6)
      .lineWidth(1)
      .strokeColor('#FFFFFF')
      .strokeOpacity(0.4)
      .stroke()
      .restore();
  } else {
    doc.save()
      .roundedRect(imageX, imageY, imageWidth, imageHeightValue, 6)
      .fill('#343D44')
      .restore();
  }

  doc.save()
    .roundedRect(48, 604, 262, 91, 5)
    .fillOpacity(0.9)
    .fill('#252D33')
    .restore();

  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor('#F5A36C')
    .text('IN THIS COLLECTION', 63, 618, {
      characterSpacing: 0.8,
      lineBreak: false
    });

  doc
    .font(PDF_HEADING_BOLD)
    .fontSize(25)
    .fillColor(COLORS.white)
    .text(String(category.count).padStart(2, '0'), 63, 640, {
      lineBreak: false
    });

  doc
    .font('Helvetica')
    .fontSize(8.4)
    .fillColor('#E7E1D9')
    .text(
      `${category.count} ${category.count === 1 ? 'product profile' : 'product profiles'} to explore`,
      112,
      650,
      { width: 185, lineGap: 2 }
    );

  doc
    .font('Helvetica-Bold')
    .fontSize(7)
    .fillColor('#FFD0AE')
    .text('TURN THE PAGE TO EXPLORE THE PRODUCTS', 48, 727, {
      width: 262,
      characterSpacing: 0.45,
      lineBreak: false
    });

  addPageFooter({ dark: true });
}

// ---------------------------------------------------------
// MAIN PDF ROUTE
// ---------------------------------------------------------

export default async function documentRoutes(app) {
  app.get(
    '/api/catalog/download',
    async (request, reply) => {
      const generationStartedAt = Date.now();

      // ---------------------------------------------------
      // DATABASE
      // ---------------------------------------------------

      const [
        settingsResult,
        productsResult,
        categoriesResult
      ] = await Promise.all([
        app.pg.query(
          'SELECT * FROM business_settings WHERE id=1'
        ),

        app.pg.query(`
          SELECT
            p.*,
            c.name AS category_name,
            c.slug AS category_slug
          FROM products p
          LEFT JOIN categories c
            ON c.id=p.category_id
          WHERE p.is_published=TRUE
          ORDER BY
            c.sort_order,
            c.name,
            p.is_featured DESC,
            p.name
        `),

        app.pg.query(`
          SELECT
            id,
            name,
            slug,
            description,
            image_url
          FROM categories
          WHERE is_active=TRUE
          ORDER BY sort_order,name
        `)
      ]);

      const settings = settingsResult.rows[0] || {};
      const products = productsResult.rows;
      const categories = categoriesResult.rows;

      if (!products.length) {
        return reply.code(404).send({
          error: 'There are no published products to include in the catalog yet.'
        });
      }

      // ---------------------------------------------------
      // BRAND AND COLLECTION PLAN
      // ---------------------------------------------------

      const businessName = 'Pastel Pro General Merchants';
      const websiteBase = normaliseWebsite(settings.website);
      const homeUrl = websitePath(websiteBase);

      const businessWhatsapp = whatsappLink(
        settings.whatsapp || settings.phone,
        `Hello ${businessName}, I found your product catalogue and would like to make an enquiry.`
      );

      // Do not invent an "Other Products" category. Products assigned to an
      // inactive/missing category remain visible in an unclassified selection.
      const categoryEntries = categories
        .map((category, index) => {
          const categoryProducts = products.filter(
            (product) => String(product.category_id) === String(category.id)
          );

          return {
            ...category,
            index,
            count: categoryProducts.length,
            products: categoryProducts,
            destination: `collection-${String(category.id).replace(/[^a-zA-Z0-9_-]/g, '-')}`
          };
        })
        .filter((category) => category.count > 0);

      const activeCategoryIds = new Set(
        categoryEntries.map((category) => String(category.id))
      );

      const unclassifiedProducts = products.filter(
        (product) => !activeCategoryIds.has(String(product.category_id))
      );

      const unclassifiedPlan = unclassifiedProducts.length
        ? {
            title: 'Additional product selection',
            description: 'More products from the catalogue, including selections that are not assigned to an active collection.',
            count: unclassifiedProducts.length,
            products: unclassifiedProducts,
            destination: 'additional-products',
            firstProductPage: 0,
            productPageCount: Math.ceil(unclassifiedProducts.length / 2)
          }
        : null;

      const contentsItemCount =
        1 + categoryEntries.length + (unclassifiedPlan ? 1 : 0);

      const contentsPages = Math.max(
        1,
        Math.ceil(contentsItemCount / 6)
      );

      const aboutPageNumber = contentsPages + 2;
      let nextPageNumber = aboutPageNumber + 1;

      for (const category of categoryEntries) {
        category.pageNumber = nextPageNumber;
        nextPageNumber += 1;

        category.firstProductPage = nextPageNumber;

        category.productPageCount = Math.ceil(
          category.products.length / 2
        );

        nextPageNumber += category.productPageCount;
      }

      if (unclassifiedPlan) {
        unclassifiedPlan.firstProductPage = nextPageNumber;
        nextPageNumber += unclassifiedPlan.productPageCount;
      }

      const contentsItems = [
        {
          number: 1,
          eyebrow: 'THE BUSINESS',
          title: 'About Pastel Pro',
          description: 'Meet the business behind the catalogue and understand how to explore the product range.',
          countLabel: 'BUSINESS PROFILE',
          pageNumber: aboutPageNumber,
          destination: 'about-pastel-pro'
        },
        ...categoryEntries.map((category, index) => ({
          number: index + 2,
          eyebrow: `COLLECTION ${String(index + 1).padStart(2, '0')}`,
          title: category.name,
          description: safeText(
            category.description,
            `Explore ${category.count} ${category.count === 1 ? 'product' : 'products'} in this collection, with product details and available options on the following pages.`
          ),
          countLabel: `${category.count} ${category.count === 1 ? 'PRODUCT' : 'PRODUCTS'}`,
          pageNumber: category.pageNumber,
          destination: category.destination
        })),
        ...(unclassifiedPlan ? [{
          number: categoryEntries.length + 2,
          eyebrow: 'MORE TO EXPLORE',
          title: unclassifiedPlan.title,
          description: unclassifiedPlan.description,
          countLabel: `${unclassifiedPlan.count} PRODUCTS`,
          pageNumber: unclassifiedPlan.firstProductPage,
          destination: unclassifiedPlan.destination
        }] : [])
      ];

      // ---------------------------------------------------
      // PDF DOCUMENT
      // ---------------------------------------------------

      const doc = new PDFDocument({
        size: 'A4',
        margins: {
          top: 0,
          bottom: 0,
          left: 0,
          right: 0
        },
        autoFirstPage: false,
        bufferPages: true,
        compress: true,
        pdfVersion: '1.7',
        info: {
          Title: `${businessName} | Product Collection`,
          Author: businessName,
          Subject: safeText(settings.tagline, 'Hardware & Plumbing Solutions'),
          Keywords: 'Pastel Pro General Merchants, hardware, plumbing, product catalogue, product collection',
          Creator: 'Pastel Pro General Merchants Catalogue Generator'
        }
      });

      registerPdfHeadingFonts(doc);

      const chunks = [];

      doc.on('data', (chunk) => {
        chunks.push(chunk);
      });

      // ---------------------------------------------------
      // PAGE CREATION AND NAMED DESTINATIONS
      // ---------------------------------------------------

      const addPage = (background = COLORS.white, destination = '') => {
        doc.addPage({
          size: 'A4',
          margins: {
            top: 0,
            bottom: 0,
            left: 0,
            right: 0
          }
        });

        doc
          .rect(0, 0, PAGE.width, PAGE.height)
          .fill(background);

        const pageNumber = doc.bufferedPageRange().count;

        if (destination) {
          try {
            doc.addNamedDestination(destination);
          } catch (error) {
            console.warn('[catalog:pdf] Named destination could not be added', {
              destination,
              error: error.message
            });
          }
        }

        return pageNumber;
      };

      // ---------------------------------------------------
      // PRELOAD BRAND IMAGES IN PARALLEL
      // ---------------------------------------------------

      const coverImageUrl = safeText(settings.catalog_cover_image)
        || DEFAULT_CATALOG_IMAGES.cover;

      const closingImageUrl = safeText(settings.catalog_closing_image)
        || DEFAULT_CATALOG_IMAGES.closing;

      const aboutImageUrl = safeText(
        settings.catalog_about_image || settings.about_image_url
      ) || DEFAULT_CATALOG_IMAGES.about;

      const [logo, coverImage, closingImage, aboutImage] = await Promise.all([
        loadCatalogImage(settings.logo_url, { trimTransparent: true }),
        loadCatalogImage(coverImageUrl),
        loadCatalogImage(closingImageUrl),
        loadCatalogImage(aboutImageUrl)
      ]);

      // Category imagery is loaded in small concurrent batches.
      const categoryImageById = new Map();

      for (
        let batchStart = 0;
        batchStart < categoryEntries.length;
        batchStart += 4
      ) {
        const batch = categoryEntries.slice(
          batchStart,
          batchStart + 4
        );

        const images = await Promise.all(
          batch.map((category) =>
            loadCatalogImage(category.image_url)
          )
        );

        batch.forEach((category, index) => {
          categoryImageById.set(
            String(category.id),
            images[index]
          );
        });
      }

      // ---------------------------------------------------
      // PAGE HEADER
      // ---------------------------------------------------

      const addPageHeader = (section, options = {}) => {
        const dark = options.dark === true;

        const textColor = dark ? COLORS.white : COLORS.ink;
        const sectionColor = dark ? '#FFD0AE' : COLORS.ink;
        const ruleColor = dark ? '#46515A' : COLORS.line;

        // The page-level orange strip has been removed for a cleaner editorial header.
        if (logo) {
          try {
            drawLogoWithBacking(
              doc,
              logo,
              PAGE.margin,
              12,
              105,
              22,
              {
                padding: 4,
                radius: 3,
                backgroundOpacity: 0.6
              }
            );
          } catch (error) {
            console.warn('[catalog:pdf] Header logo placement failed', {
              error: error.message
            });
          }
        }

        doc
          .font(PDF_HEADING_BOLD)
          .fontSize(7.2)
          .fillColor(textColor)
          .text(
            businessName.toUpperCase(),
            logo ? 164 : PAGE.margin,
            21,
            {
              width: logo ? 190 : 260,
              lineBreak: false,
              ellipsis: true,
              characterSpacing: 0.25
            }
          );

        doc
          .font(PDF_HEADING_BOLD)
          .fontSize(8.5)
          .fillColor(sectionColor)
          .text(
            String(section).toUpperCase(),
            PAGE.width - PAGE.margin - 190,
            22,
            {
              width: 190,
              lineBreak: false,
              ellipsis: true,
              align: 'right',
              characterSpacing: 0.25
            }
          );

        doc
          .moveTo(PAGE.margin, 42)
          .lineTo(PAGE.width - PAGE.margin, 42)
          .lineWidth(0.6)
          .strokeColor(ruleColor)
          .stroke();
      };

      // ---------------------------------------------------
      // FOOTER ARTWORK AND PRINT PAGE NUMBER
      // ---------------------------------------------------

      const drawPageWaves = (dark = false) => {
        const base = dark ? '#3B454C' : '#E4DED5';
        const accent = dark ? '#66717A' : '#C9BFB2';

        doc.save()
          .moveTo(0, 830)
          .bezierCurveTo(105, 810, 180, 842, 292, 824)
          .bezierCurveTo(395, 808, 485, 817, PAGE.width, 826)
          .lineTo(PAGE.width, PAGE.height)
          .lineTo(0, PAGE.height)
          .closePath()
          .fillOpacity(0.62)
          .fill(base)
          .restore();

        doc.save()
          .moveTo(0, 837)
          .bezierCurveTo(130, 819, 225, 846, 340, 832)
          .bezierCurveTo(435, 820, 520, 828, PAGE.width, 834)
          .lineWidth(1.4)
          .strokeColor(accent)
          .stroke()
          .restore();
      };

      const addPageFooter = (options = {}) => {
        const dark = options.dark === true;
        drawPageWaves(dark);

        doc
          .moveTo(PAGE.margin, 798)
          .lineTo(PAGE.width - PAGE.margin, 798)
          .lineWidth(0.6)
          .strokeColor(dark ? '#46515A' : COLORS.line)
          .stroke();

        doc
          .font('Helvetica')
          .fontSize(8.2)
          .fillColor(dark ? '#E7E1D9' : COLORS.slate)
          .text(
            safeText(
              settings.website,
              safeText(settings.phone, 'Product collection')
            ),
            PAGE.margin,
            810,
            {
              width: 350,
              lineBreak: false,
              ellipsis: true
            }
          );

        doc
          .font('Helvetica-Bold')
          .fontSize(8.2)
          .fillColor(dark ? '#F5A36C' : COLORS.orangeDark)
          .text(
            String(doc.bufferedPageRange().count).padStart(2, '0'),
            PAGE.width - PAGE.margin - 36,
            809,
            {
              width: 36,
              align: 'right'
            }
          );
      };

      // ---------------------------------------------------
      // COVER PAGE
      // ---------------------------------------------------

      addPage(COLORS.charcoal, 'cover');

      if (coverImage) {
        try {
          drawImageCover(doc, coverImage, 0, 0, PAGE.width, PAGE.height);
          // The cover photograph remains at 100% opacity. The lower information
          // panel and text placement provide contrast without washing out the image.
        } catch (error) {
          console.warn('[catalog:pdf] Cover photo placement failed', {
            error: error.message
          });
        }
      }

      doc.save()
        .rect(32, 32, PAGE.width - 64, PAGE.height - 64)
        .lineWidth(0.7)
        .strokeColor('#FFFFFF')
        .strokeOpacity(0.36)
        .stroke()
        .restore();

      if (logo) {
        try {
          drawLogoWithBacking(doc, logo, 50, 49, 235, 65, {
            padding: 6,
            radius: 4,
            backgroundOpacity: 0.72
          });
        } catch (error) {
          console.warn('[catalog:pdf] Cover logo placement failed', {
            error: error.message
          });
        }
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(8.2)
        .fillColor('#FFD0AE')
        .text('THE PRODUCT COLLECTION', 50, logo ? 142 : 76, {
          characterSpacing: 2.0,
          lineBreak: false
        });

      doc
        .font(PDF_HEADING_BOLD)
        .fontSize(29)
        .fillColor(COLORS.white)
        .text(businessName, 48, logo ? 169 : 112, {
          width: 490,
          lineGap: 3
        });

      doc
        .font('Helvetica')
        .fontSize(14)
        .fillColor('#F7F2EC')
        .text(
          safeText(settings.tagline, 'Hardware & Plumbing Solutions'),
          50,
          doc.y + 8,
          {
            width: 450,
            lineGap: 3
          }
        );

      const coverTitleY = 427;

      doc.save()
        .roundedRect(50, coverTitleY - 22, 58, 3, 1.5)
        .fill(COLORS.orange)
        .restore();

      doc
        .font(PDF_HEADING_BOLD)
        .fontSize(45)
        .fillColor(COLORS.white)
        .text(
          safeText(settings.cover_title, 'Make every project count.'),
          48,
          coverTitleY,
          {
            width: 485,
            lineGap: 2
          }
        );

      doc
        .font('Helvetica')
        .fontSize(12.2)
        .fillColor('#F0ECE7')
        .text(
          safeText(
            settings.cover_subtitle,
            'Explore considered hardware and plumbing solutions for homes, professionals and projects.'
          ),
          50,
          doc.y + 13,
          {
            width: 425,
            lineGap: 3.5
          }
        );

      // Bottom brand panel with subtle curved ornament.
      doc.save()
        .rect(0, 704, PAGE.width, 138)
        .fillOpacity(0.83)
        .fill(COLORS.charcoal)
        .restore();

      doc.save()
        .moveTo(0, 704)
        .bezierCurveTo(150, 684, 270, 731, 390, 704)
        .bezierCurveTo(470, 687, 530, 696, PAGE.width, 708)
        .lineWidth(1.3)
        .strokeColor('#A3A09A')
        .strokeOpacity(0.5)
        .stroke()
        .restore();

      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor('#FFB27D')
        .text(
          `${products.length} PRODUCTS     ${categoryEntries.length} COLLECTIONS`,
          50,
          729,
          { characterSpacing: 1.05 }
        );

      const coverContact = [
        settings.location,
        settings.phone,
        settings.email,
        settings.website
      ].filter(Boolean).join('   |   ');

      doc
        .font('Helvetica')
        .fontSize(9.5)
        .fillColor(COLORS.white)
        .text(
          coverContact || 'Product information and enquiries',
          50,
          754,
          {
            width: 490,
            lineGap: 2.5
          }
        );

      addInternalLink(
        doc,
        'EXPLORE THE CONTENTS  →',
        50,
        800,
        190,
        15,
        'contents-1',
        {
          fontSize: 8,
          color: '#FFFFFF'
        }
      );

      drawPdfLink(doc, 'VISIT WEBSITE', 300, 800, homeUrl, {
        color: COLORS.white,
        fontSize: 8,
        maxWidth: 100
      });

      drawPdfLink(doc, 'WHATSAPP', 435, 800, businessWhatsapp, {
        color: COLORS.white,
        fontSize: 8,
        maxWidth: 100
      });

      // ---------------------------------------------------
      // CONTENTS PAGES WITH CLICKABLE INTERNAL NAVIGATION
      // ---------------------------------------------------

      for (let pageIndex = 0; pageIndex < contentsPages; pageIndex += 1) {
        const pageItems = contentsItems.slice(
          pageIndex * 6,
          pageIndex * 6 + 6
        );

        drawContentsPage(
          doc,
          pageIndex,
          contentsPages,
          pageItems,
          addPage,
          addPageHeader,
          addPageFooter
        );
      }

      // ---------------------------------------------------
      // ABOUT THE BUSINESS
      // ---------------------------------------------------

      drawAboutPage(
        doc,
        settings,
        aboutImage,
        aboutPageNumber,
        addPage,
        addPageHeader,
        addPageFooter
      );

      // ---------------------------------------------------
      // PRODUCT COLLECTIONS
      // ---------------------------------------------------

      let globalProductNumber = 0;

      const renderProductGroup = async (group, options = {}) => {
        const groupProducts = group.products;
        const isUnclassified = options.isUnclassified === true;
        const pageCount = Math.ceil(groupProducts.length / 2);
        const pageDestinationPrefix = group.destination;

        for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
          const pageProducts = groupProducts.slice(
            pageIndex * 2,
            pageIndex * 2 + 2
          );

          const pageDestination = isUnclassified && pageIndex === 0
            ? pageDestinationPrefix
            : `${pageDestinationPrefix}-products-${pageIndex + 1}`;

          addPage(COLORS.charcoal, pageDestination);

          addPageHeader(
            isUnclassified
              ? 'Additional product selection'
              : `${group.name} | Product selection`,
            { dark: true }
          );

          // Product photos and QR codes for both products are prepared in
          // parallel. Only the first three images per product are embedded.
          const preparedProducts = await Promise.all(
            pageProducts.map(async (product) => {
              const imageUrls = productImages(product).slice(0, 3);

              const images = await Promise.all(
                imageUrls.map((imageUrl) =>
                  loadCatalogImage(
                    imageUrl,
                    { trimTransparent: true }
                  )
                )
              );

              const imageAssets = imageUrls.map((url, index) => ({
                url,
                buffer: images[index]
              })).filter((asset) => asset.buffer);

              const publicProductUrl = productPublicUrl(product, settings);

              const enquiryMessage = [
                `Hello ${businessName}, I would like to enquire about ${safeText(product.name, 'a product')}.`,
                publicProductUrl
                  ? `${publicProductUrl}`
                  : '',
              ].filter(Boolean).join('\n');

              const enquiryUrl = whatsappLink(
                settings.whatsapp || settings.phone,
                enquiryMessage
              );

              const qrBuffer = await makeQrCodeBuffer(enquiryUrl);

              return {
                images: imageAssets,
                enquiryUrl,
                qrBuffer
              };
            })
          );

          const pageStartY = 55;
          const pageEndY = 780;
          const gapY = 14;

          // Maintain the same visual scale for every product. When a collection
          // has an odd product count, center the final single card rather than
          // stretching its image to twice the normal size.
          const cardHeight = (pageEndY - pageStartY - gapY) / 2;

          const singleProductY =
            pageStartY + (pageEndY - pageStartY - cardHeight) / 2;

          for (let index = 0; index < pageProducts.length; index += 1) {
            const product = pageProducts[index];
            globalProductNumber += 1;

            const y = pageProducts.length === 1
              ? singleProductY
              : pageStartY + index * (cardHeight + gapY);

            const productDestination =
              `${pageDestination}-item-${index + 1}`;

            try {
              doc.addNamedDestination(productDestination);
            } catch {
              // The page-level destination remains available.
            }

            drawProductCard(
              doc,
              product,
              {
                x: 28,
                y,
                width: PAGE.width - 56,
                height: cardHeight
              },
              safeText(product.category_name),
              globalProductNumber,
              preparedProducts[index]
            );
          }

          addPageFooter({ dark: true });
        }
      };

      for (const category of categoryEntries) {
        drawCategoryIntroductionPage(
          doc,
          category,
          categoryImageById.get(String(category.id)),
          category.pageNumber,
          addPage,
          addPageHeader,
          addPageFooter
        );

        await renderProductGroup({
          name: category.name,
          products: category.products,
          firstProductPage: category.firstProductPage,
          destination: category.destination
        });
      }

      if (unclassifiedPlan) {
        await renderProductGroup(unclassifiedPlan, {
          isUnclassified: true
        });
      }

      // Product copy is intentionally contained on each product panel.
      // No overflow or extra customer-information pages are appended.

      // ---------------------------------------------------
      // CLOSING PAGE
      // ---------------------------------------------------

      addPage(COLORS.charcoal, 'contact-pastel-pro');

      if (closingImage) {
        try {
          drawImageCover(
            doc,
            closingImage,
            0,
            0,
            PAGE.width,
            PAGE.height
          );

          doc.save()
            .rect(0, 0, PAGE.width, PAGE.height)
            .fillOpacity(0.48)
            .fill(COLORS.charcoal)
            .restore();
        } catch (error) {
          console.warn('[catalog:pdf] Closing image placement failed', {
            error: error.message
          });
        }
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .fillColor('#FFD0AE')
        .text('LET US TALK ABOUT YOUR PROJECT', 48, 91, {
          characterSpacing: 1.6,
          lineBreak: false
        });

      doc
        .font(PDF_HEADING_BOLD)
        .fontSize(38)
        .fillColor(COLORS.white)
        .text(
          'The right details make\nall the difference.',
          48,
          124,
          {
            width: 480,
            lineGap: 5
          }
        );

      const closingCopy = safeText(
        settings.catalog_closing,
        'Whether you are planning a new project, improving a space or sourcing essential products, our team is ready to help you explore suitable options. Reach out with your questions and let us help you take the next step.'
      );

      doc
        .font('Helvetica')
        .fontSize(10.5)
        .fillColor('#F1ECE6')
        .text(closingCopy, 50, 230, {
          width: 455,
          lineGap: 3.3,
          paragraphGap: 2
        });

      doc.save()
        .roundedRect(42, 368, 511, 390, 8)
        .fillOpacity(0.97)
        .fill(COLORS.cream)
        .restore();

      if (logo) {
        try {
          drawLogoWithBacking(
            doc,
            logo,
            65,
            389,
            205,
            45,
            {
              padding: 4,
              radius: 3,
              backgroundOpacity: 0.7
            }
          );
        } catch (error) {
          console.warn('[catalog:pdf] Closing logo placement failed', {
            error: error.message
          });
        }
      }

      doc
        .font('Helvetica-Bold')
        .fontSize(7.6)
        .fillColor(COLORS.orangeDark)
        .text(businessName.toUpperCase(), 66, 445, {
          characterSpacing: 0.65,
          lineBreak: false
        });

      // Contact QR.
      const businessQr = await makeQrCodeBuffer(businessWhatsapp);

      if (businessQr) {
        doc.image(businessQr, 474, 389, {
          width: 48,
          height: 48
        });

        doc.link(
          474,
          389,
          48,
          48,
          businessWhatsapp
        );

        doc
          .font('Helvetica-Bold')
          .fontSize(5.8)
          .fillColor(COLORS.orangeDark)
          .text('TAP OR SCAN', 462, 442, {
            width: 72,
            align: 'center',
            characterSpacing: 0.35,
            lineBreak: false
          });
      }

      doc.save()
        .moveTo(66, 468)
        .lineTo(528, 468)
        .lineWidth(0.7)
        .strokeColor('#D8D0C6')
        .stroke()
        .restore();

      const openingHours = parseJson(
        settings.opening_hours,
        {}
      );

      const openingHoursText =
        openingHours && typeof openingHours === 'object'
          ? Object.entries(openingHours)
              .map(([day, hours]) =>
                `${titleCase(day)}: ${hours}`
              )
              .join('  |  ')
          : '';

      const contactRows = [
        ['PHONE', settings.phone],
        ['WHATSAPP', settings.whatsapp],
        ['EMAIL', settings.email],
        ['LOCATION', settings.location],
        [
          'SERVICE AREA',
          settings.catalog_show_service_area === false
            ? ''
            : settings.service_area
        ],
        ['WEBSITE', settings.website],
        ['OPENING HOURS', openingHoursText]
      ].filter(([, value]) => value);

      let contactY = 492;
      const contactBottom = 719;

      for (const [label, value] of contactRows) {
        const contactValue = String(value);
        const fontSize = 9.1;

        const valueHeight = Math.ceil(
          imageHeight(
            doc,
            contactValue,
            345,
            'Helvetica',
            fontSize,
            { lineGap: 1.3 }
          )
        );

        const rowHeight = Math.max(
          18,
          valueHeight + 5
        );

        if (contactY + rowHeight > contactBottom) {
          console.warn(
            '[catalog:pdf] Contact details exceeded the closing panel',
            { label }
          );
          break;
        }

        doc
          .font('Helvetica-Bold')
          .fontSize(7.5)
          .fillColor(COLORS.orangeDark)
          .text(label, 66, contactY, {
            width: 96,
            characterSpacing: 0.5,
            lineBreak: false
          });

        doc
          .font('Helvetica')
          .fontSize(fontSize)
          .fillColor(COLORS.ink)
          .text(contactValue, 166, contactY - 1, {
            width: 355,
            height: valueHeight + 2,
            lineGap: 1.3
          });

        contactY += rowHeight + 4;
      }

      // Closing direct links.
      const closingMailUrl =
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
          String(settings.email || '')
        )
          ? `mailto:${settings.email}`
          : '';

      const phoneDigits = String(
        settings.phone || ''
      ).replace(/[^0-9+]/g, '');

      const closingCallUrl = phoneDigits
        ? `tel:${phoneDigits}`
        : '';

      drawPdfLink(doc, 'WEBSITE', 48, 786, homeUrl, {
        color: COLORS.white,
        fontSize: 8.2,
        maxWidth: 90
      });

      drawPdfLink(doc, 'WHATSAPP', 170, 786, businessWhatsapp, {
        color: COLORS.white,
        fontSize: 8.2,
        maxWidth: 90
      });

      drawPdfLink(doc, 'CALL', 300, 786, closingCallUrl, {
        color: COLORS.white,
        fontSize: 8.2,
        maxWidth: 55
      });

      drawPdfLink(doc, 'EMAIL', 390, 786, closingMailUrl, {
        color: COLORS.white,
        fontSize: 8.2,
        maxWidth: 60
      });

      // ---------------------------------------------------
      // PDF OUTLINE / BOOKMARKS
      // ---------------------------------------------------

      try {
        const rootOutline = doc.outline.addItem(businessName, {
          pageNumber: 0,
          expanded: true
        });

        const contentsOutline = rootOutline.addItem('Contents', {
          pageNumber: 1,
          expanded: contentsPages > 1
        });

        for (let index = 0; index < contentsPages; index += 1) {
          contentsOutline.addItem(`Contents page ${index + 1}`, {
            pageNumber: index + 1
          });
        }

        rootOutline.addItem('About Pastel Pro', {
          pageNumber: aboutPageNumber - 1
        });

        const firstCollectionPage = categoryEntries.length
          ? categoryEntries[0].pageNumber - 1
          : (unclassifiedPlan?.firstProductPage || aboutPageNumber) - 1;

        const collectionOutline = rootOutline.addItem('Product collections', {
          pageNumber: firstCollectionPage,
          expanded: true
        });

        for (const category of categoryEntries) {
          const sectionOutline = collectionOutline.addItem(category.name, {
            pageNumber: category.pageNumber - 1,
            expanded: category.productPageCount > 1
          });

          for (
            let pageIndex = 0;
            pageIndex < category.productPageCount;
            pageIndex += 1
          ) {
            const firstNumber = pageIndex * 2 + 1;

            const lastNumber = Math.min(
              category.products.length,
              firstNumber + 1
            );

            sectionOutline.addItem(
              `Products ${String(firstNumber).padStart(2, '0')}–${String(lastNumber).padStart(2, '0')}`,
              {
                pageNumber: category.firstProductPage + pageIndex - 1
              }
            );
          }
        }

        if (unclassifiedPlan) {
          const additionalOutline = collectionOutline.addItem(
            'Additional product selection',
            {
              pageNumber: unclassifiedPlan.firstProductPage - 1,
              expanded: unclassifiedPlan.productPageCount > 1
            }
          );

          for (
            let pageIndex = 0;
            pageIndex < unclassifiedPlan.productPageCount;
            pageIndex += 1
          ) {
            const firstNumber = pageIndex * 2 + 1;

            const lastNumber = Math.min(
              unclassifiedPlan.products.length,
              firstNumber + 1
            );

            additionalOutline.addItem(
              `Products ${String(firstNumber).padStart(2, '0')}–${String(lastNumber).padStart(2, '0')}`,
              {
                pageNumber: unclassifiedPlan.firstProductPage + pageIndex - 1
              }
            );
          }
        }

        rootOutline.addItem('Contact Pastel Pro', {
          pageNumber: doc.bufferedPageRange().count - 1
        });
      } catch (error) {
        console.warn('[catalog:pdf] PDF bookmarks could not be created', {
          error: error.message
        });
      }

      // ---------------------------------------------------
      // FINALISE DOCUMENT
      // ---------------------------------------------------

      const documentFinished = new Promise(
        (resolve, reject) => {
          doc.on('end', resolve);
          doc.on('error', reject);
        }
      );

      doc.end();
      await documentFinished;

      const buffer = Buffer.concat(chunks);

      const filename =
        'pastel-pro-general-merchants-product-catalog.pdf';

      console.info('[catalog:pdf] Catalogue generated', {
        products: products.length,
        pages: doc.bufferedPageRange().count,
        bytes: buffer.length,
        durationMs: Date.now() - generationStartedAt
      });

      reply
        .header('Content-Type', 'application/pdf')
        .header(
          'Content-Disposition',
          `attachment; filename="${filename}"`
        )
        .header('Cache-Control', 'no-store')
        .header('X-Content-Type-Options', 'nosniff');

      return reply.send(buffer);
    }
  );
}
