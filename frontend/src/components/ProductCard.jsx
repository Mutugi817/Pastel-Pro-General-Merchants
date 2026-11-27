import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Heart, ImageOff, Share2 } from 'lucide-react';
import { getProductImages, resolveProductImageUrl } from '../lib/product-images.js';
import { WhatsAppIcon } from './BrandIcons.jsx';
import { track } from '../lib/api.js';

/** Marketing-focused card with product details, save, share and enquiry actions. */
export default function ProductCard({ product, settings }) {
  const [saved, setSaved] = useState(() => JSON.parse(localStorage.getItem('ppm_saved') || '[]').includes(product.id));
  const [copied, setCopied] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const primaryImage = getProductImages(product)[0] || '';
  const primaryImageSrc = resolveProductImageUrl(primaryImage);
  useEffect(() => setImageFailed(false), [primaryImageSrc]);
  const toggleSaved = () => {
    const ids = new Set(JSON.parse(localStorage.getItem('ppm_saved') || '[]'));
    saved ? ids.delete(product.id) : ids.add(product.id);
    localStorage.setItem('ppm_saved', JSON.stringify([...ids])); setSaved(!saved);
    track('product_click', { productId: product.id, metadata: { action: saved ? 'unsave' : 'save' } });
  };
  const whatsapp = (settings?.whatsapp || '').replace(/\D/g, '');
  const message = encodeURIComponent(`Hello, I would like to enquire about ${product.name}${product.sku ? ` (${product.sku})` : ''}.`);
  const productUrl = `${window.location.origin}/api/share/products/${encodeURIComponent(product.slug)}`;
  const shareProduct = async () => {
    try { if (navigator.share) await navigator.share({ title: product.name, text: product.short_description || '', url: productUrl }); else { await navigator.clipboard.writeText(productUrl); setCopied(true); } track('share', { productId: product.id, metadata: { channel: 'product_card' } }); }
    catch (error) { if (error.name !== 'AbortError') setCopied(false); }
  };
  return <article className="product-card group">
    <div className="product-image-wrap"><Link to={`/products/${product.slug}`} onClick={() => track('product_click', { productId: product.id, metadata: { action: 'open_detail' } })}>{primaryImageSrc && !imageFailed ? <img src={primaryImageSrc} alt={product.alt_text || product.name} loading="lazy" onError={() => setImageFailed(true)}/> : <span className="product-image-fallback"><ImageOff size={30}/><small>{imageFailed ? 'Product image unavailable' : 'Product image not added'}</small></span>}</Link><span className="product-category">{product.category_name || 'Collection'}</span><button className={`save-button ${saved ? 'is-saved' : ''}`} onClick={toggleSaved} aria-label={saved ? 'Remove saved product' : 'Save product'}><Heart size={18} fill={saved ? 'currentColor' : 'none'}/></button><button className="product-share-button" onClick={shareProduct} aria-label="Share product"><Share2 size={16}/></button></div>
    <div className="product-card-body"><div className="product-card-meta"><span className="sku-label">{product.sku || 'SELECTED PRODUCT'}</span>{product.is_featured && <span className="featured-label">Featured</span>}</div><h3 className="product-name"><Link to={`/products/${product.slug}`}>{product.name}</Link></h3><p className="product-card-description">{product.short_description}</p><div className="product-card-price-row"><span className="product-price">{settings?.show_prices && product.price != null ? `${product.currency || settings.currency || 'KES'} ${Number(product.price).toLocaleString()}` : 'Enquire for details'}</span>{copied && <small>Link copied</small>}</div><div className="product-card-actions"><Link className="product-details-link" to={`/products/${product.slug}`}>View details <ArrowUpRight size={16}/></Link>{whatsapp ? <a className="product-enquire-link" href={`https://wa.me/${whatsapp}?text=${message}`} target="_blank" rel="noreferrer" onClick={() => track('whatsapp_click', { productId: product.id })}><WhatsAppIcon size={16}/> Enquire</a> : <Link className="product-enquire-link" to="/#contact">Enquire</Link>}</div></div>
  </article>;
}
