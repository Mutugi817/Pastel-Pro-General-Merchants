
import sharp from 'sharp';
import { getManagedImageBuffer } from '../../utils/storage.js';

const IMAGE_HOSTS = new Set([
  'cdn.pixabay.com',
  'images.unsplash.com',
  'images.pexels.com',
  'res.cloudinary.com',
  'imagedelivery.net'
]);

const MAX_IMAGE_BYTES = 24 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 100_000_000;

const FORMATS = {
  story: {
    width: 1080,
    height: 1920,
    label: 'WhatsApp Status / Stories',
    logoBox: { x: 62, y: 22, width: 500, height: 126 },
    logo: { x: 66, y: 48, size: 76 },
    brand: { x: 158, y: 91, font: 36, tagline: 18 },

    category: {
      x: 72,
      y: 267,
      font: 18,
      maxChars: 30,
      maxWidth: 560
    },

    title: {
      x: 72,
      y: 354,
      width: 930,
      font: 68,
      lineHeight: 78,
      maxChars: 25,
      maxLines: 2
    },

    description: {
      x: 74,
      y: 534,
      width: 900,
      font: 27,
      lineHeight: 37,
      maxChars: 64,
      maxLines: 3
    },

    image: {
      x: 112,
      y: 684,
      width: 856,
      height: 690
    },

    cta: {
      x: 68,
      y: 1510,
      width: 944,
      height: 116
    },

    footer: {
      x: 72,
      phoneY: 1703,
      websiteY: 1751,
      ruleY: 1812
    }
  },

  feed: {
    width: 1080,
    height: 1350,
    label: 'Portrait feed',
    logoBox: { x: 58, y: 12, width: 474, height: 108 },
    logo: { x: 62, y: 27, size: 68 },
    brand: { x: 146, y: 78, font: 33, tagline: 17 },

    category: {
      x: 66,
      y: 190,
      font: 16,
      maxChars: 31,
      maxWidth: 560
    },

    title: {
      x: 66,
      y: 268,
      width: 940,
      font: 57,
      lineHeight: 65,
      maxChars: 29,
      maxLines: 2
    },

    description: {
      x: 68,
      y: 414,
      width: 900,
      font: 23,
      lineHeight: 31,
      maxChars: 65,
      maxLines: 2
    },

    image: {
      x: 112,
      y: 526,
      width: 856,
      height: 455
    },

    cta: {
      x: 62,
      y: 1030,
      width: 956,
      height: 94
    },

    footer: {
      x: 68,
      phoneY: 1192,
      websiteY: 1234,
      ruleY: 1290
    }
  },

  square: {
    width: 1080,
    height: 1080,
    label: 'Square post',
    logoBox: { x: 54, y: 8, width: 444, height: 94 },
    logo: { x: 58, y: 15, size: 62 },
    brand: { x: 136, y: 61, font: 30, tagline: 16 },

    category: {
      x: 62,
      y: 165,
      font: 15,
      maxChars: 31,
      maxWidth: 560
    },

    title: {
      x: 62,
      y: 232,
      width: 950,
      font: 51,
      lineHeight: 59,
      maxChars: 30,
      maxLines: 2
    },

    description: {
      x: 64,
      y: 368,
      width: 910,
      font: 21,
      lineHeight: 28,
      maxChars: 68,
      maxLines: 2
    },

    image: {
      x: 112,
      y: 454,
      width: 856,
      height: 346
    },

    cta: {
      x: 60,
      y: 835,
      width: 960,
      height: 83
    },

    footer: {
      x: 64,
      phoneY: 970,
      websiteY: 1005,
      ruleY: 1040
    }
  }
};

const COLORS = {
  ink: '#20262B',
  muted: '#46515A',
  orange: '#F07828',
  orangeDark: '#A8430C',
  cream: '#F7F4EF',
  pale: '#EEEAE3',
  white: '#FFFFFF',
  line: '#E5E0D9',
  slate: '#39434A'
};

function safeText(value, fallback = '') {
  return String(value ?? fallback)
    .replace(/\s+/g, ' ')
    .trim();
}

