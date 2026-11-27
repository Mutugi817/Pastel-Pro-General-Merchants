const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

/**
 * Resolve local uploads against the backend origin while leaving absolute CDN/R2
 * URLs untouched. This keeps the same product image working in development and
 * when the React app is hosted separately from the Fastify API.
 */
export function resolveImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const url = value.trim();
  if (/^(https?:|data:|blob:)/i.test(url)) return url;
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}


/**
 * Product cut-outs are delivered with Cloudinary's background-removal effect.
 * This also upgrades legacy Cloudinary product URLs at read time, so existing
 * catalog rows render as transparent product photography without rewriting DB
 * data. Branding and full-scene artwork must continue using resolveImageUrl().
 */
export function resolveProductImageUrl(value) {
  const resolved = resolveImageUrl(value);
  if (!resolved) return '';

  try {
    const url = new URL(resolved, window.location.origin);
    if (url.hostname !== 'res.cloudinary.com') return resolved;
    const marker = '/image/upload/';
    const markerIndex = url.pathname.indexOf(marker);
    if (markerIndex < 0) return resolved;

    const prefix = url.pathname.slice(0, markerIndex + marker.length);
    const parts = url.pathname.slice(markerIndex + marker.length).split('/').filter(Boolean);
    const versionIndex = parts.findIndex((part) => /^v\d+$/.test(part));
    const isTransform = (part) => /^(?:a_|ar_|b_|c_|dpr_|e_|f_|fl_|g_|h_|l_|o_|q_|r_|t_|u_|w_|x_|y_|z_)/.test(part);
    const firstAssetPart = parts.findIndex((part) => !isTransform(part));
    const assetIndex = versionIndex >= 0 ? versionIndex : Math.max(0, firstAssetPart);
    const transforms = parts.slice(0, assetIndex).flatMap((part) => part.split(','));
    const hasBackgroundRemoval = transforms.includes('e_background_removal');
    const asset = parts.slice(assetIndex);
    if (!asset.length) return resolved;

    // Keep existing crop/resize instructions, but force an alpha-capable output
    // format. f_auto/f_jpg can otherwise override the browser's transparency.
    const safeTransforms = transforms.filter((token) => !/^f_/.test(token));
    const effectTransforms = hasBackgroundRemoval
      ? safeTransforms
      : [...safeTransforms, 'e_background_removal'];

    url.pathname = `${prefix}${[...effectTransforms, 'f_webp', 'q_auto', ...asset].join('/')}`;
    return url.toString();
  } catch {
    return resolved;
  }
}

/** Always place the saved card image first, followed by the remaining gallery. */
export function getProductImages(product) {
  if (!product) return [];
  const gallery = Array.isArray(product.gallery)
    ? product.gallery.filter((url) => typeof url === 'string' && url.trim())
    : [];
  // The ordered gallery is authoritative. Its first entry is the card/PDF
  // photograph; image_url is retained as a compatibility fallback for older rows.
  const primary = gallery[0] || (typeof product.image_url === 'string' && product.image_url.trim()
    ? product.image_url.trim()
    : '');
  return [...new Set([...(primary ? [primary] : []), ...gallery])];
}

/** Prepare API product data for the admin editor; image_url remains canonical. */
export function toEditableProduct(product) {
  const gallery = getProductImages(product);
  return { ...product, gallery, image_url: gallery[0] || '' };
}
