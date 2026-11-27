import 'dotenv/config';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client
} from '@aws-sdk/client-s3';

/**
 * Image storage adapter for Pastel Pro Merchants.
 *
 * Supported providers:
 * - cloudflare-images: purpose-built image hosting, variants and delivery.
 * - cloudinary: image hosting, transformations and CDN delivery.
 * - r2: S3-compatible object storage (legacy/general-purpose option).
 * - local: persistent local filesystem storage.
 *
 * `IMAGE_PROVIDER=auto` chooses the first fully configured provider in the
 * order Cloudflare Images, Cloudinary, R2, then local filesystem.
 * Stored URLs are self-describing, so old images remain readable after the
 * active provider is switched, provided their original provider is reachable.
 */

const uploadRoot = path.resolve(process.env.UPLOAD_DIR || 'uploads');
const trim = (value) => String(value || '').trim();
const has = (...values) => values.every((value) => trim(value).length > 0);

const cloudflareImagesConfigured = has(process.env.CF_IMAGES_ACCOUNT_ID, process.env.CF_IMAGES_API_TOKEN);
const cloudinaryConfigured = has(process.env.CLOUDINARY_CLOUD_NAME, process.env.CLOUDINARY_API_KEY, process.env.CLOUDINARY_API_SECRET);
const r2Configured = has(
  process.env.R2_ACCOUNT_ID,
  process.env.R2_ACCESS_KEY_ID,
  process.env.R2_SECRET_ACCESS_KEY,
  process.env.R2_BUCKET_NAME,
  process.env.R2_PUBLIC_BASE_URL
);

const requestedProvider = trim(process.env.IMAGE_PROVIDER || 'auto').toLowerCase();
const providerNames = new Set(['auto', 'cloudflare-images', 'cloudinary', 'r2', 'local']);
if (!providerNames.has(requestedProvider)) {
  throw new Error(`Unsupported IMAGE_PROVIDER "${requestedProvider}". Use auto, cloudflare-images, cloudinary, r2 or local.`);
}

function chooseProvider() {
  if (requestedProvider === 'local') return 'local';
  if (requestedProvider === 'cloudflare-images') {
    if (!cloudflareImagesConfigured) throw new Error('IMAGE_PROVIDER=cloudflare-images requires CF_IMAGES_ACCOUNT_ID and CF_IMAGES_API_TOKEN.');
    return 'cloudflare-images';
  }
  if (requestedProvider === 'cloudinary') {
    if (!cloudinaryConfigured) throw new Error('IMAGE_PROVIDER=cloudinary requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.');
    return 'cloudinary';
  }
  if (requestedProvider === 'r2') {
    if (process.env.R2_ENABLED === 'false') throw new Error('IMAGE_PROVIDER=r2 conflicts with R2_ENABLED=false. Remove the legacy flag or set it to true.');
    if (!r2Configured) throw new Error('IMAGE_PROVIDER=r2 requires the R2 account, access key, secret, bucket and public base URL settings.');
    return 'r2';
  }

  // Backwards compatibility: R2_ENABLED=false explicitly disables R2 selection.
  if (cloudflareImagesConfigured) return 'cloudflare-images';
  if (cloudinaryConfigured) return 'cloudinary';
  if (process.env.R2_ENABLED !== 'false' && r2Configured) return 'r2';

  if (process.env.R2_ENABLED === 'true' && !r2Configured) {
    console.warn('[images] R2_ENABLED=true but one or more R2 values are missing. Using local storage.');
  }
  return 'local';
}

export const storageProvider = chooseProvider();

const r2PublicBase = trim(process.env.R2_PUBLIC_BASE_URL).replace(/\/+$/, '');
let r2PublicUrl = null;
if (r2PublicBase) {
  try { r2PublicUrl = new URL(r2PublicBase); }
  catch { if (storageProvider === 'r2') throw new Error('R2_PUBLIC_BASE_URL must be a valid HTTPS URL.'); }
  if (r2PublicUrl && r2PublicUrl.protocol !== 'https:' && storageProvider === 'r2') {
    throw new Error('R2_PUBLIC_BASE_URL must use HTTPS.');
  }
}