function parseJson(value, fallback) {
  if (value && typeof value === 'object') return value;

  if (typeof value !== 'string' || !value.trim()) {
    return fallback;
  }

  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function xmlEscape(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function wrapText(value, maxChars, maxLines) {
  const sourceWords = safeText(value)
    .split(/\s+/)
    .filter(Boolean);

  const words = [];

  for (const sourceWord of sourceWords) {
    if (sourceWord.length <= maxChars) {
      words.push(sourceWord);
      continue;
    }

    for (
      let offset = 0;
      offset < sourceWord.length;
      offset += maxChars
    ) {
      words.push(sourceWord.slice(offset, offset + maxChars));
    }
  }

  const lines = [];
  let line = '';

  for (const word of words) {
    const candidate = line
      ? `${line} ${word}`
      : word;

    if (candidate.length <= maxChars) {
      line = candidate;
      continue;
    }

    if (line) lines.push(line);

    line = word;

    if (lines.length >= maxLines) break;
  }

  if (line && lines.length < maxLines) {
    lines.push(line);
  }

  const consumed = lines
    .join(' ')
    .split(/\s+/)
    .filter(Boolean)
    .length;

  if (consumed < words.length && lines.length) {
    const last = lines.length - 1;

    const clean = lines[last]
      .replace(/[.,;:!?]+$/, '');

    lines[last] = `${clean
      .slice(0, Math.max(1, maxChars - 1))
      .trimEnd()}…`;
  }

  return lines.slice(0, maxLines);
}

function singleLine(value, maxChars) {
  const text = safeText(value);

  if (text.length <= maxChars) return text;

  return `${text
    .slice(0, Math.max(1, maxChars - 1))
    .trimEnd()}…`;
}

function svgText(lines, {
  x,
  y,
  fontSize,
  lineHeight,
  fill,
  weight = 400,
  family = 'Arial, sans-serif',
  letterSpacing = 0
}) {
  if (!lines?.length) return '';

  return `
    <text
      x="${x}"
      y="${y}"
      fill="${fill}"
      font-family="${family}"
      font-size="${fontSize}"
      font-weight="${weight}"
      letter-spacing="${letterSpacing}"
    >
      ${lines
        .map((line, index) => `
          <tspan
            x="${x}"
            dy="${index === 0 ? 0 : lineHeight}"
          >${xmlEscape(line)}</tspan>
        `)
        .join('')}
    </text>
  `;
}

function customBrandMarkSvg(box, businessName) {
  const { x, y, size } = box;
  const scale = size / 116;

  const words = safeText(
    businessName,
    'Pastel Pro Merchants'
  )
    .split(/\s+/)
    .filter(Boolean);

  const initials = (
    words.length > 1
      ? words.slice(0, 2).map((word) => word[0])
      : (words[0] || 'P').slice(0, 2)
  )
    .join('')
    .toUpperCase();

  return `
    <g transform="translate(${x} ${y}) scale(${scale})">
      <rect
        x="0"
        y="0"
        width="116"
        height="116"
        rx="25"
        fill="${COLORS.ink}"
      />

      <text
        x="58"
        y="76"
        text-anchor="middle"
        fill="${COLORS.orange}"
        font-family="Georgia, serif"
        font-size="53"
        font-weight="700"
        letter-spacing="-4"
      >${xmlEscape(initials)}</text>
    </g>
  `;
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

    return url.hostname.replace(/^www\./, 'www.')
      + (url.pathname === '/' ? '' : url.pathname);
  } catch {
    return '';
  }
}

function configuredImageHost(hostname) {
  const host = hostname.toLowerCase();

  if (
    IMAGE_HOSTS.has(host)
    || host.endsWith('.imagedelivery.net')
  ) {
    return true;
  }

  for (const variable of [
    'CLOUDINARY_DELIVERY_BASE_URL',
    'CF_IMAGES_DELIVERY_BASE_URL',
    'R2_PUBLIC_BASE_URL'
  ]) {
    const configured = process.env[variable];

    if (!configured) continue;

    try {
      if (
        new URL(configured).hostname.toLowerCase() === host
      ) {
        return true;
      }
    } catch {
      // Ignore malformed optional environment values.
    }
  }

  return false;
}

async function fetchTrustedImage(rawUrl) {
  let current = new URL(rawUrl);
  let response;

  const retryableStatuses = new Set([
    420,
    423,
    429,
    500,
    502,
    503,
    504
  ]);

  const redirectStatuses = new Set([
    301,
    302,
    303,
    307,
    308
  ]);

  const maxRedirects = 4;
  let redirectCount = 0;

  while (redirectCount <= maxRedirects) {
    if (
      current.protocol !== 'https:'
      || !configuredImageHost(current.hostname)
    ) {
      throw new Error(
        'The image URL or redirect target is not on an approved HTTPS image host.'
      );
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      response = await fetch(current, {
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
        headers: {
          'User-Agent': 'PastelProMerchants-SocialPoster/1.0',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5'
        }
      });

      if (
        !retryableStatuses.has(response.status)
        || attempt === 4
      ) {
        break;
      }

      const retryAfter = Number(
        response.headers.get('retry-after')
      );

      const waitMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 8000)
          : 1000 * (attempt + 1);

      await new Promise((resolve) => {
        setTimeout(resolve, waitMs);
      });
    }

    if (!redirectStatuses.has(response.status)) {
      break;
    }

    const location = response.headers.get('location');

    if (!location) {
      throw new Error(
        'Image redirect did not include a destination.'
      );
    }

    current = new URL(location, current);
    redirectCount += 1;
  }

  if (!response?.ok) {
    throw new Error(
      `Image server responded with HTTP ${response?.status || 'unknown'}.`
    );
  }

  const contentType = response.headers.get('content-type') || '';

  if (!contentType.toLowerCase().startsWith('image/')) {
    throw new Error(
      `Image server returned a non-image response (${contentType || 'unknown content type'}).`
    );
  }

  const declaredLength = Number(
    response.headers.get('content-length') || 0
  );

  if (declaredLength > MAX_IMAGE_BYTES) {
    throw new Error('Image is larger than the 24 MB limit.');
  }

  const bytes = Buffer.from(await response.arrayBuffer());

  if (!bytes.length) {
    throw new Error(
      'The image server returned an empty file.'
    );
  }

  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new Error(
      'Downloaded image is larger than the 24 MB limit.'
    );
  }

  return bytes;
}

