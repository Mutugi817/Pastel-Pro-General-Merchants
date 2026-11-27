import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, ArrowUpRight, PackageOpen } from 'lucide-react';
import { api, track } from '../lib/api.js';
import ProductCard from '../components/ProductCard.jsx';
import { ErrorPage } from './ErrorPages.jsx';

/** Dedicated all-products route with shareable category and search query state. */
export default function ProductsPage() {
  const [params, setParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [settings, setSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const query = params.get('q') || '';
  const category = params.get('category') || '';
  const [sort, setSort] = useState('featured');

  useEffect(() => {
    Promise.all([api('/api/products?limit=200'), api('/api/categories'), api('/api/settings')])
      .then(([p, c, s]) => { setProducts(p.products || []); setCategories(c.categories || []); setSettings(s.settings || {}); })
      .catch((error) => setLoadError(error.message || 'The product collection could not be loaded.'))
      .finally(() => setLoading(false));
    track('page_view', { metadata: { page: 'all_products' } });
  }, []);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    const rows = products.filter((product) => (!category || product.category_slug === category)
      && (!term || `${product.name} ${product.sku || ''} ${product.description || ''} ${product.tags || ''}`.toLowerCase().includes(term)));
    if (sort === 'name') rows.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'newest') rows.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    return rows;
  }, [products, query, category, sort]);

  if (loadError) return <ErrorPage status={500} title="The collection could not be loaded." message={loadError} showRetry/>;

  const update = (key, value) => setParams((current) => { const next = new URLSearchParams(current); value ? next.set(key, value) : next.delete(key); return next; });
  useEffect(() => { if (!query.trim()) return undefined; const timer = window.setTimeout(() => track('search', { metadata: { query: query.slice(0,100), page: 'all_products' } }), 550); return () => window.clearTimeout(timer); }, [query]);
  useEffect(() => { if (!query.trim() || loading || visible.length) return undefined; const timer = window.setTimeout(() => track('empty_search', { metadata: { query: query.slice(0,100), page: 'all_products' } }), 650); return () => window.clearTimeout(timer); }, [query, visible.length, loading]);

  return <main className="products-page"><section className="products-hero"><div className="container-wide"><p className="eyebrow">THE COMPLETE COLLECTION</p><h1>Products made for <span>better spaces.</span></h1><p>Explore the full collection, compare options and ask our team for guidance.</p><div className="breadcrumbs"><Link to="/">Home</Link><span>/</span><span>Products</span></div></div></section>
    <section className="container-wide products-content"><div className="products-controls"><label className="products-search"><Search size={18}/><input value={query} onChange={(event) => update('q', event.target.value)} placeholder="Search products, codes and descriptions"/><button type="button" onClick={() => update('q', '')}>Clear</button></label><label className="sort-control"><SlidersHorizontal size={17}/><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="featured">Featured first</option><option value="newest">Recently added</option><option value="name">Name A–Z</option></select></label></div>
      <div className="category-pills"><button className={!category ? 'active' : ''} onClick={() => update('category', '')}>All products</button>{categories.map((item) => <button key={item.id} className={category === item.slug ? 'active' : ''} onClick={() => update('category', item.slug)}>{item.name}</button>)}</div>
      <div className="results-count">{loading ? 'Loading collection…' : `${visible.length} products in this collection`}</div>
      {loading ? <div className="product-grid">{Array.from({ length: 8 }, (_, index) => <div className="skeleton-card" key={index}/>)}</div> : visible.length ? <div className="product-grid">{visible.map((product) => <ProductCard key={product.id} product={product} settings={settings}/>)}</div> : <div className="empty-state"><PackageOpen size={34}/><h2>No products found</h2><p>Try another search or browse all categories.</p><button className="button button-primary" onClick={() => setParams({})}>Clear filters</button></div>}
    </section></main>;
}