// Keep provider clients available when their credentials are present. This is
// important when the active provider changes but older catalog images still
// point at a previously used provider.
const r2Client = r2Configured
  ? new S3Client({
      region: 'auto',
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY
      }
    })
  : null;

let cloudinaryClient = null;
if (cloudinaryConfigured) {
  const cloudinaryModule = await import('cloudinary');
  cloudinaryClient = cloudinaryModule.v2;
  cloudinaryClient.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
  });
}

const allowedFolders = new Set(['products', 'branding']);

function transparentProductStorageError() {
  const error = new Error(
    'Transparent product cut-outs require IMAGE_PROVIDER=cloudinary and Cloudinary Background Removal enabled. ' +
    'Product uploads are blocked rather than saving an image with its background.'
  );
  error.statusCode = 422;
  return error;
}
const cloudflareApiBase = 'https://api.cloudflare.com/client/v4';

function validateObjectName(folder, filename) {
  if (!allowedFolders.has(folder)) throw new Error('Unsupported upload directory.');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/.test(filename)) throw new Error('Invalid upload filename.');
  return `${folder}/${filename}`;
}

function publicUrlForR2Key(key) {
  return `${r2PublicBase}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

async function cloudflareRequest(endpoint, options = {}) {
  const response = await fetch(`${cloudflareApiBase}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.CF_IMAGES_API_TOKEN}`,
      ...(options.headers || {})
    },
    signal: options.signal || AbortSignal.timeout(30_000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const detail = payload.errors?.map((item) => item.message).filter(Boolean).join('; ')
      || payload.messages?.map((item) => item.message).filter(Boolean).join('; ')
      || response.statusText;
    const error = new Error(`Cloudflare Images request failed (${response.status}): ${detail || 'Unknown provider error'}`);
    error.statusCode = response.status >= 400 && response.status < 500 ? 502 : 503;
    throw error;
  }
  return payload.result;
}

async function uploadToCloudflareImages({ bytes, filename, contentType, folder }) {
  const form = new FormData();
  form.append('file', new Blob([bytes], { type: contentType }), filename);
  form.append('requireSignedURLs', 'false');
  form.append('metadata', JSON.stringify({ app: 'pastel-pro-merchants', folder, originalFilename: filename }));

  const result = await cloudflareRequest(`/accounts/${encodeURIComponent(process.env.CF_IMAGES_ACCOUNT_ID)}/images/v1`, {
    method: 'POST',
    body: form
  });
  const variants = Array.isArray(result?.variants) ? result.variants : [];
  const desiredVariant = trim(process.env.CF_IMAGES_VARIANT || 'public');
  const imageUrl = variants.find((value) => String(value).replace(/\/+$/, '').endsWith(`/${desiredVariant}`)) || variants[0];
  if (!result?.id || !imageUrl) {
    throw new Error('Cloudflare Images accepted the upload but did not return a usable delivery URL. Check that a public delivery variant exists for this account.');
  }
  return {
    url: imageUrl,
    key: result.id,
    filename,
    storage: 'cloudflare-images',
    size: bytes.length,
    providerId: result.id,
    variants
  };
}

function uploadToCloudinary({ bytes, filename, contentType, folder, crop }) {
  if (!cloudinaryClient) throw new Error('Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.');
  const cloudFolder = [trim(process.env.CLOUDINARY_FOLDER || 'pastel-pro-merchants'), folder].filter(Boolean).join('/');
  const publicId = path.parse(filename).name;
  // Product photographs must be isolated cut-outs. Branding artwork, catalog covers,
  // banners and category photography must retain their designed backgrounds.
  const removeBackground = folder === 'products'
    && process.env.CLOUDINARY_BACKGROUND_REMOVAL !== 'false';

  return new Promise((resolve, reject) => {
    const stream = cloudinaryClient.uploader.upload_stream({
      resource_type: 'image',
      folder: cloudFolder,
      public_id: publicId,
      overwrite: false,
      unique_filename: false,
      use_filename: false,
      format: contentType === 'image/webp' ? 'webp' : undefined,
      context: { app: 'pastel-pro-merchants', asset_folder: folder }
    }, (error, result) => {
      if (error) return reject(error);
      if (!result?.secure_url || !result?.public_id) return reject(new Error('Cloudinary upload did not return a secure image URL.'));

      // The uploaded asset is the full-frame, EXIF-corrected source. Crop and
      // background removal are separate Cloudinary derivatives, so the original
      // composition remains available and neither operation overwrites it.
      const complete = async () => {
        let cropped = null;
        let transparent = null;
        let cropError = '';
        let backgroundRemovalError = '';
        const cropTransform = crop && [crop.x, crop.y, crop.width, crop.height].every(Number.isFinite)
          ? { crop: 'crop', x: crop.x, y: crop.y, width: crop.width, height: crop.height }
          : null;

        if (cropTransform) {
          try {
            const cropResult = await cloudinaryClient.uploader.explicit(result.public_id, {
              type: 'upload',
              eager: [cropTransform],
              eager_async: false
            });
            cropped = (Array.isArray(cropResult.eager) ? cropResult.eager : [])
              .find((item) => item?.secure_url && !item?.error) || null;
            if (!cropped) cropError = String(cropResult.eager?.find((item) => item?.error)?.error?.message || 'Cloudinary did not return the crop derivative.');
          } catch (processingError) {
            cropError = String(processingError?.message || 'Cloudinary cropping was unavailable.').slice(0, 300);
          }
        }

        if (removeBackground) {
          try {
            // Keep the AI crop and removal in one transformation chain. Force PNG
            // so the delivery asset retains the alpha channel in browsers/posters.
            const transforms = [
              ...(cropTransform ? [cropTransform] : []),
              { effect: 'background_removal' },
              { fetch_format: 'png' }
            ];
            const derived = await cloudinaryClient.uploader.explicit(result.public_id, {
              type: 'upload',
              eager: [{ transformation: transforms }],
              eager_async: false
            });
            transparent = (Array.isArray(derived.eager) ? derived.eager : [])
              .find((item) => item?.secure_url && !item?.error) || null;
            if (!transparent) {
              backgroundRemovalError = String(derived.eager?.find((item) => item?.error)?.error?.message || 'Cloudinary did not return a transparent PNG derivative.');
            }
          } catch (processingError) {
            backgroundRemovalError = String(processingError?.message || 'Cloudinary background removal was unavailable.').slice(0, 300);
          }

          // Do not silently save the original opaque photograph when removal was
          // requested. That creates the exact inconsistent storefront/poster
          // behaviour this product workflow is designed to prevent.
          if (!transparent?.secure_url) {
            try {
              await cloudinaryClient.uploader.destroy(result.public_id, { resource_type: 'image', invalidate: true });
            } catch (cleanupError) {
              console.warn('[images] Could not remove source asset after failed background removal', {
                publicId: result.public_id,
                error: cleanupError?.message || String(cleanupError)
              });
            }
            const failure = new Error(
              `Cloudinary background removal failed for this product image: ${backgroundRemovalError || 'No transparent derivative was returned.'} ` +
              'Confirm that the Background Removal feature is enabled for this Cloudinary account, then retry the upload.'
            );
            failure.statusCode = 422;
            throw failure;
          }
        }

        const selected = transparent || cropped;
        resolve({
          // If background removal was requested, the upload reached this point
          // only after a transparent derivative was confirmed. When it is
          // explicitly disabled, use a crop derivative or the original source.
          url: selected?.secure_url || result.secure_url,
          originalUrl: result.secure_url,
          cropApplied: Boolean(cropped?.secure_url || (cropTransform && transparent?.secure_url)),
          cropError,
          backgroundRemoved: Boolean(transparent?.secure_url),
          backgroundRemovalError,
          key: result.public_id,
          filename,
          storage: 'cloudinary',
          size: Number(result.bytes || bytes.length),
          providerId: result.public_id,
          width: result.width,
          height: result.height,
          format: selected?.format || result.format
        });
      };
      complete().catch(reject);
    });
    stream.end(bytes);
  });
}

/** Store a validated/optimized image with the currently selected provider. */
export async function storeImage({ folder, filename, body, contentType = 'image/webp', cacheControl = 'public, max-age=31536000, immutable', cloudinarySource, cloudinaryCrop }) {
  const key = validateObjectName(folder, filename);
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
  if (!bytes.length) throw new Error('Cannot store an empty image.');

  if (storageProvider === 'cloudflare-images') {
    if (folder === 'products' && process.env.CLOUDINARY_BACKGROUND_REMOVAL !== 'false') {
      throw transparentProductStorageError();
    }
    return uploadToCloudflareImages({ bytes, filename, contentType, folder });
  }

  if (storageProvider === 'cloudinary') {
    const sourceBytes = Buffer.isBuffer(cloudinarySource) ? cloudinarySource : bytes;
    return uploadToCloudinary({
      bytes: sourceBytes,
      filename,
      contentType: Buffer.isBuffer(cloudinarySource) ? 'image/webp' : contentType,
      folder,
      crop: cloudinaryCrop
    });
  }

  if (storageProvider === 'r2') {
    if (folder === 'products' && process.env.CLOUDINARY_BACKGROUND_REMOVAL !== 'false') {
      throw transparentProductStorageError();
    }
    await r2Client.send(new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: key,
      Body: bytes,
      ContentType: contentType,
      CacheControl: cacheControl
    }));
    return { url: publicUrlForR2Key(key), key, filename, storage: 'r2', size: bytes.length };
  }

  if (folder === 'products' && process.env.CLOUDINARY_BACKGROUND_REMOVAL !== 'false') {
    throw transparentProductStorageError();
  }
  const directory = path.resolve(uploadRoot, folder);
  await mkdir(directory, { recursive: true });
  const destination = path.resolve(directory, filename);
  if (!destination.startsWith(`${directory}${path.sep}`)) throw new Error('Invalid local upload destination.');
  await writeFile(destination, bytes, { flag: 'wx' });
  return { url: `/uploads/${folder}/${filename}`, key, filename, storage: 'local', size: bytes.length };
}

function parseCloudflareImagesReference(imageUrl) {
  try {
    const candidate = new URL(imageUrl);
    const configuredHost = process.env.CF_IMAGES_DELIVERY_BASE_URL ? new URL(process.env.CF_IMAGES_DELIVERY_BASE_URL).hostname : null;
    const hostAllowed = candidate.hostname === 'imagedelivery.net' || candidate.hostname.endsWith('.imagedelivery.net') || (configuredHost && candidate.hostname === configuredHost);
    if (!hostAllowed) return null;
    const segments = candidate.pathname.split('/').filter(Boolean);
    if (segments.length < 3) return null;
    const id = segments[1];
    if (!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) return null;
    return { storage: 'cloudflare-images', id, url: candidate.toString() };
  } catch { return null; }
}

function parseCloudinaryReference(imageUrl) {
  try {
    const candidate = new URL(imageUrl);
    const configuredHost = process.env.CLOUDINARY_DELIVERY_BASE_URL ? new URL(process.env.CLOUDINARY_DELIVERY_BASE_URL).hostname : null;
    if (candidate.hostname !== 'res.cloudinary.com' && !(configuredHost && candidate.hostname === configuredHost)) return null;
    const marker = '/image/upload/';
    const markerIndex = candidate.pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    let publicIdPath = candidate.pathname.slice(markerIndex + marker.length);
    const parts = publicIdPath.split('/').filter(Boolean);
    // A derived URL can begin with transforms (for example e_background_removal)
    // before its version segment. Use the version as the boundary so deletion
    // still targets the original Cloudinary public ID, not the transformed URL.
    const versionIndex = parts.findIndex((part) => /^v\d+$/.test(part));
    if (versionIndex >= 0) parts.splice(0, versionIndex + 1);
    else {
      while (parts.length && /^(?:e_|c_|g_|w_|h_|q_|f_|r_|b_)/.test(parts[0])) parts.shift();
    }
    publicIdPath = parts.join('/').replace(/\.[a-z0-9]+$/i, '');
    if (!publicIdPath || publicIdPath.includes('..')) return null;
    return { storage: 'cloudinary', publicId: publicIdPath, url: candidate.toString() };
  } catch { return null; }
}

function resolveManagedReference(imageUrl, folders = ['products', 'branding']) {
  if (typeof imageUrl !== 'string' || !imageUrl.trim()) return null;
  const localMatch = imageUrl.match(/^\/uploads\/(products|branding)\/([a-zA-Z0-9][a-zA-Z0-9._-]{0,180})$/);
  if (localMatch && folders.includes(localMatch[1])) {
    return { storage: 'local', folder: localMatch[1], filename: localMatch[2], key: `${localMatch[1]}/${localMatch[2]}` };
  }

  const cloudflareReference = parseCloudflareImagesReference(imageUrl);
  if (cloudflareReference) return cloudflareReference;
  const cloudinaryReference = parseCloudinaryReference(imageUrl);
  if (cloudinaryReference) return cloudinaryReference;

  // Retain support for images uploaded to R2 by earlier application releases.
  if (r2PublicUrl) {
    try {
      const candidate = new URL(imageUrl);
      if (candidate.origin !== r2PublicUrl.origin) return null;
      const basePath = r2PublicUrl.pathname.replace(/\/+$/, '');
      if (!candidate.pathname.startsWith(`${basePath}/`)) return null;
      const key = decodeURIComponent(candidate.pathname.slice(basePath.length + 1));
      const slash = key.indexOf('/');
      if (slash < 1) return null;
      const folder = key.slice(0, slash);
      const filename = key.slice(slash + 1);
      if (!folders.includes(folder) || !allowedFolders.has(folder) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/.test(filename)) return null;
      return { storage: 'r2', folder, filename, key };
    } catch { return null; }
  }
  return null;
}

async function responseToImageBuffer(response, providerLabel) {
  if (!response.ok) throw new Error(`${providerLabel} image download failed (${response.status}).`);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('image/')) throw new Error(`${providerLabel} returned a non-image response.`);
  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > 20 * 1024 * 1024) throw new Error('Stored image exceeds the 20 MB processing limit.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error('Stored image is empty or exceeds the 20 MB processing limit.');
  return bytes;
}

async function bodyToBuffer(body) {
  if (!body) return null;
  if (typeof body.transformToByteArray === 'function') return Buffer.from(await body.transformToByteArray());
  const chunks = [];
  for await (const chunk of body) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** Reads an application-managed image, including assets from previously active providers. */
export async function getManagedImageBuffer(imageUrl, folders = ['products', 'branding']) {
  const reference = resolveManagedReference(imageUrl, folders);
  if (!reference) return null;

  if (reference.storage === 'cloudflare-images') {
    const response = await fetch(reference.url, { signal: AbortSignal.timeout(20_000) });
    return responseToImageBuffer(response, 'Cloudflare Images');
  }

  if (reference.storage === 'cloudinary') {
    const response = await fetch(reference.url, { signal: AbortSignal.timeout(20_000) });
    return responseToImageBuffer(response, 'Cloudinary');
  }

  if (reference.storage === 'r2') {
    if (r2Client) {
      const result = await r2Client.send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: reference.key }));
      return bodyToBuffer(result.Body);
    }
    // A public R2 domain can still serve legacy images after the active provider
    // has switched, even when the old S3 credentials have been removed.
    const response = await fetch(imageUrl, { signal: AbortSignal.timeout(20_000) });
    return responseToImageBuffer(response, 'Cloudflare R2 public image');
  }

  const absolute = path.resolve(uploadRoot, reference.folder, reference.filename);
  const directory = path.resolve(uploadRoot, reference.folder);
  if (!absolute.startsWith(`${directory}${path.sep}`)) return null;
  try { return await readFile(absolute); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

/** Delete a managed image. Caller must first ensure it is no longer referenced. */
export async function deleteManagedImage(imageUrl, folders = ['products', 'branding']) {
  const reference = resolveManagedReference(imageUrl, folders);
  if (!reference) return false;

  if (reference.storage === 'cloudflare-images') {
    if (!has(process.env.CF_IMAGES_ACCOUNT_ID, process.env.CF_IMAGES_API_TOKEN)) {
      throw new Error('Cannot delete this Cloudflare Image because CF_IMAGES_ACCOUNT_ID and CF_IMAGES_API_TOKEN are not configured.');
    }
    await cloudflareRequest(`/accounts/${encodeURIComponent(process.env.CF_IMAGES_ACCOUNT_ID)}/images/v1/${encodeURIComponent(reference.id)}`, { method: 'DELETE' });
    return true;
  }

  if (reference.storage === 'cloudinary') {
    if (!cloudinaryClient) throw new Error('Cannot delete this Cloudinary image because Cloudinary credentials are not configured.');
    const result = await cloudinaryClient.uploader.destroy(reference.publicId, { resource_type: 'image', invalidate: true });
    return result.result === 'ok' || result.result === 'not found';
  }

  if (reference.storage === 'r2') {
    if (!r2Client) throw new Error('Cannot delete this R2 image because the original R2 credentials are not configured. Existing public images can still be displayed, but deletion requires the original R2 credentials.');
    await r2Client.send(new DeleteObjectCommand({ Bucket: process.env.R2_BUCKET_NAME, Key: reference.key }));
    return true;
  }

  try { await unlink(path.resolve(uploadRoot, reference.folder, reference.filename)); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}


/** Verifies credentials and reachability without uploading or changing an asset. */
export async function verifyStorageProvider() {
  if (storageProvider === 'cloudflare-images') {
    const token = await cloudflareRequest('/user/tokens/verify');
    if (token?.status !== 'active') throw new Error(`Cloudflare API token status is ${token?.status || 'unknown'}. Create or activate a valid token.`);
    return { provider: storageProvider, ok: true, message: 'Cloudflare API token is active. The account ID and Images Write permission are confirmed by the first successful test upload.' };
  }
  if (storageProvider === 'cloudinary') {
    if (!cloudinaryClient) throw new Error('Cloudinary credentials are incomplete.');
    const result = await cloudinaryClient.api.ping();
    if (result?.status !== 'ok') throw new Error('Cloudinary responded, but its ping status was not OK.');
    return { provider: storageProvider, ok: true, message: 'Cloudinary credentials and API access are valid.' };
  }
  if (storageProvider === 'r2') {
    await r2Client.send(new HeadBucketCommand({ Bucket: process.env.R2_BUCKET_NAME }));
    return { provider: storageProvider, ok: true, message: 'Cloudflare R2 bucket access is valid.' };
  }
  await mkdir(uploadRoot, { recursive: true });
  return { provider: storageProvider, ok: true, message: `Local image directory is ready: ${uploadRoot}` };
}

export function getStorageInfo() {
  return {
    provider: storageProvider,
    localFallback: storageProvider === 'local',
    configuredProviders: {
      cloudflareImages: cloudflareImagesConfigured,
      cloudinary: cloudinaryConfigured,
      r2: r2Configured,
      local: true
    },
    selection: requestedProvider
  };
}