function normaliseManagedUploadPath(value) {
  const raw = safeText(value);

  if (!raw) return '';

  try {
    const parsed = new URL(raw);

    if (
      /^\/uploads\/(?:products|branding)\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/.test(
        parsed.pathname
      )
    ) {
      return parsed.pathname;
    }
  } catch {
    if (/^uploads\/(?:products|branding)\//.test(raw)) {
      return `/${raw}`;
    }
  }

  return raw;
}

function cloudinaryBackgroundRemovedUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);

    const customHost = process.env.CLOUDINARY_DELIVERY_BASE_URL
      ? new URL(
          process.env.CLOUDINARY_DELIVERY_BASE_URL
        ).hostname
      : '';

    if (
      url.hostname !== 'res.cloudinary.com'
      && url.hostname !== customHost
    ) {
      return '';
    }

    const marker = '/image/upload/';
    const markerIndex = url.pathname.indexOf(marker);

    if (markerIndex < 0) return '';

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

    if (!asset.length) return '';

    url.pathname = `${prefix}${[
      ...transforms,
      'e_background_removal,f_png',
      ...asset
    ].join('/')}`;

    return url.toString();
  } catch {
    return '';
  }
}

async function loadStoredImage(imageUrl, allowedFolders) {
  const url = normaliseManagedUploadPath(imageUrl);

  if (!url) return null;

  let managedError = null;

  try {
    const stored = await getManagedImageBuffer(
      url,
      allowedFolders
    );

    if (stored) {
      const bytes = Buffer.isBuffer(stored)
        ? stored
        : Buffer.from(stored);

      if (bytes.length <= MAX_IMAGE_BYTES) {
        return bytes;
      }

      throw new Error(
        'Stored image exceeds the 24 MB processing limit.'
      );
    }
  } catch (error) {
    managedError = error;
  }

  try {
    const parsed = new URL(url);

    if (
      parsed.protocol !== 'https:'
      || !configuredImageHost(parsed.hostname)
    ) {
      if (managedError) throw managedError;

      return null;
    }

    return await fetchTrustedImage(url);
  } catch (error) {
    const detail = error?.message || managedError?.message;

    if (detail) throw new Error(detail);

    return null;
  }
}

async function hasTransparency(bytes) {
  try {
    const metadata = await sharp(bytes, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error'
    }).metadata();

    return Boolean(
      metadata.hasAlpha
      && ['png', 'webp', 'avif'].includes(metadata.format)
    );
  } catch {
    return false;
  }
}

async function loadTransparentProductImage(imageUrls) {
  const failures = [];

  for (const imageUrl of imageUrls) {
    const url = safeText(imageUrl);

    if (!url) continue;

    const transparentUrl = cloudinaryBackgroundRemovedUrl(url);

    const candidates = [
      ...new Set([
        transparentUrl,
        url
      ].filter(Boolean))
    ];

    for (const candidate of candidates) {
      try {
        const bytes = await loadStoredImage(
          candidate,
          ['products']
        );

        if (!bytes) {
          failures.push(
            'Image could not be fetched from its saved storage URL.'
          );

          continue;
        }

        if (await hasTransparency(bytes)) {
          return bytes;
        }

        failures.push(
          'The saved image has no transparent alpha channel.'
        );
      } catch (error) {
        failures.push(
          error?.message || 'Image processing failed.'
        );
      }
    }
  }

  const uniqueFailures = [
    ...new Set(failures)
  ].slice(0, 3);

  const reason = uniqueFailures.length
    ? ` Details: ${uniqueFailures.join(' ')}`
    : '';

  throw new Error(
    'A background-free product image could not be prepared. Re-upload the primary image using Cloudinary with Background Removal enabled, then save the product again.'
    + reason
  );
}

