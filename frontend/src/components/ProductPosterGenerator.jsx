import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  LoaderCircle,
  Share2,
  X
} from 'lucide-react';
import { BrandIcon } from './BrandIcons.jsx';
import './ProductPosterGenerator.css';

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

const POSTER_FORMATS = [
  {
    id: 'story',
    label: 'Status & Stories',
    platform: 'whatsapp',
    platformName: 'WhatsApp Status',
    compatibility: 'Also works for Instagram Stories, Facebook Stories and TikTok',
    dimensions: '1080 × 1920',
    ratio: '9:16'
  },
  {
    id: 'feed',
    label: 'Portrait feed',
    platform: 'instagram',
    platformName: 'Instagram',
    compatibility: 'Suitable for Instagram and Facebook feeds',
    dimensions: '1080 × 1350',
    ratio: '4:5'
  },
  {
    id: 'square',
    label: 'Square post',
    platform: 'facebook',
    platformName: 'Facebook',
    compatibility: 'Suitable for Facebook and Instagram posts',
    dimensions: '1080 × 1080',
    ratio: '1:1'
  }
];

function PlatformMark({ platform, name }) {
  const colors = {
    whatsapp: '#25D366',
    instagram: '#C13584',
    facebook: '#1877F2',
    tiktok: '#111111'
  };

  return (
    <span className="ppm-poster-platform-mark" aria-label={name} title={name}>
      <BrandIcon
        brand={platform}
        size={25}
        title={name}
        color={colors[platform] || '#20262B'}
        className={`ppm-platform-${platform}`}
      />
    </span>
  );
}

function getFilename(product, format) {
  const slug = String(product?.name || 'product')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70) || 'product';
  return `pastel-pro-${slug}-${format}.png`;
}

async function readError(response) {
  try {
    const body = await response.json();
    return body.error || body.message || `Request failed (${response.status}).`;
  } catch {
    return `The poster could not be generated (${response.status}).`;
  }
}

