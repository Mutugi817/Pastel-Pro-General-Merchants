import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Check, ImageOff, Share2 } from 'lucide-react';
import { getProductImages, resolveImageUrl, resolveProductImageUrl } from '../lib/product-images.js';
import { WhatsAppIcon } from '../components/BrandIcons.jsx';
import { api, track } from '../lib/api.js';
import { ErrorPage } from './ErrorPages.jsx';

/** Shareable product detail page with gallery, specifications and enquiry actions. */
export default function ProductDetail() {
  const { slug } = useParams();
  const [product, setProduct] = useState(null);
  const [settings, setSettings] = useState({});
  const [selectedImage, setSelectedImage] = useState('');
  const [imageFailed, setImageFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api(`/api/products/${encodeURIComponent(slug)}`), api('/api/settings')])
      .then(([p, s]) => { setProduct(p.product); setSelectedImage(getProductImages(p.product)[0] || ''); setImageFailed(false); setSettings(s.settings || {}); document.title = `${p.product.name} | ${s.settings?.business_name || 'Pastel Pro Merchants'}`; const description = document.querySelector('meta[name="description"]'); if (description) description.content = p.product.seo_description || p.product.short_description || p.product.name; track('product_view', { productId: p.product.id, metadata: { slug } }); })
      .catch((reason) => setError(reason.message));
  }, [slug]);

  const images = product ? getProductImages(product) : [];
  const share = async () => {
    const url = window.location.href;
    try { if (navigator.share) await navigator.share({ title: product.name, text: product.short_description, url: `${window.location.origin}/api/share/products/${encodeURIComponent(product.slug)}` }); else { await navigator.clipboard.writeText(url); setCopied(true); } track('share', { productId: product.id }); }
    catch (reason) { if (reason.name !== 'AbortError') setError('Unable to share this product right now.'); }
  };
  if (error && !product) return <ErrorPage status={error.toLowerCase().includes('not found') ? 404 : 500} title={error.toLowerCase().includes('not found') ? 'We could not find that product.' : 'Product details are temporarily unavailable.'} message={error} showRetry={error.toLowerCase().includes('not found') ? false : true}/>;
  if (!product) return <main className="container-wide page-state">Loading product details…</main>;

  const whatsapp = (settings.whatsapp || '').replace(/\D/g, '');
  const shareUrl = `${window.location.origin}/api/share/products/${encodeURIComponent(product.slug)}`;
  const enquiry = `https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hello, I would like more information about ${product.name} (${shareUrl}).`)}`;
  return <main className="container-wide product-detail-page"><div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><Link to="/products">Products</Link><span>/</span><span>{product.name}</span></div><Link to="/products" className="back-link"><ArrowLeft size={16}/> Back to products</Link>
    <div className="product-detail-grid"><section className="product-gallery"><div className="product-detail-main-image">{selectedImage && !imageFailed ? <img src={resolveProductImageUrl(selectedImage)} alt={product.alt_text || product.name} onError={() => setImageFailed(true)}/> : <div className="product-detail-image-fallback"><ImageOff size={40}/><span>{imageFailed ? 'This product photograph could not be loaded.' : 'No product photographs have been added.'}</span></div>}</div>{images.length > 1 && <div className="product-thumbnails">{images.map((image,index) => <button key={image} className={selectedImage === image ? 'selected' : ''} onClick={() => {setSelectedImage(image);setImageFailed(false);}}><img src={resolveProductImageUrl(image)} alt={`Product view ${index+1}`}/></button>)}</div>}</section>
      <section className="product-detail-copy"><p className="eyebrow">{product.category_name || 'PRODUCT COLLECTION'}</p><h1>{product.name}</h1>{product.sku && <p className="product-code">Product code: {product.sku}</p>}<p className="product-detail-description">{product.description || product.short_description}</p>{settings.show_prices && product.price != null && <p className="product-detail-price">{product.currency || settings.currency || 'KES'} {Number(product.price).toLocaleString()}</p>}<div className="product-detail-actions"><a href={enquiry} target="_blank" rel="noreferrer" className="button button-primary whatsapp-cta" onClick={() => track('whatsapp_click', { productId: product.id })}><WhatsAppIcon size={18}/> Enquire about this product <ArrowUpRight size={17}/></a><button className="button button-outline" onClick={share}><Share2 size={17}/> Share product</button><a className="button button-whatsapp-share" href={`https://wa.me/?text=${encodeURIComponent(`${product.name} — ${shareUrl}`)}`} target="_blank" rel="noreferrer" onClick={() => track('share', { productId: product.id, metadata: { channel: 'whatsapp' } })}><WhatsAppIcon size={18}/> Share on WhatsApp</a></div>{copied && <p className="inline-success"><Check size={15}/> Link copied to clipboard</p>}
        {product.availability && <p className="availability-note">Availability: <b>{product.availability.replaceAll('_', ' ')}</b> · Confirm with our team</p>}
        {product.specifications && Object.keys(product.specifications).length > 0 && <div className="specification-panel"><h2>Product information</h2>{Object.entries(product.specifications).map(([key, value]) => <div key={key}><span>{key.replaceAll('_', ' ')}</span><b>{String(value)}</b></div>)}</div>}
        <div className="detail-trust"><span><Check size={16}/> Helpful product guidance</span><span><Check size={16}/> Enquire for availability</span></div>
      </section></div></main>;
}