async function normaliseArtwork(bytes, width, height) {
  const metadata = await sharp(bytes, {
    limitInputPixels: MAX_IMAGE_PIXELS,
    failOn: 'error'
  }).metadata();

  let image = sharp(bytes, {
    limitInputPixels: MAX_IMAGE_PIXELS,
    failOn: 'error'
  }).rotate();

  if (metadata.hasAlpha) {
    image = image.trim({
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0
      },
      threshold: 8
    });
  }

  return image
    .resize({
      width,
      height,
      fit: 'inside',
      withoutEnlargement: true,
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0
      }
    })
    .png({
      compressionLevel: 9,
      adaptiveFiltering: true
    })
    .toBuffer();
}

function estimateTextWidth(text, fontSize) {
  const value = String(text ?? '');
  let units = 0;

  for (const char of value) {
    if (/[ilI.,:;!'|]/.test(char)) {
      units += 0.27;
    } else if (/[MW@%&]/.test(char)) {
      units += 0.82;
    } else if (/[A-Z0-9]/.test(char)) {
      units += 0.62;
    } else if (/\s/.test(char)) {
      units += 0.30;
    } else {
      units += 0.52;
    }
  }

  return units * fontSize;
}

function buildPosterSvg({
  product,
  settings,
  format,
  logoUploaded
}) {
  const layout = FORMATS[format];
  const { width, height } = layout;

  const name = safeText(product.name, 'Product');

  const businessName = safeText(
    settings.business_name,
    'Pastel Pro Merchants'
  );

  const tagline = safeText(
    settings.tagline,
    'Hardware & Plumbing Solutions'
  );

  const description = safeText(
    product.short_description || product.description,
    product.category_name
      ? `Explore this product from our ${product.category_name} collection.`
      : 'Explore this product from our collection.'
  );

  const category = singleLine(
    safeText(
      product.category_name,
      'PRODUCT COLLECTION'
    ).toUpperCase(),
    layout.category.maxChars
  );

  const titleLines = wrapText(
    name,
    layout.title.maxChars,
    layout.title.maxLines
  );

  const descriptionLines = wrapText(
    description,
    layout.description.maxChars,
    layout.description.maxLines
  );

  const titleWidth = Math.max(
    ...titleLines.map((line) =>
      estimateTextWidth(line, 1)
    ),
    1
  );

  const titleFont = Math.max(
    34,
    Math.min(
      layout.title.font,
      layout.title.width / titleWidth
    )
  );

  const titleLineHeight = Math.round(
    titleFont * (format === 'story' ? 1.15 : 1.12)
  );

  const phoneText = 'CALL / WHATSAPP  0721 589 043';

  const website = normaliseWebsite(settings.website)
    || 'pastelpro.co.ke';

  const websiteText = singleLine(website, 48);

  const logo = layout.logo;
  const footer = layout.footer;

  const logoBackground = logoUploaded
    ? ''
    : `
      <rect
        x="${logo.x}"
        y="${logo.y}"
        width="${logo.size}"
        height="${logo.size}"
        rx="${Math.round(logo.size * .22)}"
        fill="${COLORS.ink}"
      />
    `;

  const logoMarkup = logoUploaded
    ? ''
    : customBrandMarkSvg(logo, businessName);

  const brandFallback = logoUploaded
    ? ''
    : `
      <text
        x="${layout.brand.x}"
        y="${layout.brand.y}"
        fill="${COLORS.ink}"
        font-family="Georgia, serif"
        font-size="${layout.brand.font}"
        font-weight="700"
      >${xmlEscape(singleLine(businessName, 30))}</text>

      <text
        x="${layout.brand.x}"
        y="${layout.brand.y + 29}"
        fill="${COLORS.muted}"
        font-family="Arial, sans-serif"
        font-size="${layout.brand.tagline}"
        letter-spacing=".8"
      >${xmlEscape(singleLine(tagline, 48))}</text>
    `;

  const categoryFont = layout.category.font;
  const categoryLetterSpacing = 1.05;

  const categoryPaddingX = format === 'story'
    ? 25
    : 22;

  const categoryPaddingY = format === 'story'
    ? 13
    : 12;

  const categoryTextWidth =
    estimateTextWidth(category, categoryFont)
    + Math.max(0, category.length - 1)
      * categoryLetterSpacing;

  const categoryWidth = Math.min(
    layout.category.maxWidth,
    Math.max(
      150,
      Math.ceil(
        categoryTextWidth + categoryPaddingX * 2
      )
    )
  );

  const categoryHeight =
    categoryFont + categoryPaddingY * 2;

  const categoryTop =
    layout.category.y
    - categoryFont
    - categoryPaddingY
    + 3;

  const cta = layout.cta;

  const ctaTitleSize = format === 'story'
    ? 31
    : format === 'feed'
      ? 27
      : 24;

  const ctaSubSize = format === 'story'
    ? 21
    : format === 'feed'
      ? 18
      : 16;

  const ctaTitleY = cta.y + (
    format === 'story'
      ? 48
      : format === 'feed'
        ? 39
        : 34
  );

  const ctaSubY = cta.y + (
    format === 'story'
      ? 83
      : format === 'feed'
        ? 67
        : 59
  );

  return Buffer.from(`
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="${width}"
      height="${height}"
      viewBox="0 0 ${width} ${height}"
    >
      <defs>
        <linearGradient
          id="paper"
          x1="0"
          y1="0"
          x2="1"
          y2="1"
        >
          <stop offset="0" stop-color="#FFFEFC"/>
          <stop
            offset="1"
            stop-color="${COLORS.cream}"
          />
        </linearGradient>
      </defs>

      <rect
        width="${width}"
        height="${height}"
        fill="url(#paper)"
      />

      ${logoBackground}
      ${logoMarkup}
      ${brandFallback}

      <rect
        x="${layout.category.x}"
        y="${categoryTop}"
        width="${categoryWidth}"
        height="${categoryHeight}"
        rx="${Math.round(categoryHeight / 2)}"
        fill="#F07828"
      />

      <text
        x="${layout.category.x + categoryPaddingX}"
        y="${layout.category.y}"
        fill="#20262B"
        font-family="Arial, sans-serif"
        font-size="${categoryFont}"
        font-weight="800"
        letter-spacing="${categoryLetterSpacing}"
      >${xmlEscape(category)}</text>

      ${svgText(titleLines, {
        x: layout.title.x,
        y: layout.title.y,
        fontSize: titleFont,
        lineHeight: titleLineHeight,
        fill: COLORS.ink,
        weight: 700,
        family: 'Georgia, serif',
        letterSpacing: -0.8
      })}

      ${svgText(descriptionLines, {
        x: layout.description.x,
        y: layout.description.y,
        fontSize: layout.description.font,
        lineHeight: layout.description.lineHeight,
        fill: COLORS.muted,
        weight: 400,
        family: 'Arial, sans-serif'
      })}

      <rect
        x="${cta.x}"
        y="${cta.y}"
        width="${cta.width}"
        height="${cta.height}"
        rx="${Math.round(cta.height * .23)}"
        fill="${COLORS.ink}"
      />

      <text
        x="${cta.x + 38}"
        y="${ctaTitleY}"
        fill="#FFFFFF"
        font-family="Georgia, serif"
        font-size="${ctaTitleSize}"
        font-weight="700"
      >HAVE A PROJECT IN MIND?</text>

      <text
        x="${cta.x + 39}"
        y="${ctaSubY}"
        fill="#E6DED5"
        font-family="Arial, sans-serif"
        font-size="${ctaSubSize}"
      >Talk to our team about this product</text>

      <text
        x="${footer.x}"
        y="${footer.phoneY}"
        fill="${COLORS.ink}"
        font-family="Arial, sans-serif"
        font-size="${format === 'story' ? 22 : format === 'feed' ? 18 : 16}"
        font-weight="800"
        letter-spacing=".4"
      >${xmlEscape(phoneText)}</text>

      <text
        x="${footer.x}"
        y="${footer.websiteY}"
        fill="${COLORS.orangeDark}"
        font-family="Arial, sans-serif"
        font-size="${format === 'story' ? 21 : format === 'feed' ? 17 : 15}"
        font-weight="700"
      >${xmlEscape(websiteText)}</text>

      <text
        x="${width - footer.x}"
        y="${footer.websiteY}"
        text-anchor="end"
        fill="#8A8178"
        font-family="Arial, sans-serif"
        font-size="${format === 'story' ? 16 : 13}"
        letter-spacing="1.1"
      >PRODUCT ENQUIRIES WELCOME</text>
    </svg>
  `, 'utf8');
}

function makeFilename(product, format) {
  const name = safeText(product.name, 'product')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70) || 'product';

  return `pastel-pro-${name}-${format}.png`;
}