export default function ProductPosterGenerator({ product, className = '' }) {
  const [isOpen, setIsOpen] = useState(false);
  const [format, setFormat] = useState('story');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewBlob, setPreviewBlob] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sharing, setSharing] = useState(false);

  const productId = product?.id;
  const productName = product?.name || 'Selected product';
  const filename = useMemo(() => getFilename(product, format), [product, format]);

  useEffect(() => {
    if (!isOpen || !productId) return undefined;

    const controller = new AbortController();
    let objectUrl = '';

    async function loadPoster() {
      setLoading(true);
      setError('');
      setPreviewUrl('');
      setPreviewBlob(null);

      try {
        const token = localStorage.getItem('ppm_admin_token');
        const response = await fetch(
          `${API_BASE}/api/admin/products/${encodeURIComponent(productId)}/social-poster?format=${encodeURIComponent(format)}`,
          {
            method: 'GET',
            credentials: 'include',
            headers: {
              Accept: 'image/png',
              ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            signal: controller.signal
          }
        );

        if (!response.ok) throw new Error(await readError(response));

        const blob = await response.blob();
        if (!blob.size || !blob.type.includes('image/png')) {
          throw new Error('The server did not return a valid PNG image.');
        }

        objectUrl = URL.createObjectURL(blob);
        setPreviewBlob(blob);
        setPreviewUrl(objectUrl);
      } catch (requestError) {
        if (requestError.name !== 'AbortError') {
          setError(requestError.message || 'Unable to generate this poster.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadPoster();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, productId, format]);

  function downloadPoster() {
    if (!previewUrl) return;
    const link = document.createElement('a');
    link.href = previewUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function sharePoster() {
    if (!previewBlob) return;

    if (typeof File === 'undefined') {
      downloadPoster();
      setError('This browser cannot share image files directly. The PNG has been downloaded instead.');
      return;
    }

    const file = new File([previewBlob], filename, { type: 'image/png' });
    let canShareFiles = false;
    try {
      canShareFiles = typeof navigator !== 'undefined'
        && typeof navigator.share === 'function'
        && typeof navigator.canShare === 'function'
        && navigator.canShare({ files: [file] });
    } catch {
      canShareFiles = false;
    }

    if (!canShareFiles) {
      downloadPoster();
      setError('Direct image sharing is not available in this browser. The PNG has been downloaded instead.');
      return;
    }

    setSharing(true);
    setError('');
    try {
      await navigator.share({
        files: [file],
        title: productName,
        text: `${productName} — Pastel Pro Merchants`
      });
    } catch (shareError) {
      if (shareError.name !== 'AbortError') {
        setError('Sharing was not completed. You can still download the PNG.');
      }
    } finally {
      setSharing(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={`ppm-poster-trigger ${className}`.trim()}
        onClick={() => setIsOpen(true)}
        disabled={!productId}
        title={`Create social media poster for ${productName}`}
        aria-label={`Create social media poster for ${productName}`}
      >
        <ImageIcon size={17} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          className="ppm-poster-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsOpen(false);
          }}
        >
          <section
            className="ppm-poster-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ppm-poster-title"
          >
            <header className="ppm-poster-header">
              <div>
                <p className="ppm-poster-eyebrow">PASTEL PRO MERCHANTS</p>
                <h2 id="ppm-poster-title">Create product campaign</h2>
                <p className="ppm-poster-product-name">{productName}</p>
              </div>
              <button
                type="button"
                className="ppm-poster-icon-button"
                onClick={() => setIsOpen(false)}
                title="Close poster generator"
                aria-label="Close poster generator"
              >
                <X size={21} />
              </button>
            </header>

            <div className="ppm-poster-art-direction" aria-label="Poster design approach">
              <div className="ppm-poster-art-direction-mark" aria-hidden="true">01</div>
              <div className="ppm-poster-art-direction-copy">
                <span>PASTEL PRO PRODUCT POSTER</span>
                <small>Original cream layout, framed product cut-out, Georgia product title and charcoal enquiry panel.</small>
              </div>
            </div>

            <div className="ppm-poster-format-row" aria-label="Choose poster format">
              {POSTER_FORMATS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ppm-poster-format ${format === item.id ? 'is-active' : ''}`}
                  onClick={() => setFormat(item.id)}
                  aria-pressed={format === item.id}
                  title={`${item.platformName}. ${item.compatibility}. ${item.dimensions}`}
                >
                  <PlatformMark platform={item.platform} name={item.platformName} />
                  <span className="ppm-poster-format-label">{item.label}</span>
                  <small>{item.compatibility} · {item.dimensions} · {item.ratio}</small>
                </button>
              ))}
            </div>

            <div className="ppm-poster-preview-wrap">
              {loading && (
                <div className="ppm-poster-state">
                  <LoaderCircle className="ppm-poster-spinner" size={30} />
                  <span>Preparing your product poster…</span>
                </div>
              )}
              {!loading && error && !previewUrl && (
                <div className="ppm-poster-state ppm-poster-error" role="alert">{error}</div>
              )}
              {!loading && previewUrl && (
                <img
                  className={`ppm-poster-preview ppm-poster-preview-${format}`}
                  src={previewUrl}
                  alt={`Social media promotional poster for ${productName}`}
                />
              )}
            </div>

            {error && previewUrl && <p className="ppm-poster-notice" role="status">{error}</p>}

            <footer className="ppm-poster-actions">
              <button
                type="button"
                className="ppm-poster-secondary"
                onClick={() => setIsOpen(false)}
              >
                Close
              </button>
              <button
                type="button"
                className="ppm-poster-secondary ppm-poster-share"
                onClick={sharePoster}
                disabled={!previewBlob || loading || sharing}
                title="Share this poster"
              >
                {sharing ? <LoaderCircle size={17} className="ppm-poster-spinner" /> : <Share2 size={17} />}
                Share
              </button>
              <button
                type="button"
                className="ppm-poster-primary"
                onClick={downloadPoster}
                disabled={!previewUrl || loading}
                title="Download this poster as a PNG"
              >
                <Download size={17} />
                Download PNG
              </button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