export async function renderSocialPoster({
  product,
  settings,
  format,
  productImage,
  logoImage
}) {
  const layout = FORMATS[format];

  if (!layout) {
    throw new Error('Unsupported poster format.');
  }

  const productArtwork = await normaliseArtwork(
    productImage,
    layout.image.width,
    layout.image.height
  );

  const productMeta = await sharp(productArtwork).metadata();

  // Product shadow only. The logo receives no shadow or blur.
  const shadowArtwork = await sharp(productArtwork, {
    limitInputPixels: MAX_IMAGE_PIXELS,
    failOn: 'error'
  })
    .tint({
      r: 32,
      g: 38,
      b: 43
    })
    .blur(format === 'story' ? 18 : 13)
    .extend({
      top: 18,
      bottom: 18,
      left: 18,
      right: 18,
      background: {
        r: 0,
        g: 0,
        b: 0,
        alpha: 0
      }
    })
    .png()
    .toBuffer();

  const imageLeft =
    layout.image.x
    + Math.round(
      (layout.image.width - productMeta.width) / 2
    );

  const imageTop =
    layout.image.y
    + Math.round(
      (layout.image.height - productMeta.height) / 2
    );

  // Prepare the uploaded logo without applying any visual effects.
  const logoArtwork = logoImage
    ? await sharp(logoImage, {
        limitInputPixels: MAX_IMAGE_PIXELS,
        failOn: 'error'
      })
        .rotate()
        .trim({
          background: {
            r: 0,
            g: 0,
            b: 0,
            alpha: 0
          },
          threshold: 3
        })
        .resize({
          width: layout.logoBox.width,
          height: layout.logoBox.height,
          fit: 'inside',
          withoutEnlargement: false,
          background: {
            r: 0,
            g: 0,
            b: 0,
            alpha: 0
          }
        })
        .png()
        .toBuffer()
    : null;

  const baseSvg = buildPosterSvg({
    product,
    settings,
    format,
    logoUploaded: Boolean(logoArtwork)
  });

  const composites = [
    {
      input: baseSvg,
      left: 0,
      top: 0
    },
    {
      input: shadowArtwork,
      left: Math.max(0, imageLeft - 18),
      top: Math.max(0, imageTop - 18),
      opacity: 0.12
    },
    {
      input: productArtwork,
      left: imageLeft,
      top: imageTop
    }
  ];

  // LOGO: no blur, no shadow, no tint, no background.
  // The original logo is placed directly on the poster.
  if (logoArtwork) {
    const logoMeta = await sharp(logoArtwork).metadata();

    const logoLeft = layout.logoBox.x;

    const logoTop =
      layout.logoBox.y
      + Math.round(
        (layout.logoBox.height - logoMeta.height) / 2
      );

    composites.push({
      input: logoArtwork,
      left: logoLeft,
      top: logoTop
    });
  }

  return sharp({
    create: {
      width: layout.width,
      height: layout.height,
      channels: 4,
      background: COLORS.cream
    }
  })
    .composite(composites)
    .png({
      compressionLevel: 9,
      adaptiveFiltering: true
    })
    .toBuffer();
}

// Dependency-free ZIP writer for bulk poster downloads.
const ZIP_CRC_TABLE = (() => {
  const table = new Uint32Array(256);

  for (let n = 0; n < 256; n += 1) {
    let c = n;

    for (let k = 0; k < 8; k += 1) {
      c = (c & 1)
        ? (0xEDB88320 ^ (c >>> 1))
        : (c >>> 1);
    }

    table[n] = c >>> 0;
  }

  return table;
})();

function zipCrc32(buffer) {
  let crc = 0xFFFFFFFF;

  for (const byte of buffer) {
    crc = ZIP_CRC_TABLE[
      (crc ^ byte) & 0xFF
    ] ^ (crc >>> 8);
  }

  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function zipDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());

  const dosTime =
    (date.getHours() << 11)
    | (date.getMinutes() << 5)
    | Math.floor(date.getSeconds() / 2);

  const dosDate =
    ((year - 1980) << 9)
    | ((date.getMonth() + 1) << 5)
    | date.getDate();

  return {
    dosTime,
    dosDate
  };
}

function createStoreZip(entries) {
  const localParts = [];
  const centralParts = [];

  const { dosTime, dosDate } = zipDosDateTime();

  let localOffset = 0;

  for (const entry of entries) {
    const name = Buffer.from(
      String(entry.name).replaceAll('\\', '/'),
      'utf8'
    );

    const data = Buffer.isBuffer(entry.data)
      ? entry.data
      : Buffer.from(entry.data);

    const crc = zipCrc32(data);

    if (
      data.length > 0xFFFFFFFF
      || localOffset > 0xFFFFFFFF
    ) {
      throw new Error(
        'The poster archive exceeds the ZIP32 size limit. Download a smaller selection.'
      );
    }

    const local = Buffer.alloc(30 + name.length);

    local.writeUInt32LE(0x04034B50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);

    name.copy(local, 30);

    localParts.push(local, data);

    const central = Buffer.alloc(46 + name.length);

    central.writeUInt32LE(0x02014B50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(localOffset, 42);

    name.copy(central, 46);

    centralParts.push(central);

    localOffset += local.length + data.length;
  }

  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);

  end.writeUInt32LE(0x06054B50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([
    ...localParts,
    centralDirectory,
    end
  ]);
}

function productImageUrls(product) {
  const gallery = parseJson(product.gallery, []);

  const galleryUrls = Array.isArray(gallery)
    ? gallery.map((item) =>
        typeof item === 'string'
          ? item
          : item?.url || item?.image_url
      )
    : [];

  return [
    ...galleryUrls,
    product.image_url
  ].filter((item, index, values) =>
    typeof item === 'string'
    && item.trim()
    && values.indexOf(item) === index
  );
}

async function renderProductPosterFromSettings({
  product,
  settings,
  format,
  logoImage
}) {
  const productImage = await loadTransparentProductImage(
    productImageUrls(product)
  );

  return renderSocialPoster({
    product,
    settings,
    format,
    productImage,
    logoImage
  });
}

export default async function socialPosterRoutes(
  app,
  options = {}
) {
  const authenticateAdmin = options.authenticateAdmin;

  if (!authenticateAdmin) {
    throw new Error(
      'socialPosterRoutes requires the application admin authentication preHandler. Pass { authenticateAdmin } when registering the route.'
    );
  }

  // ---------------------------------------------------------
  // SINGLE PRODUCT POSTER
  // ---------------------------------------------------------

  app.get(
    '/api/admin/products/:productId/social-poster',
    {
      preHandler: authenticateAdmin,

      schema: {
        params: {
          type: 'object',
          required: ['productId'],

          properties: {
            productId: {
              type: 'string',
              pattern: '^[0-9]+$'
            }
          }
        },

        querystring: {
          type: 'object',

          properties: {
            format: {
              type: 'string',
              enum: ['story', 'feed', 'square'],
              default: 'story'
            }
          }
        }
      }
    },
    async (request, reply) => {
      const { productId } = request.params;
      const format = request.query.format || 'story';

      try {
        const [
          productResult,
          settingsResult
        ] = await Promise.all([
          app.pg.query(`
            SELECT
              p.*,
              c.name AS category_name
            FROM products p
            LEFT JOIN categories c
              ON c.id = p.category_id
            WHERE p.id = $1
            LIMIT 1
          `, [productId]),

          app.pg.query(`
            SELECT *
            FROM business_settings
            WHERE id = 1
            LIMIT 1
          `)
        ]);

        const product = productResult.rows[0];

        if (!product) {
          return reply.code(404).send({
            error: 'The selected product could not be found.'
          });
        }

        const settings = settingsResult.rows[0] || {};

        const logoImage = settings.logo_url
          ? await loadStoredImage(
              settings.logo_url,
              ['products', 'branding']
            )
          : null;

        let png;

        try {
          png = await renderProductPosterFromSettings({
            product,
            settings,
            format,
            logoImage
          });
        } catch (imageError) {
          request.log.warn({
            productId,
            reason: imageError.message
          }, 'Product poster image could not be prepared');

          return reply.code(422).send({
            error: imageError.message
          });
        }

        const filename = makeFilename(product, format);

        reply
          .header('Content-Type', 'image/png')
          .header('Content-Length', String(png.length))
          .header(
            'Content-Disposition',
            `inline; filename="${filename}"`
          )
          .header(
            'Cache-Control',
            'private, no-store, max-age=0'
          )
          .header(
            'X-Content-Type-Options',
            'nosniff'
          );

        return reply.send(png);
      } catch (error) {
        request.log.error({
          err: error,
          productId,
          format
        }, 'Product social poster generation failed');

        return reply.code(500).send({
          error: 'The poster could not be generated. Please try again or check the product image.'
        });
      }
    }
  );

  // ---------------------------------------------------------
  // BULK POSTER EXPORT
  // ---------------------------------------------------------

  app.post(
    '/api/admin/products/social-posters/bulk',
    {
      preHandler: authenticateAdmin,

      schema: {
        body: {
          type: 'object',

          required: [
            'productIds',
            'format'
          ],

          additionalProperties: false,

          properties: {
            productIds: {
              type: 'array',
              minItems: 1,
              maxItems: 250,
              uniqueItems: true,

              items: {
                anyOf: [
                  {
                    type: 'string',
                    pattern: '^[0-9]+$'
                  },
                  {
                    type: 'integer',
                    minimum: 1
                  }
                ]
              }
            },

            format: {
              type: 'string',
              enum: [
                'story',
                'feed',
                'square'
              ]
            }
          }
        }
      }
    },
    async (request, reply) => {
      const productIds = [
        ...new Set(
          request.body.productIds.map(String)
        )
      ];

      const format = request.body.format;
      const maxArchiveBytes = 220 * 1024 * 1024;

      try {
        const [
          productsResult,
          settingsResult
        ] = await Promise.all([
          app.pg.query(`
            SELECT
              p.*,
              c.name AS category_name
            FROM products p
            LEFT JOIN categories c
              ON c.id = p.category_id
            WHERE p.id = ANY($1::bigint[])
          `, [productIds]),

          app.pg.query(`
            SELECT *
            FROM business_settings
            WHERE id = 1
            LIMIT 1
          `)
        ]);

        const productsById = new Map(
          productsResult.rows.map((product) => [
            String(product.id),
            product
          ])
        );

        const settings = settingsResult.rows[0] || {};

        const logoImage = settings.logo_url
          ? await loadStoredImage(
              settings.logo_url,
              ['products', 'branding']
            )
          : null;

        const entries = [];
        const skipped = [];

        let totalPngBytes = 0;

        for (
          let productIndex = 0;
          productIndex < productIds.length;
          productIndex += 1
        ) {
          const productId = productIds[productIndex];
          const product = productsById.get(productId);

          if (!product) {
            skipped.push({
              id: productId,
              name: 'Unknown product',
              reason: 'Product was not found.'
            });

            continue;
          }

          try {
            const png = await renderProductPosterFromSettings({
              product,
              settings,
              format,
              logoImage
            });

            if (
              totalPngBytes + png.length
              > maxArchiveBytes
            ) {
              skipped.push({
                id: productId,
                name: product.name,
                reason: 'Archive size limit reached. Download the remaining products in another batch.'
              });

              for (
                const remainingId
                of productIds.slice(productIndex + 1)
              ) {
                const remaining = productsById.get(remainingId);

                skipped.push({
                  id: remainingId,
                  name: safeText(
                    remaining?.name,
                    `Product ${remainingId}`
                  ),
                  reason: 'Not processed because the archive size limit was reached.'
                });
              }

              break;
            }

            totalPngBytes += png.length;

            const baseFilename = makeFilename(
              product,
              format
            ).replace(
              /\.png$/i,
              `-${product.id}.png`
            );

            entries.push({
              name: baseFilename,
              data: png
            });
          } catch (error) {
            request.log.warn({
              productId,
              reason: error.message
            }, 'Bulk social poster skipped a product');

            skipped.push({
              id: productId,
              name: safeText(
                product.name,
                `Product ${productId}`
              ),
              reason: error.message
                || 'Poster generation failed.'
            });
          }
        }

        if (!entries.length) {
          return reply.code(422).send({
            error: 'No posters could be generated from the selected products.',
            skipped: skipped.slice(0, 12)
          });
        }

        const summary = [
          'PASTEL PRO MERCHANTS — BULK POSTER EXPORT',
          `Format: ${format} (${FORMATS[format].width} × ${FORMATS[format].height})`,
          `Generated: ${entries.length}`,
          `Skipped: ${skipped.length}`,
          '',

          ...(skipped.length
            ? [
                'SKIPPED PRODUCTS',

                ...skipped.map((item) =>
                  `#${item.id} — ${item.name}: ${item.reason}`
                )
              ]
            : [
                'All selected posters were generated successfully.'
              ])
        ].join('\n');

        if (skipped.length) {
          entries.push({
            name: 'EXPORT-REPORT.txt',
            data: Buffer.from(summary, 'utf8')
          });
        }

        const archive = createStoreZip(entries);

        reply
          .header('Content-Type', 'application/zip')
          .header('Content-Length', String(archive.length))
          .header(
            'Content-Disposition',
            `attachment; filename="pastel-pro-posters-${format}.zip"`
          )
          .header(
            'Cache-Control',
            'private, no-store, max-age=0'
          )
          .header(
            'X-Poster-Succeeded',
            String(
              entries.length - (skipped.length ? 1 : 0)
            )
          )
          .header(
            'X-Poster-Skipped',
            String(skipped.length)
          )
          .header(
            'X-Content-Type-Options',
            'nosniff'
          );

        return reply.send(archive);
      } catch (error) {
        request.log.error({
          err: error,
          productCount: productIds.length,
          format
        }, 'Bulk social poster export failed');

        return reply.code(500).send({
          error: 'The selected posters could not be packaged. Please try a smaller selection.'
        });
      }
    }
  );
}
