import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ChartCanvas from '../components/ChartCanvas.jsx';
import { api } from '../lib/api.js';
import { Icon } from '../components/Icons.jsx';
import { ErrorPage } from './ErrorPages.jsx';
import { getProductImages, resolveImageUrl, resolveProductImageUrl, toEditableProduct } from '../lib/product-images.js';
import ProductPosterGenerator from '../components/ProductPosterGenerator.jsx';

const API = import.meta.env.VITE_API_BASE || '';
const DEFAULT_CATALOG_ARTWORK = {
  cover: '/uploads/branding/pastel-pro-catalog-cover.png',
  category: 'https://cdn.pixabay.com/photo/2023/11/07/13/57/faucet-8372443_1280.jpg',
  closing: 'https://cdn.pixabay.com/photo/2018/04/24/07/15/bathroom-3346387_1280.jpg'
};
const blankProduct = { name:'', slug:'', sku:'', category_id:'', short_description:'', description:'', seo_title:'', seo_description:'', alt_text:'', image_url:'', gallery:[], price:'', currency:'KES', availability:'available', is_featured:false, is_published:true, tags:'' };
const blankSettings = {
  business_name:'', logo_url:'', favicon_url:'', footer_description:'', tagline:'', location:'',
  service_area:'Please share your location when making an enquiry so the team can confirm whether the requested service or delivery arrangement is available in your area.',
  phone:'', whatsapp:'', email:'', website:'', facebook_url:'', instagram_url:'', tiktok_url:'', introduction:'', mission:'',
  cover_title:'Build better. Live smarter.', cover_subtitle:'Explore considered hardware and plumbing solutions for homes, professionals and projects.',
  hero_image:'', catalog_cover_image:'', catalog_intro_image:'', catalog_category_image:'', catalog_closing_image:'', catalog_intro:'', catalog_closing:'',
  delivery_information:'Contact our team to discuss delivery or collection arrangements. Availability, timing and any applicable charges are confirmed for your location and order before you proceed.',
  return_policy:'Please contact the business before returning or exchanging an item. The applicable product-condition, proof-of-purchase and supplier requirements will be confirmed for your order.',
  order_process:'Browse the catalog, note the product names or PPM codes you are interested in, then contact our team. We will help confirm the details and the next steps for your enquiry.',
  payment_information:'Payment methods and payment instructions are confirmed directly by the business when an order is agreed. Please verify payment details with an authorized representative before sending money.',
  warranty_information:'Where a manufacturer or supplier warranty applies, its coverage and conditions should be confirmed for the specific product before purchase. Keep any relevant proof of purchase.',
  installation_information:'Installation requirements vary by product. Confirm dimensions, connections, compatibility and any specialist installation needs with a qualified professional before fitting.',
  bulk_order_information:'Contractors, plumbers, property teams and customers sourcing multiple items are welcome to enquire about quantities, product combinations and current supply arrangements.',
  availability_information:'Product availability may change. Please contact the team to confirm the current status, available variations and quantities before making arrangements.',
  customer_support_information:'For product questions, specifications or assistance with an enquiry, contact the business using the details on the final page. Please include the relevant product name or PPM code.',
  catalog_show_order_process:true, catalog_show_delivery:true, catalog_show_service_area:true, catalog_show_payment:true,
  catalog_show_availability:true, catalog_show_warranty:true, catalog_show_installation:true, catalog_show_returns:true,
  catalog_show_bulk_orders:true, catalog_show_customer_support:true, catalog_show_trust_points:true,
  opening_hours:{}, trust_points:['Clear product information','Convenient product discovery','Direct customer enquiries'],
  currency:'KES', show_prices:false, max_product_images:5, ai_assistance_enabled:true
};

const createClientImageId = () => globalThis.crypto?.randomUUID?.() || `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,11)}`;
const IMAGE_MIME_BY_EXTENSION = { jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp', avif:'image/avif' };
const getImageMimeType = file => file?.type || IMAGE_MIME_BY_EXTENSION[String(file?.name || '').split('.').pop()?.toLowerCase()] || '';
const createLocalPreview = file => new Promise((resolve,reject) => {
  try { if (typeof URL.createObjectURL === 'function') return resolve(URL.createObjectURL(file)); } catch { /* FileReader fallback. */ }
  const reader = new FileReader();
  reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The selected image could not be previewed.'));
  reader.onerror = () => reject(new Error(`Could not read ${file.name || 'the selected image'}. Please try another file.`));
  reader.readAsDataURL(file);
});
const createCropPreview = async (file, box) => {
  if (typeof createImageBitmap !== 'function' || !box) return '';
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const leftN = Math.max(0, Number(box.left) || 0), topN = Math.max(0, Number(box.top) || 0);
    const rightN = Math.min(1000, Number(box.right) || 1000), bottomN = Math.min(1000, Number(box.bottom) || 1000);
    const rawLeft = Math.round(leftN / 1000 * width), rawTop = Math.round(topN / 1000 * height);
    const rawRight = Math.round(rightN / 1000 * width), rawBottom = Math.round(bottomN / 1000 * height);
    const padX = Math.round((rawRight - rawLeft) * .07), padY = Math.round((rawBottom - rawTop) * .07);
    const left = Math.max(0, rawLeft - padX), top = Math.max(0, rawTop - padY);
    const cropWidth = Math.min(width, rawRight + padX) - left, cropHeight = Math.min(height, rawBottom + padY) - top;
    if (cropWidth < 32 || cropHeight < 32) return '';
    const canvas = document.createElement('canvas'); canvas.width = cropWidth; canvas.height = cropHeight;
    const context = canvas.getContext('2d'); if (!context) return '';
    context.drawImage(bitmap, left, top, cropWidth, cropHeight, 0, 0, cropWidth, cropHeight);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', .88));
    return blob ? URL.createObjectURL(blob) : '';
  } catch { return ''; } finally { bitmap?.close?.(); }
};

export default function Admin() {
  const location = useLocation(), navigate = useNavigate();
  const routeTab = location.pathname.split('/')[2] || 'overview';
  const [token,setToken] = useState(localStorage.getItem('ppm_admin_token'));
  const [user,setUser] = useState(null), [tab,setTab] = useState(routeTab);
  const [dark,setDark] = useState(localStorage.getItem('ppm_admin_theme') === 'dark');
  const [mobileNavOpen,setMobileNavOpen] = useState(false);
  const [data,setData] = useState(null), [inquiries,setInquiries] = useState([]), [products,setProducts] = useState([]), [categories,setCategories] = useState([]);
  const [settings,setSettings] = useState(blankSettings), [openingHoursText,setOpeningHoursText] = useState('{}'), [specificationsText,setSpecificationsText] = useState('{}');
  const [busy,setBusy] = useState(false), [error,setError] = useState(''), [notice,setNotice] = useState(''), [search,setSearch] = useState('');
  const [inquirySearch,setInquirySearch] = useState(''), [inquiryFilter,setInquiryFilter] = useState('all');
  const [editing,setEditing] = useState(null), [importPreview,setImportPreview] = useState(null), [variants,setVariants] = useState([]), [aiBusy,setAiBusy] = useState(false), [brandUploading,setBrandUploading] = useState(''), [aiDraft,setAiDraft] = useState(null);
  const [growthTask,setGrowthTask] = useState('growth_plan'), [growthPrompt,setGrowthPrompt] = useState(''), [growthResult,setGrowthResult] = useState('');
  const [variantForm,setVariantForm] = useState({name:'',sku:'',price:'',stock_label:'Enquire for availability',attributesText:'{}'});
  const [productMedia,setProductMedia] = useState([]), [selectedPosterIds,setSelectedPosterIds] = useState([]), [bulkPosterFormat,setBulkPosterFormat] = useState('story'), [bulkPosterBusy,setBulkPosterBusy] = useState(false);
  const previewUrls = useRef(new Set()), fileRef = useRef(null), importRef = useRef(null);
  const mobileMenuButtonRef = useRef(null), mobileCloseButtonRef = useRef(null), productModalCloseRef = useRef(null);

  const loadAll = async () => {
    setBusy(true); setError('');
    try {
      const [analytics,leads,me,prods,cats,profile] = await Promise.all([
        api('/api/admin/analytics'),api('/api/admin/inquiries'),api('/api/auth/me'),api('/api/admin/products'),api('/api/categories'),api('/api/settings')
      ]);
      setData(analytics); setInquiries(leads.inquiries || []); setUser(me.user); setProducts(prods.products || []); setCategories(cats.categories || []);
      setSettings({...blankSettings,...profile.settings}); setOpeningHoursText(JSON.stringify(profile.settings.opening_hours || {},null,2));
    } catch(e) {
      setError(e.message);
      if (/auth/i.test(e.message)) { localStorage.removeItem('ppm_admin_token'); setToken(null); }
    } finally { setBusy(false); }
  };

  useEffect(() => {
    const valid = ['products','inquiries','settings','ai','marketing','categories'];
    setTab(valid.includes(routeTab) ? routeTab : 'overview');
    setMobileNavOpen(false);
  }, [routeTab]);
  useEffect(() => {
    if (token) loadAll();
    else api('/api/settings').then(profile => setSettings({...blankSettings,...profile.settings})).catch(() => {});
  }, [token]);
  useEffect(() => {
    document.documentElement.classList.toggle('admin-theme-dark',dark);
    localStorage.setItem('ppm_admin_theme',dark ? 'dark' : 'light');
  }, [dark]);
  useEffect(() => {
    if (!mobileNavOpen) { mobileMenuButtonRef.current?.focus?.({preventScroll:true}); return undefined; }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => mobileCloseButtonRef.current?.focus?.({preventScroll:true}));
    const onKeyDown = event => { if (event.key === 'Escape') setMobileNavOpen(false); };
    const onResize = () => { if (window.innerWidth > 760) setMobileNavOpen(false); };
    document.addEventListener('keydown',onKeyDown); window.addEventListener('resize',onResize);
    return () => {
      window.cancelAnimationFrame(focusFrame); document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown',onKeyDown); window.removeEventListener('resize',onResize);
    };
  }, [mobileNavOpen]);

  const closeMobileNavigation = () => setMobileNavOpen(false);

  const productEditorOpen = Boolean(editing && tab === 'products');
  useEffect(() => {
    if (!productEditorOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusFrame = window.requestAnimationFrame(() => productModalCloseRef.current?.focus?.({preventScroll:true}));
    const onKeyDown = event => {
      if (event.key === 'Escape' && !busy && !aiBusy) { event.preventDefault(); closeProductEditor(); }
      if (event.key !== 'Tab') return;
      const dialog = document.querySelector('.product-modal');
      if (!dialog) return;
      const focusable = [...dialog.querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]:not([tabindex="-1"])')].filter(node => node.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown',onKeyDown);
    return () => { window.cancelAnimationFrame(focusFrame); document.body.style.overflow = previousOverflow; document.removeEventListener('keydown',onKeyDown); };
  },[productEditorOpen,busy,aiBusy]);
  const logout = () => { localStorage.removeItem('ppm_admin_token'); setToken(null); setUser(null); setMobileNavOpen(false); };
  const releasePreviewUrl = item => {
    for (const value of [item?.previewUrl,item?.cropPreviewUrl]) {
      if (value?.startsWith('blob:')) { try { URL.revokeObjectURL(value); } catch {} previewUrls.current.delete(value); }
    }
  };
  const clearProductMedia = () => { productMedia.forEach(releasePreviewUrl); setProductMedia([]); };

  const createProduct = () => {
    if (tab !== 'products') { setTab('products'); navigate('/admin/products'); }
    clearProductMedia();
    setAiDraft(null);
    setSpecificationsText('{}');
    setError('');
    setEditing({...blankProduct});
  };

  const editProduct = product => {
    clearProductMedia();
    setProductMedia(getProductImages(product).map(url => ({id:`remote:${url}`,kind:'remote',url})));
    setSpecificationsText(JSON.stringify(product.specifications || {},null,2));
    setAiDraft(null);
    setError('');
    setEditing({...toEditableProduct(product),tags:Array.isArray(product.tags) ? product.tags.join(', ') : ''});
  };

  const closeProductEditor = () => {
    if (busy || aiBusy) return;
    clearProductMedia();
    setAiDraft(null);
    setEditing(null);
    setError('');
  };

  const selectProductFiles = async files => {
    const selected = Array.from(files || []); if (!selected.length) return;
    const maximum = Number(settings.max_product_images || 5);
    if (productMedia.length + selected.length > maximum) throw new Error(`This business allows at most ${maximum} images per product.`);
    const allowed = new Set(['image/jpeg','image/png','image/webp','image/avif']);
    for (const file of selected) {
      if (!allowed.has(getImageMimeType(file))) throw new Error('Use JPG, PNG, WEBP or AVIF product photographs.');
      if (file.size > 8 * 1024 * 1024) throw new Error('Each image must be 8 MB or smaller.');
    }
    const staged = await Promise.all(selected.map(async file => {
      const previewUrl = await createLocalPreview(file); if (previewUrl.startsWith('blob:')) previewUrls.current.add(previewUrl);
      return {id:`local:${createClientImageId()}`,kind:'local',file,previewUrl,name:file.name};
    }));
    setProductMedia(items => [...items,...staged]);
    setNotice(`${staged.length} image(s) selected. Their previews are local and appear before any upload. They upload only when the product is saved.`);
  };

  const uploadPendingProductImages = async (items = productMedia) => {
    const pending = items.filter(item => item.kind === 'local'); if (!pending.length) return items;
    const body = new FormData();
    body.append('cropBoxes',JSON.stringify(pending.map(item => item.cropBox || null)));
    pending.forEach(item => {
      const mime = getImageMimeType(item.file), uploadFile = item.file.type ? item.file : new File([item.file],item.name,{type:mime});
      body.append('file',uploadFile,item.name);
    });
    const response = await fetch(`${API}/api/admin/uploads/images`,{method:'POST',headers:{Authorization:`Bearer ${token}`},body});
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Image upload failed.');
    const uploaded = result.images || [];
    if (uploaded.length !== pending.length) throw new Error('The image service returned an incomplete upload. Please retry.');
    let cursor = 0;
    const resolved = items.map(item => {
      if (item.kind !== 'local') return item;
      const image = uploaded[cursor++]; releasePreviewUrl(item);
      return {id:`remote:${image.url}`,kind:'remote',url:image.url,originalUrl:image.originalUrl || '',backgroundRemoved:Boolean(image.backgroundRemoved),cropApplied:Boolean(image.cropApplied)};
    });
    const gallery = resolved.map(item => item.url); setProductMedia(resolved);
    setEditing(current => current ? {...current,gallery,image_url:gallery[0] || ''} : current);
    const removed = uploaded.filter(image => image.backgroundRemoved).length;
    const cropped = uploaded.filter(image => image.cropApplied).length;
    const cloudinaryCount = uploaded.filter(image => image.storage === 'cloudinary').length;
    const removalFallbacks = uploaded.filter(image => image.storage === 'cloudinary' && !image.backgroundRemoved).length;
    const provider = cloudinaryCount ? 'Cloudinary' : uploaded.some(image => image.storage === 'cloudflare-images') ? 'Cloudflare Images' : uploaded.some(image => image.storage === 'r2') ? 'Cloudflare R2' : 'local storage';
    const sourceNote = cloudinaryCount ? 'Cloudinary keeps the original source assets separately.' : '';
    const fallbackNote = removalFallbacks ? ` Background removal was unavailable for ${removalFallbacks} image(s), so their original uploads were kept.` : '';
    setNotice(`${uploaded.length} image(s) uploaded to ${provider}. ${cropped} AI crop(s) applied; ${removed} transparent background(s) created.${sourceNote ? ` ${sourceNote}` : ''}${fallbackNote}`);
    return resolved;
  };

  const saveProduct = async event => {
    event.preventDefault();
    if (!editing.category_id) { setError('Choose a product category. Every product receives a category-linked PPM code.'); return; }
    let specifications;
    try {
      specifications = JSON.parse(specificationsText || '{}');
      if (!specifications || Array.isArray(specifications) || typeof specifications !== 'object') throw new Error();
    } catch {
      setError('Product specifications must be a valid JSON object, for example {"finish":"Chrome","material":"To be confirmed"}.'); return;
    }
    setBusy(true); setError('');
    try {
      const resolved = await uploadPendingProductImages(productMedia), gallery = resolved.map(item => item.url);
      const payload = {...editing,gallery,image_url:gallery[0] || null,category_id:editing.category_id,sku:editing.sku || null,specifications,price:editing.price === '' ? null : Number(editing.price),tags:Array.isArray(editing.tags) ? editing.tags : String(editing.tags || '').split(',').map(x => x.trim()).filter(Boolean)};
      if (editing.id) await api(`/api/admin/products/${editing.id}`,{method:'PATCH',body:JSON.stringify(payload)});
      else await api('/api/admin/products',{method:'POST',body:JSON.stringify(payload)});
      clearProductMedia(); setEditing(null); setAiDraft(null);
      setNotice('Product saved successfully. Its category-linked PPM product code has been assigned.'); await loadAll();
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  };

  const removeProductImage = index => { releasePreviewUrl(productMedia[index]); setProductMedia(items => items.filter((_,i) => i !== index)); };
  const promoteProductImage = index => setProductMedia(items => {
    if (index <= 0 || index >= items.length) return items;
    const next = [...items], [chosen] = next.splice(index,1); next.unshift(chosen); return next;
  });

  const enrichProduct = async () => {
    if (!productMedia.length) { setError('Select at least one product photograph first. You can still complete the form manually without AI.'); return; }
    setAiBusy(true); setError('');
    try {
      const form = new FormData();
      form.append('context',JSON.stringify({name:editing.name || '',existing_description:editing.description || '',valid_categories:categories.map(({id,name,slug,description}) => ({id,name,slug,description}))}));
      const remoteUrls = productMedia.filter(item => item.kind !== 'local').map(item => item.url);
      form.append('imageUrls',JSON.stringify(remoteUrls));
      for (const item of productMedia.filter(media => media.kind === 'local')) {
        const mime = getImageMimeType(item.file), uploadFile = item.file.type ? item.file : new File([item.file],item.name,{type:mime});
        form.append('file',uploadFile,item.name);
      }
      const response = await fetch(`${API}/api/admin/ai/product-enrichment`,{method:'POST',headers:{Authorization:`Bearer ${token}`},body:form});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'AI metadata generation failed.');
      const draft = result.draft || {}; setAiDraft(draft);
      if (draft.specifications && typeof draft.specifications === 'object') setSpecificationsText(JSON.stringify(draft.specifications,null,2));
      const cropMap = new Map((result.crop_suggestions || []).filter(item => item.source_kind === 'local').map(item => [Number(item.source_index),item]));
      let localIndex = 0;
      const nextMedia = await Promise.all(productMedia.map(async item => {
        if (item.kind !== 'local') return item;
        const suggestion = cropMap.get(localIndex++);
        if (!suggestion) {
          if (item.cropPreviewUrl?.startsWith('blob:')) { try { URL.revokeObjectURL(item.cropPreviewUrl); } catch {} previewUrls.current.delete(item.cropPreviewUrl); }
          return {...item,cropBox:null,cropConfidence:null,cropReason:'',cropPreviewUrl:''};
        }
        const cropPreviewUrl = await createCropPreview(item.file,suggestion.crop_box);
        if (cropPreviewUrl?.startsWith('blob:')) previewUrls.current.add(cropPreviewUrl);
        if (item.cropPreviewUrl?.startsWith('blob:')) { try { URL.revokeObjectURL(item.cropPreviewUrl); } catch {} previewUrls.current.delete(item.cropPreviewUrl); }
        return {...item,cropBox:suggestion.crop_box,cropConfidence:suggestion.confidence,cropReason:suggestion.reason,cropPreviewUrl};
      }));
      setProductMedia(nextMedia);
      setEditing(v => ({...v,name:draft.name || v.name || '',slug:v.slug || (draft.name || '').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),category_id:draft.category_id ? String(draft.category_id) : v.category_id,short_description:draft.short_description ?? v.short_description,description:draft.description ?? v.description,seo_title:draft.seo_title ?? v.seo_title,seo_description:draft.seo_description ?? v.seo_description,alt_text:draft.alt_text ?? v.alt_text,tags:Array.isArray(draft.tags) ? draft.tags.join(', ') : v.tags,specifications:draft.specifications || v.specifications || {}}));
      setNotice(`AI analyzed ${result.images_analyzed} photograph(s). ${cropMap.size} confident product crop(s) are ready and will be applied when you save. Review the metadata and crop badges before saving.`);
    } catch(e) { setError(e.message); } finally { setAiBusy(false); }
  };

  useEffect(() => () => {
    for (const url of previewUrls.current) URL.revokeObjectURL(url);
    previewUrls.current.clear();
  },[]);

  const uploadBrandAsset = async (asset,file) => {
    if (!file) return;
    setBrandUploading(asset); setError('');
    try {
      const body = new FormData(); body.append('asset',asset); body.append('file',file);
      const response = await fetch(`${API}/api/admin/uploads/branding`,{method:'POST',headers:{Authorization:`Bearer ${token}`},body});
      const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Brand asset upload failed.');
      const fields = {logo:'logo_url',hero:'hero_image',favicon:'favicon_url','catalog-cover':'catalog_cover_image','catalog-intro':'catalog_intro_image','catalog-category':'catalog_category_image','catalog-closing':'catalog_closing_image'};
      const labels = {logo:'Logo',hero:'Homepage hero image',favicon:'Favicon','catalog-cover':'Catalog cover background','catalog-intro':'Catalog introduction image','catalog-category':'Catalog category banner','catalog-closing':'Catalog closing background'};
      const field = fields[asset]; if (!field) throw new Error('Unknown business image type.');
      setSettings(v => ({...v,[field]:result.url})); setNotice(`${labels[asset]} uploaded. Save the business profile to publish it.`);
    } catch(e) { setError(e.message); } finally { setBrandUploading(''); }
  };

  const runGrowthAssist = async event => {
    event.preventDefault(); setAiBusy(true); setGrowthResult('');
    try {
      const result = await api('/api/admin/ai/assist',{method:'POST',body:JSON.stringify({task:growthTask,instruction:growthPrompt,context:{business:settings,products:products.slice(0,30).map(p => ({name:p.name,category:p.category_name,views:p.view_count})),inquiries:inquiries.slice(0,20).map(i => ({status:i.status,message:i.message}))}})});
      setGrowthResult(result.content);
    } catch(e) { setError(e.message); } finally { setAiBusy(false); }
  };

  const saveSettings = async event => {
    event.preventDefault(); setBusy(true);
    try {
      const payload = {...settings,opening_hours:JSON.parse(openingHoursText || '{}'),trust_points:Array.isArray(settings.trust_points) ? settings.trust_points : String(settings.trust_points || '').split('\n').map(x => x.trim()).filter(Boolean)};
      await api('/api/admin/settings',{method:'PUT',body:JSON.stringify(payload)});
      setNotice('Business profile updated.');
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  };

  const openVariants = async product => {
    setEditing({...toEditableProduct(product),tags:Array.isArray(product.tags) ? product.tags.join(', ') : ''});
    try { const d = await api(`/api/admin/products/${product.id}/variants`); setVariants(d.variants || []); }
    catch(e) { setError(e.message); }
    setTab('variants');
  };
  const addVariant = async event => {
    event.preventDefault();
    try {
      await api(`/api/admin/products/${editing.id}/variants`,{method:'POST',body:JSON.stringify({name:variantForm.name,sku:variantForm.sku || null,price:variantForm.price ? Number(variantForm.price) : null,stock_label:variantForm.stock_label,attributes:JSON.parse(variantForm.attributesText || '{}')})});
      setVariantForm({name:'',sku:'',price:'',stock_label:'Enquire for availability',attributesText:'{}'});
      const d = await api(`/api/admin/products/${editing.id}/variants`); setVariants(d.variants || []); setNotice('Variant added.');
    } catch(e) { setError(e.message.includes('JSON') ? 'Variant attributes must be valid JSON.' : e.message); }
  };

  const importCsv = async file => {
    if (!file) return;
    try {
      const rows = parseCsv(await file.text()), headers = rows.shift().map(h => h.trim().toLowerCase());
      const imported = rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(headers.map((h,i) => [h,r[i] ?? ''])));
      if (!imported.length) throw new Error('The CSV file does not contain any product rows.');
      setImportPreview({products:imported,headers,filename:file.name});
    } catch(e) { setError(e.message); } finally { if (importRef.current) importRef.current.value = ''; }
  };
  const confirmImport = async () => {
    if (!importPreview) return; setBusy(true);
    try {
      const result = await api('/api/admin/products/import',{method:'POST',body:JSON.stringify({products:importPreview.products})});
      setNotice(`${result.imported} product records imported or updated.`); setImportPreview(null); await loadAll();
    } catch(e) { setError(e.message); } finally { setBusy(false); }
  };

  const filteredProducts = useMemo(() => products.filter(p => `${p.name} ${p.sku || ''} ${p.category_name || ''}`.toLowerCase().includes(search.toLowerCase())),[products,search]);
  const visiblePosterIds = useMemo(() => filteredProducts.map(p => String(p.id)),[filteredProducts]);
  const allVisiblePostersSelected = visiblePosterIds.length > 0 && visiblePosterIds.every(id => selectedPosterIds.includes(id));
  const toggleVisiblePosterSelection = checked => setSelectedPosterIds(current => {
    if (!checked) return current.filter(id => !visiblePosterIds.includes(id));
    const next = [...new Set([...current,...visiblePosterIds])];
    if (next.length > 250) { setError('Bulk poster downloads support up to 250 products at a time. Clear some selections or use the current search to export in batches.'); return current; }
    setError(''); return next;
  });
  const togglePosterSelection = (productId,checked) => setSelectedPosterIds(current => {
    if (!checked) return current.filter(id => id !== String(productId));
    if (current.length >= 250) { setError('Bulk poster downloads support up to 250 products at a time. Export the current selection, then select more products.'); return current; }
    return [...new Set([...current,String(productId)])];
  });
  const downloadSelectedPosters = async () => {
    if (!selectedPosterIds.length || bulkPosterBusy) return;
    setBulkPosterBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`${API}/api/admin/products/social-posters/bulk`,{method:'POST',credentials:'include',headers:{'Content-Type':'application/json',...(token ? {Authorization:`Bearer ${token}`} : {})},body:JSON.stringify({productIds:selectedPosterIds,format:bulkPosterFormat})});
      if (!response.ok) { let message = 'Bulk poster export failed.'; try { const body = await response.json(); message = body.error || message; } catch {} throw new Error(message); }
      const blob = await response.blob(); if (!blob.size || !blob.type.includes('zip')) throw new Error('The server did not return a valid ZIP archive.');
      const objectUrl = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = objectUrl; link.download = `pastel-pro-posters-${bulkPosterFormat}.zip`; document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(objectUrl),1500);
      const generated = Number(response.headers.get('X-Poster-Succeeded') || selectedPosterIds.length), skipped = Number(response.headers.get('X-Poster-Skipped') || 0);
      setNotice(`${generated} poster(s) packaged for download.${skipped ? ` ${skipped} product(s) were skipped; see EXPORT-REPORT.txt inside the ZIP.` : ''}`); setSelectedPosterIds([]);
    } catch(e) { setError(e.message || 'Bulk poster download failed.'); } finally { setBulkPosterBusy(false); }
  };

  const knownAdminRoutes = new Set(['','overview','products','categories','inquiries','marketing','settings','ai']);
  if (!knownAdminRoutes.has(routeTab)) return <ErrorPage status={404}/>;
  if (!token) return <Login settings={settings} onLogin={value => { localStorage.setItem('ppm_admin_token',value); setToken(value); }}/ >;

  const nav = [['overview','LayoutDashboard','Overview'],['products','Package','Products'],['categories','Tags','Categories'],['inquiries','MessagesSquare','Enquiries'],['marketing','Mail','Email marketing'],['settings','SlidersHorizontal','Business profile'],['ai','Sparkles','AI growth assistant']];
  const pageTitle = ({overview:'Your business, at a glance',products:'Manage your products',inquiries:'Customer enquiries',settings:'Business profile',categories:'Manage categories',marketing:'Email marketing',ai:'AI growth assistant',variants:'Product variants'})[tab] || 'Product variants';
  const chartOptions = {responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{display:false},ticks:{color:'#87938d'}},y:{grid:{color:'rgba(120,140,130,.12)'},ticks:{color:'#87938d'}}}};

  return (
    <div className={`admin-shell ${dark ? 'admin-dark' : ''}`}>
      <button type="button" className={`admin-sidebar-backdrop ${mobileNavOpen ? 'is-visible' : ''}`} aria-label="Close navigation" aria-hidden={!mobileNavOpen} tabIndex={mobileNavOpen ? 0 : -1} onClick={closeMobileNavigation}/>
      <aside id="admin-navigation" className={`admin-sidebar ${mobileNavOpen ? 'mobile-open' : ''}`} aria-label="Administration navigation" role={mobileNavOpen ? 'dialog' : undefined} aria-modal={mobileNavOpen ? 'true' : undefined}>
        <button ref={mobileCloseButtonRef} type="button" className="admin-mobile-close" onClick={closeMobileNavigation}><Icon name="X"/><span>Close menu</span></button>
        <a href="/" className={`admin-brand ${settings.logo_url ? 'has-admin-brand-logo' : ''}`}>
          {settings.logo_url ? <span className="admin-brand-logo-frame"><img className="admin-brand-logo" src={resolveImageUrl(settings.logo_url)} alt={`${settings.business_name || 'Pastel Pro Merchants'} logo`}/></span> : <><span className="brand-mark"><Icon name="House" size={25}/></span><span>{settings.business_name || 'Pastel Pro Merchants'}</span></>}
        </a>
        <span className="sidebar-label">WORKSPACE</span>
        {nav.map(([id,icon,label]) => <button key={id} type="button" className={`sidebar-item ${tab === id ? 'active' : ''}`} aria-current={tab === id ? 'page' : undefined} onClick={() => {setTab(id);navigate(id === 'overview' ? '/admin' : `/admin/${id}`);setEditing(null);closeMobileNavigation();}}><Icon name={icon}/><span>{label}</span>{id === 'inquiries' && data?.inquiries?.new > 0 && <span className="sidebar-count">{data.inquiries.new}</span>}</button>)}
        <span className="sidebar-label mt-8">PREFERENCES</span>
        <button type="button" className="sidebar-item" onClick={() => {setDark(!dark);closeMobileNavigation();}}><Icon name={dark ? 'Sun' : 'Moon'}/><span>{dark ? 'Light theme' : 'Dark theme'}</span></button>
        <button type="button" className="sidebar-item" onClick={logout}><Icon name="LogOut"/><span>Sign out</span></button>
        <div className="sidebar-bottom"><div className="avatar">{(user?.email || 'A').slice(0,1).toUpperCase()}</div><div><b>{user?.email || 'Administrator'}</b><small>Workspace owner</small></div></div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <button ref={mobileMenuButtonRef} type="button" className="admin-mobile-toggle" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation" aria-controls="admin-navigation" aria-expanded={mobileNavOpen}><Icon name="Menu"/></button>
          <div className="admin-topbar-heading"><span className="text-xs font-bold uppercase tracking-[.16em] text-muted">Workspace / {nav.find(n => n[0] === tab)?.[2] || 'Variants'}</span><h1>{pageTitle}</h1></div>
          <div className="admin-topbar-actions flex items-center gap-3"><button type="button" className="admin-global-create" onClick={createProduct}><Icon name="Plus"/><span>New product</span></button><a href="/" className="admin-view-link"><Icon name="ExternalLink"/><span>View storefront</span></a><button type="button" className="icon-button" onClick={loadAll} aria-label="Refresh workspace"><Icon name="RefreshCw"/></button><div className="avatar avatar-green">{(user?.email || 'A').slice(0,1).toUpperCase()}</div></div>
        </header>
        {error && <div className="notice-bar" role="alert"><span>{error}</span><button type="button" onClick={() => setError('')} className="ml-auto" aria-label="Dismiss error"><Icon name="X"/></button></div>}
        {notice && <div className="notice-bar success-notice" role="status"><span>{notice}</span><button type="button" onClick={() => setNotice('')} className="ml-auto" aria-label="Dismiss notification"><Icon name="X"/></button></div>}

        {tab === 'overview' && <>
          {!data ? <div className="admin-loading-state" aria-live="polite"><span className="admin-loading-spinner"/>{busy ? 'Loading your workspace…' : 'Preparing your workspace…'}</div> : <>
            <div className="admin-welcome"><div><span>YOUR BUSINESS AT A GLANCE</span><h2>Make every visit count.</h2><p>Understand what customers are discovering and where enquiries are coming from.</p></div><a href="/api/catalog/download?format=pdf" className="button button-yellow"><Icon name="Download"/> Download catalog</a></div>
            <div className="metric-grid"><Metric icon="Eye" label="Catalog visits" value={data.totals.visits}/><Metric icon="Users" label="Unique visitors" value={data.totals.visitors}/><Metric icon="Package" label="Product views" value={data.totals.product_views}/><Metric icon="MessageCircle" label="WhatsApp clicks" value={data.totals.whatsapp_clicks}/><Metric icon="MessagesSquare" label="New enquiries" value={data.inquiries.new}/><Metric icon="Mail" label="Active subscribers" value={data.subscribers?.active}/><Metric icon="AlertTriangle" label="Client-side errors" value={data.totals.client_errors}/></div>
            <div className="admin-chart-grid">
              <section className="admin-panel trend-panel"><PanelHeading title="Catalog traffic" subtitle={`Daily visits · last ${data.periodDays} days`}/><div className="chart-area"><ChartCanvas type="line" data={{labels:data.trend.map(x => x.label),datasets:[{label:'Visits',data:data.trend.map(x => x.visits),borderColor:'#f07828',backgroundColor:'rgba(240,120,40,.12)',fill:true,tension:.38,pointRadius:3,pointBackgroundColor:'#c95517'}]}} options={chartOptions}/></div></section>
              <section className="admin-panel"><PanelHeading title="Customer activity" subtitle={`Tracked interactions · last ${data.periodDays} days`}/><div className="chart-area chart-doughnut"><ChartCanvas type="doughnut" data={{labels:data.events.map(x => x.event_name.replaceAll('_',' ')),datasets:[{data:data.events.map(x => x.total),backgroundColor:['#f07828','#343b40','#c95517','#d8a47e','#9aa3a8','#e6c5a8'],borderWidth:0}]}} options={{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom',labels:{usePointStyle:true,boxWidth:7,padding:14}}},cutout:'72%'}}/></div></section>
              <section className="admin-panel"><PanelHeading title="Product interest" subtitle="Most viewed products"/><div className="chart-area"><ChartCanvas type="bar" data={{labels:data.topProducts.map(x => x.name),datasets:[{data:data.topProducts.map(x => x.views),backgroundColor:'#f07828',borderRadius:7,maxBarThickness:30}]}} options={{...chartOptions,indexAxis:'y'}}/></div></section>
              <section className="admin-panel"><PanelHeading title="Traffic sources" subtitle="Where visitors came from"/><div className="source-list">{data.sources.map(s => <div className="source-row" key={s.source}><span className="source-dot"/><span>{s.source}</span><b>{s.visits}</b></div>)}</div></section>
              <section className="admin-panel"><PanelHeading title="Client-side issues" subtitle="Errors reported by visitor browsers"/><div className="source-list">{data.errors.map((item,i) => <div className="source-row" key={`${item.message}-${i}`}><span>{item.message || 'Unspecified client error'}</span><b>{item.occurrences}</b></div>)}</div>{!data.errors.length && <p className="text-sm text-muted">No browser errors have been reported in this period.</p>}</section>
              <section className="admin-panel"><PanelHeading title="What visitors search for" subtitle="Most common catalog search terms"/><div className="source-list">{data.topSearches.map((item,i) => <div className="source-row" key={`${item.term}-${i}`}><span>{item.term}</span><b>{item.searches}</b></div>)}</div>{!data.topSearches.length && <p className="text-sm text-muted">Search insights will appear as visitors use the catalog.</p>}</section>
              <section className="admin-panel"><PanelHeading title="Scroll engagement" subtitle="Visitors reaching each page-depth milestone"/><div className="chart-area chart-doughnut"><ChartCanvas type="bar" data={{labels:data.scrollDepth.map(x => `${x.depth}%`),datasets:[{label:'Visitors',data:data.scrollDepth.map(x => x.visitors),backgroundColor:['#f07828','#d8a47e','#8c9aa2','#39434a'],borderRadius:7}]}} options={{...chartOptions,plugins:{...chartOptions.plugins,legend:{display:false}}}}/></div></section>
            </div>
          </>}
        </>}

        {tab === 'products' && <section className="admin-panel management-panel">
          <div className="management-toolbar"><div><h3>Product library</h3><p>Keep your collection accurate, attractive and easy to browse.</p></div><div className="admin-toolbar-actions flex flex-wrap gap-2"><button type="button" className="button button-outline" onClick={() => importRef.current?.click()}><Icon name="FileUp"/> Import CSV</button><button type="button" className="button button-primary" onClick={createProduct}><Icon name="Plus"/> Create product</button><input ref={importRef} type="file" accept=".csv,text/csv" hidden onChange={e => importCsv(e.target.files?.[0])}/></div></div>
          <div className="management-toolbar secondary-toolbar"><input className="admin-search" placeholder="Search products, SKU or category…" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search products"/><a className="text-link" href="/api/catalog/download?format=pdf"><Icon name="FileDown"/> Preview catalog PDF</a></div>
          {editing && tab === 'products' && <div className="admin-modal-backdrop product-modal-backdrop" role="presentation" onMouseDown={event => {if (event.target === event.currentTarget) closeProductEditor();}}>
            <section className="admin-modal product-modal" role="dialog" aria-modal="true" aria-labelledby="product-modal-title">
              <form className="product-editor product-modal-form" onSubmit={saveProduct}>
                <header className="admin-modal-header">
                  <div><span className="admin-modal-kicker">PRODUCT CATALOGUE</span><h2 id="product-modal-title">{editing.id ? 'Edit product' : 'Create a product'}</h2><p>{editing.id ? 'Update the product details, images and storefront visibility.' : 'Add the product details and photographs. Nothing is published until you save.'}</p></div>
                  <button ref={productModalCloseRef} type="button" className="admin-modal-close" onClick={closeProductEditor} aria-label="Close product editor"><Icon name="X"/></button>
                </header>
                <div className="product-modal-scroll">
                  {error && <div className="modal-inline-alert" role="alert"><Icon name="AlertCircle"/><span>{error}</span><button type="button" onClick={() => setError('')} aria-label="Dismiss error"><Icon name="X"/></button></div>}
                  <div className="product-modal-layout">
                    <aside className="product-modal-media-column">
            <section className="product-media-first">
              <div className="product-media-heading"><div><b>1. Product photographs</b><small>Select images to preview them immediately. AI analyzes them without saving; permanent upload happens only when you save the product.</small></div><span>{productMedia.length}/{settings.max_product_images || 5} images</span></div>
              <div className="product-upload-actions"><label className="button button-outline upload-button"><Icon name="Images"/> Add product photographs<input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={async e => {const files = Array.from(e.target.files || []);e.target.value = '';try {await selectProductFiles(files);} catch(err) {setError(err.message);}}}/></label><button type="button" className="button button-ai" disabled={aiBusy || productMedia.length === 0} onClick={enrichProduct}><Icon name="Sparkles"/>{aiBusy ? 'Generating metadata…' : 'Generate metadata with AI'}</button></div>
              <small className="field-hint">AI is optional. You may complete every field manually. The first photograph is used on product cards and in the PDF; remaining images appear in the product gallery.</small>
              <div className="product-gallery-preview">{productMedia.map((item,index) => <div className={`product-gallery-item ${index === 0 ? 'is-primary' : ''} ${item.kind === 'local' ? 'is-local' : ''}`} key={item.id}>
                <img src={item.kind === 'local' ? (item.cropPreviewUrl || item.previewUrl) : resolveProductImageUrl(item.url)} alt={`Product view ${index + 1} preview`} onError={event => {event.currentTarget.style.opacity = '0.25';event.currentTarget.title = 'Preview unavailable. Check the image file or public storage URL.';}}/>
                {index === 0 ? <span className="primary-image-label">Card image</span> : <button type="button" className="make-primary-image" onClick={() => promoteProductImage(index)}>Make card image</button>}
                {item.kind === 'local' && <span className="local-preview-label">Not uploaded</span>}
                {item.cropBox && <span className="local-preview-label crop-ready-label" title={item.cropReason || 'AI detected the product bounds'}>AI crop ready · {Math.round(Number(item.cropConfidence || 0) * 100)}%</span>}
                <button type="button" className="remove-product-image" onClick={() => removeProductImage(index)} aria-label={`Remove image ${index + 1}`}>Remove</button>
              </div>)}</div>
            </section>
                    </aside>
                    <div className="product-modal-fields-column">
            <div className="editor-grid">
              <label>2. Product name *<input required value={editing.name} onChange={e => setEditing({...editing,name:e.target.value,slug:editing.id ? editing.slug : e.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')})} placeholder="e.g. Modern Basin Mixer"/></label>
              <label>URL slug *<input required value={editing.slug} onChange={e => setEditing({...editing,slug:e.target.value})}/></label>
              <label>Product ID<input value={editing.sku || 'Assigned automatically on save'} readOnly/><small>Unique PPM code generated from the selected category.</small></label>
              <label>Category *<select required value={editing.category_id || ''} onChange={e => setEditing({...editing,category_id:e.target.value,sku:editing.sku?.startsWith('PPM-') ? '' : editing.sku})}><option value="">Choose a category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>Short description<input value={editing.short_description || ''} onChange={e => setEditing({...editing,short_description:e.target.value})}/></label>
              <label>Price (optional)<input type="number" min="0" step="0.01" value={editing.price ?? ''} onChange={e => setEditing({...editing,price:e.target.value})} placeholder="Leave blank to enquire"/></label>
              <label className="editor-wide">Full description<textarea rows="3" value={editing.description || ''} onChange={e => setEditing({...editing,description:e.target.value})}/></label>
              <label>SEO title<input value={editing.seo_title || ''} onChange={e => setEditing({...editing,seo_title:e.target.value})} placeholder="Search-result title"/></label>
              <label className="editor-wide">SEO description<textarea rows="2" value={editing.seo_description || ''} onChange={e => setEditing({...editing,seo_description:e.target.value})} placeholder="Short search-result description"/></label>
              <label className="editor-wide">Image alternative text<input value={editing.alt_text || ''} onChange={e => setEditing({...editing,alt_text:e.target.value})} placeholder="Describe the main product image for accessibility"/></label>
              <label className="editor-wide">Product specifications (JSON)<textarea rows="4" value={specificationsText} onChange={e => setSpecificationsText(e.target.value)} placeholder={'{"finish":"Chrome","dimensions":"Confirm with supplier"}'}/><small>AI can suggest visible features. Keep only specifications verified by the business.</small></label>
              <label>Availability<select value={editing.availability || 'available'} onChange={e => setEditing({...editing,availability:e.target.value})}><option value="available">Available</option><option value="limited">Limited</option><option value="on_request">On request</option><option value="unavailable">Unavailable</option></select></label>
              <label>Tags<input value={editing.tags || ''} onChange={e => setEditing({...editing,tags:e.target.value})} placeholder="chrome, bathroom, premium"/></label>
              <div className="editor-checks"><label><input type="checkbox" checked={!!editing.is_featured} onChange={e => setEditing({...editing,is_featured:e.target.checked})}/> Featured product</label><label><input type="checkbox" checked={editing.is_published !== false} onChange={e => setEditing({...editing,is_published:e.target.checked})}/> Published on storefront</label></div>
            </div>
            {aiDraft && <div className="ai-draft-panel"><div className="panel-heading"><h4><Icon name="Sparkles"/> AI draft review</h4><button type="button" className="icon-button" onClick={() => setAiDraft(null)} aria-label="Dismiss AI draft review"><Icon name="X"/></button></div>{aiDraft.suggested_category && <p><b>Suggested category:</b> {aiDraft.suggested_category}</p>}{aiDraft.confidence_notes?.length > 0 && <p><b>What the AI could identify:</b> {aiDraft.confidence_notes.join(' · ')}</p>}{aiDraft.questions_for_owner?.length > 0 && <div><b>Please verify:</b><ul>{aiDraft.questions_for_owner.map((q,i) => <li key={i}>{q}</li>)}</ul></div>}<small>SEO title, SEO description and image alt text have been added to the editable fields above. AI suggestions are not verified product facts.</small></div>}
                    </div>
                  </div>
                </div>
                <footer className="admin-modal-footer">
                  <span className="modal-save-hint">{editing.id ? 'Your changes are saved when you select Save changes.' : 'Your product is added to the catalogue when you save.'}</span>
                  <div className="modal-footer-actions">
                    <button type="button" className="button button-outline" onClick={closeProductEditor} disabled={busy || aiBusy}>Cancel</button>
                    <button type="submit" className="button button-primary" disabled={busy || aiBusy}>{busy ? 'Saving…' : editing.id ? 'Save changes' : 'Create product'} <Icon name="Check"/></button>
                  </div>
                </footer>
              </form>
            </section>
          </div>}

          {(filteredProducts.length > 0 || selectedPosterIds.length > 0) && <div className="poster-bulk-toolbar">
            <div className="poster-bulk-selection"><label><input type="checkbox" className="poster-select-checkbox" checked={allVisiblePostersSelected} disabled={!visiblePosterIds.length} onChange={e => toggleVisiblePosterSelection(e.target.checked)} title="Select all products in the current results"/><span>Select all {filteredProducts.length} shown</span></label><span className="poster-selected-count">{selectedPosterIds.length} selected</span><small className="poster-selection-limit">Up to 250 per ZIP</small><button type="button" className="poster-clear-selection" onClick={() => setSelectedPosterIds([])} disabled={!selectedPosterIds.length} title="Clear product selection">Clear</button></div>
            <div className="poster-bulk-controls"><label className="poster-bulk-format-label" htmlFor="poster-bulk-format">Poster format</label><select id="poster-bulk-format" value={bulkPosterFormat} onChange={e => setBulkPosterFormat(e.target.value)}><option value="story">WhatsApp / Stories · 9:16</option><option value="feed">Instagram / Facebook · 4:5</option><option value="square">Square · 1:1</option></select><button type="button" className="button button-primary poster-bulk-download" onClick={downloadSelectedPosters} disabled={!selectedPosterIds.length || bulkPosterBusy} title="Generate and download posters for all selected products as a ZIP">{bulkPosterBusy ? <span className="poster-bulk-spinner"/> : <Icon name="Images"/>}{bulkPosterBusy ? 'Preparing posters…' : `Download ${selectedPosterIds.length} poster${selectedPosterIds.length === 1 ? '' : 's'}`}</button></div>
          </div>}

          <div className="product-admin-grid">
            {filteredProducts.map(product => {
              const selected = selectedPosterIds.includes(String(product.id));
              const specs = product.specifications && typeof product.specifications === 'object' ? Object.entries(product.specifications).slice(0,3) : [];
              const price = product.price !== null && product.price !== undefined && product.price !== '' ? `${product.currency || settings.currency || 'KES'} ${Number(product.price).toLocaleString()}` : 'Price on enquiry';
              return <article className="product-admin-card" key={product.id}>
                <div className="product-admin-card-media">
                  {product.image_url ? <img src={resolveProductImageUrl(product.image_url)} alt={product.alt_text || product.name} loading="lazy"/> : <div className="product-admin-no-image"><Icon name="ImageOff"/><span>No product image</span></div>}
                  <label className="product-card-select" title={`Select ${product.name} for poster download`}><input type="checkbox" checked={selected} onChange={event => togglePosterSelection(product.id,event.target.checked)}/><span>Select</span></label>
                  {product.is_featured && <span className="product-card-featured">Featured</span>}
                </div>
                <div className="product-admin-card-content">
                  <div className="product-admin-card-title-row"><div><h3>{product.name}</h3><small>{product.sku || 'PPM code assigned on save'}</small></div><span className={`status-pill ${product.is_published ? 'status-won' : 'status-lost'}`}>{product.is_published ? 'Published' : 'Draft'}</span></div>
                  <div className="product-admin-card-meta"><span>{product.category_name || 'Uncategorized'}</span><span>{String(product.availability || 'available').replaceAll('_',' ')}</span></div>
                  {product.short_description && <p className="product-admin-description">{product.short_description}</p>}
                  <div className="product-admin-card-details"><b>{price}</b><span>{product.view_count ? `${Number(product.view_count).toLocaleString()} views` : 'Catalogue item'}</span></div>
                  {specs.length > 0 && <dl className="product-admin-specs">{specs.map(([key,value]) => <div key={key}><dt>{key.replaceAll('_',' ')}</dt><dd>{String(value)}</dd></div>)}</dl>}
                  {(product.description || product.seo_title || product.seo_description || (product.specifications && Object.keys(product.specifications).length > 3) || (Array.isArray(product.tags) && product.tags.length > 0)) && <details className="product-admin-details"><summary>View full product details</summary>{product.description && <p>{product.description}</p>}{product.specifications && Object.entries(product.specifications).map(([key,value]) => <div className="product-detail-spec" key={key}><b>{key.replaceAll('_',' ')}</b><span>{String(value)}</span></div>)}{Array.isArray(product.tags) && product.tags.length > 0 && <div className="product-detail-tags">{product.tags.map(tag => <span key={tag}>{tag}</span>)}</div>}{product.seo_title && <small>SEO title: {product.seo_title}</small>}{product.seo_description && <small>SEO description: {product.seo_description}</small>}</details>}
                </div>
                <div className="product-admin-card-actions">
                  <div className="poster-generator-host"><ProductPosterGenerator product={product} className="admin-action-icon"/></div>
                  <button type="button" className="product-card-action product-card-action-primary" onClick={() => editProduct(product)}><Icon name="Pencil"/> Edit</button>
                  <button type="button" className="product-card-action" onClick={() => openVariants(product)}><Icon name="Layers"/> Variants</button>
                  <button type="button" className="product-card-action product-card-action-danger" onClick={async () => {if (!confirm(`Delete ${product.name}? This cannot be undone.`)) return;try {await api(`/api/admin/products/${product.id}`,{method:'DELETE'});setSelectedPosterIds(current => current.filter(id => id !== String(product.id)));await loadAll();setNotice('Product deleted.');} catch(e) {setError(e.message);}}}><Icon name="Trash2"/><span className="sr-only">Delete</span></button>
                </div>
              </article>;
            })}
            {!filteredProducts.length && <div className="product-admin-empty"><Icon name="PackageSearch"/><h3>{search ? 'No matching products' : 'Your catalogue is ready for its first product'}</h3><p>{search ? 'Try another product name, code or category.' : 'Create your first product to start building the catalogue.'}</p>{!search && <button type="button" className="button button-primary" onClick={createProduct}><Icon name="Plus"/> Create your first product</button>}</div>}
          </div>
          <div className="csv-hint"><Icon name="Info"/> CSV columns: name, slug, category_slug (or category), sku (optional), short_description, description, image_url, price, currency, availability, is_featured, is_published, tags. If SKU is blank, the server assigns a category-linked PPM code. Separate multiple tags with a | character.</div>
        </section>}

        {tab === 'categories' && <CategoriesManager categories={categories} onRefresh={loadAll} onError={setError} onNotice={setNotice}/>}
        {tab === 'marketing' && <EmailMarketing onError={setError} onNotice={setNotice}/>}

        {tab === 'variants' && editing && <section className="admin-panel management-panel">
          <div className="management-toolbar"><div><span className="section-kicker">PRODUCT OPTIONS</span><h3>{editing.name}</h3><p>Represent finishes, sizes, colours and pack options as separate variants.</p></div><button type="button" className="button button-outline" onClick={() => setTab('products')}><Icon name="ArrowLeft"/> Back to products</button></div>
          <form className="variant-form" onSubmit={addVariant}><label>Variant name<input required value={variantForm.name} onChange={e => setVariantForm({...variantForm,name:e.target.value})} placeholder="e.g. Chrome · 600 mm"/></label><label>Variant SKU<input value={variantForm.sku} onChange={e => setVariantForm({...variantForm,sku:e.target.value})}/></label><label>Price (optional)<input type="number" min="0" step="0.01" value={variantForm.price} onChange={e => setVariantForm({...variantForm,price:e.target.value})}/></label><label>Availability label<input value={variantForm.stock_label} onChange={e => setVariantForm({...variantForm,stock_label:e.target.value})}/></label><label className="editor-wide">Attributes as JSON<input value={variantForm.attributesText} onChange={e => setVariantForm({...variantForm,attributesText:e.target.value})} placeholder={'{"finish":"Chrome","size":"600 mm"}'}/></label><button className="button button-primary"><Icon name="Plus"/> Add variant</button></form>
          <div className="variant-list">{variants.map(v => <div className="variant-row" key={v.id}><div><b>{v.name}</b><small>{v.sku || 'No SKU'} · {v.stock_label}</small><small>{JSON.stringify(v.attributes)}</small></div><div className="flex items-center gap-2">{v.price && <b>KES {Number(v.price).toLocaleString()}</b>}<button type="button" className="icon-button" aria-label={`Delete ${v.name}`} onClick={async () => {try {await api(`/api/admin/variants/${v.id}`,{method:'DELETE'});setVariants(current => current.filter(x => x.id !== v.id));} catch(e) {setError(e.message);}}}><Icon name="Trash2"/></button></div></div>)}{!variants.length && <div className="empty-state">No variants yet. Add the first option above.</div>}</div>
        </section>}

        {tab === 'ai' && <section className="ai-workspace">
          <header className="ai-workspace-heading"><div><span className="section-kicker">AI BUSINESS COPILOT</span><h2>Make a better next move.</h2><p>Ask for a practical recommendation using your current products, customer enquiries and business profile.</p></div><div className="ai-availability"><span/> Uses your live catalogue context</div></header>
          <div className="ai-workspace-grid">
            <form onSubmit={runGrowthAssist} className="ai-assistant-form">
              <label>What should the assistant work on?<select value={growthTask} onChange={e => setGrowthTask(e.target.value)}><option value="growth_plan">Business growth plan</option><option value="business_profile">Improve business introduction</option><option value="category_ideas">Category and collection ideas</option><option value="seo_review">SEO and discoverability</option><option value="catalog_copy">Catalog campaign copy</option><option value="enquiry_reply">Draft an enquiry response</option><option value="product_copy">Improve product descriptions</option></select></label>
              <label>Give it some direction<textarea rows="7" value={growthPrompt} onChange={e => setGrowthPrompt(e.target.value)} placeholder="Example: Review my product catalogue and recent enquiries. Suggest three practical changes that could help customers find the right products and make enquiries." required/></label>
              <div className="ai-prompt-footer"><span>AI suggestions are drafts. Verify business facts before publishing.</span><button className="button button-primary" disabled={aiBusy}>{aiBusy ? <><span className="poster-bulk-spinner"/> Working…</> : <><Icon name="Sparkles"/> Generate recommendations</>}</button></div>
            </form>
            <section className="ai-result ai-result-workspace"><header><div><span className="section-kicker">YOUR WORKSPACE</span><h3>Assistant response</h3></div>{growthResult && <button type="button" className="ai-copy-button" onClick={async () => {try {await navigator.clipboard.writeText(growthResult);setNotice('AI response copied.');} catch {setError('Could not copy the response.');}}}><Icon name="Copy"/> Copy</button>}</header>{growthResult ? <div className="ai-result-content">{growthResult}</div> : <div className="ai-result-empty"><span><Icon name="Sparkles"/></span><b>Your recommendations will appear here</b><p>Choose a task, describe what you need and generate a response. You can read and copy the result here without losing your prompt.</p></div>}<small>Check facts, pricing, availability and promises before sharing AI-generated content.</small></section>
          </div>
        </section>}

        {tab === 'settings' && <section className="admin-panel management-panel">
          <div className="management-toolbar"><div><h3>Your business profile</h3><p>These details power your storefront, admin workspace, PDF catalogues and product marketing posters.</p></div><span className="settings-state"><Icon name="ShieldCheck"/> Private workspace settings</span></div>
          <form onSubmit={saveSettings}><div className="editor-grid">
            <label>Business name<input value={settings.business_name} onChange={e => setSettings({...settings,business_name:e.target.value})} required/></label>
            <div className="branding-asset-field"><b>Complete brand logo</b><small>Upload the transparent logo containing your wordmark and tagline. When a logo is set, the app displays it as-is and does not repeat the business name or tagline beside it. Used in the storefront header and footer, admin workspace and login, every PDF catalogue page, and product social posters. The uploaded artwork is displayed as one complete mark without a second typed business name or tagline.</small><div className="branding-asset-preview logo-preview">{settings.logo_url ? <img src={settings.logo_url.startsWith('/') ? `${API}${settings.logo_url}` : settings.logo_url} alt="Business logo preview"/> : <span>No logo uploaded</span>}</div><label className="button button-outline upload-button">{brandUploading === 'logo' ? 'Uploading…' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden disabled={!!brandUploading} onChange={e => uploadBrandAsset('logo',e.target.files?.[0])}/></label><input value={settings.logo_url || ''} onChange={e => setSettings({...settings,logo_url:e.target.value})} placeholder="Or paste a logo URL" aria-label="Logo URL"/></div>
            <label>Tagline<input value={settings.tagline} onChange={e => setSettings({...settings,tagline:e.target.value})}/></label>
            <label>Phone<input value={settings.phone} onChange={e => setSettings({...settings,phone:e.target.value})}/></label>
            <label>WhatsApp number<input value={settings.whatsapp} onChange={e => setSettings({...settings,whatsapp:e.target.value})}/></label>
            <label>Email<input type="email" value={settings.email} onChange={e => setSettings({...settings,email:e.target.value})}/></label>
            <label>Website<input value={settings.website} onChange={e => setSettings({...settings,website:e.target.value})}/></label>
            <label className="editor-wide">Business location<input value={settings.location} onChange={e => setSettings({...settings,location:e.target.value})}/></label>
            <label className="editor-wide">Business introduction<textarea rows="5" value={settings.introduction} onChange={e => setSettings({...settings,introduction:e.target.value})} placeholder="Tell customers what your business does, who you serve and what makes your offer useful."/></label>
            <label className="editor-wide">Footer introduction<textarea rows="3" value={settings.footer_description || ''} onChange={e => setSettings({...settings,footer_description:e.target.value})} placeholder="Short description shown beside your business logo in the footer."/></label>
            <label className="editor-wide">Mission statement<textarea rows="3" value={settings.mission} onChange={e => setSettings({...settings,mission:e.target.value})}/></label>
            <label>Hero headline<input value={settings.cover_title} onChange={e => setSettings({...settings,cover_title:e.target.value})}/></label>
            <label>Hero supporting text<input value={settings.cover_subtitle} onChange={e => setSettings({...settings,cover_subtitle:e.target.value})}/></label>
            <div className="branding-asset-field editor-wide"><b>Homepage hero image</b><small>Use a wide landscape photograph. The image is used as the storefront hero background.</small><div className="branding-asset-preview hero-preview">{settings.hero_image ? <img src={settings.hero_image.startsWith('/') ? `${API}${settings.hero_image}` : settings.hero_image} alt="Homepage hero preview"/> : <span>No hero image uploaded</span>}</div><label className="button button-outline upload-button">{brandUploading === 'hero' ? 'Uploading…' : 'Upload homepage image'}<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden disabled={!!brandUploading} onChange={e => uploadBrandAsset('hero',e.target.files?.[0])}/></label><input value={settings.hero_image || ''} onChange={e => setSettings({...settings,hero_image:e.target.value})} placeholder="Or paste a homepage image URL" aria-label="Homepage hero image URL"/></div>
            <div className="catalog-artwork-heading editor-wide"><div><b>PDF catalog artwork</b><small>These images control the backgrounds and section photography in the generated PDF. Product photographs will never be used as page backgrounds.</small></div></div>
            <CatalogArtworkField asset="catalog-cover" title="Catalog cover background" description="Full-page cover photograph used on the first page of the PDF." value={settings.catalog_cover_image} defaultUrl={DEFAULT_CATALOG_ARTWORK.cover} uploading={brandUploading} onUpload={uploadBrandAsset} onChange={value => setSettings(v => ({...v,catalog_cover_image:value}))}/>
            <CatalogArtworkField asset="catalog-intro" title="About / introduction image" description="Supporting photograph shown below the Our Commitment text; upload or paste a URL to replace the built-in default." value={settings.catalog_intro_image} defaultUrl="https://cdn.pixabay.com/photo/2016/11/23/00/56/bathroom-1851566_1280.jpg" uploading={brandUploading} onUpload={uploadBrandAsset} onChange={value => setSettings(v => ({...v,catalog_intro_image:value}))}/>
            <CatalogArtworkField asset="catalog-category" title="Product-page collection banner" description="Fallback image behind each product page collection heading. A category-specific image overrides this setting." value={settings.catalog_category_image} defaultUrl={DEFAULT_CATALOG_ARTWORK.category} uploading={brandUploading} onUpload={uploadBrandAsset} onChange={value => setSettings(v => ({...v,catalog_category_image:value}))}/>
            <CatalogArtworkField asset="catalog-closing" title="Catalog closing background" description="Full-page photographic background behind the final contact page." value={settings.catalog_closing_image} defaultUrl={DEFAULT_CATALOG_ARTWORK.closing} uploading={brandUploading} onUpload={uploadBrandAsset} onChange={value => setSettings(v => ({...v,catalog_closing_image:value}))}/>
            <div className="branding-asset-field"><b>Browser favicon</b><small>Use the square symbol-only logo variant for browser tabs; keep the full wordmark in Complete brand logo.</small><div className="branding-asset-preview favicon-preview">{settings.favicon_url ? <img src={settings.favicon_url.startsWith('/') ? `${API}${settings.favicon_url}` : settings.favicon_url} alt="Favicon preview"/> : <span>—</span>}</div><label className="button button-outline upload-button">{brandUploading === 'favicon' ? 'Uploading…' : 'Upload favicon'}<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden disabled={!!brandUploading} onChange={e => uploadBrandAsset('favicon',e.target.files?.[0])}/></label></div>
            <label>Facebook URL<input value={settings.facebook_url || ''} onChange={e => setSettings({...settings,facebook_url:e.target.value})}/></label>
            <label>Instagram URL<input value={settings.instagram_url || ''} onChange={e => setSettings({...settings,instagram_url:e.target.value})}/></label>
            <label>TikTok URL<input value={settings.tiktok_url || ''} onChange={e => setSettings({...settings,tiktok_url:e.target.value})}/></label>
            <label className="editor-wide">Catalog introduction<textarea rows="3" value={settings.catalog_intro || ''} onChange={e => setSettings({...settings,catalog_intro:e.target.value})}/></label>
            <label className="editor-wide">Catalog closing message<textarea rows="3" value={settings.catalog_closing || ''} onChange={e => setSettings({...settings,catalog_closing:e.target.value})}/></label>
            <div className="catalog-content-heading editor-wide"><div><b>Catalog information and customer guidance</b><small>Edit the default wording and choose which sections appear in the generated PDF. These are editable starter values, not claims that the business offers a service.</small></div></div>
            <label className="editor-wide">How to order<textarea rows="3" value={settings.order_process || ''} onChange={e => setSettings({...settings,order_process:e.target.value})}/></label>
            <label className="editor-wide">Delivery and collection information<textarea rows="3" value={settings.delivery_information || ''} onChange={e => setSettings({...settings,delivery_information:e.target.value})}/></label>
            <label className="editor-wide">Service area information<textarea rows="3" value={settings.service_area || ''} onChange={e => setSettings({...settings,service_area:e.target.value})}/></label>
            <label className="editor-wide">Payment information<textarea rows="3" value={settings.payment_information || ''} onChange={e => setSettings({...settings,payment_information:e.target.value})}/></label>
            <label className="editor-wide">Product availability information<textarea rows="3" value={settings.availability_information || ''} onChange={e => setSettings({...settings,availability_information:e.target.value})}/></label>
            <label className="editor-wide">Warranty and after-sales information<textarea rows="3" value={settings.warranty_information || ''} onChange={e => setSettings({...settings,warranty_information:e.target.value})}/></label>
            <label className="editor-wide">Installation and product guidance<textarea rows="3" value={settings.installation_information || ''} onChange={e => setSettings({...settings,installation_information:e.target.value})}/></label>
            <label className="editor-wide">Returns and exchange policy<textarea rows="3" value={settings.return_policy || ''} onChange={e => setSettings({...settings,return_policy:e.target.value})}/></label>
            <label className="editor-wide">Trade and bulk order enquiries<textarea rows="3" value={settings.bulk_order_information || ''} onChange={e => setSettings({...settings,bulk_order_information:e.target.value})}/></label>
            <label className="editor-wide">Customer support information<textarea rows="3" value={settings.customer_support_information || ''} onChange={e => setSettings({...settings,customer_support_information:e.target.value})}/></label>
            <label className="editor-wide">Customer trust points <small>One point per line.</small><textarea rows="3" value={Array.isArray(settings.trust_points) ? settings.trust_points.join('\n') : settings.trust_points || ''} onChange={e => setSettings({...settings,trust_points:e.target.value})}/></label>
            <div className="catalog-section-toggles editor-wide"><b>Show these sections in the PDF</b><div className="editor-checks">{[['catalog_show_order_process','How to order'],['catalog_show_delivery','Delivery and collection'],['catalog_show_service_area','Service area'],['catalog_show_payment','Payment information'],['catalog_show_availability','Product availability'],['catalog_show_warranty','Warranty and after-sales'],['catalog_show_installation','Installation guidance'],['catalog_show_returns','Returns and exchanges'],['catalog_show_bulk_orders','Trade and bulk orders'],['catalog_show_customer_support','Customer support'],['catalog_show_trust_points','Customer trust points']].map(([key,label]) => <label key={key}><input type="checkbox" checked={settings[key] !== false} onChange={e => setSettings({...settings,[key]:e.target.checked})}/>{label}</label>)}</div></div>
            <label className="editor-wide">Opening hours (JSON)<textarea rows="4" value={openingHoursText} onChange={e => setOpeningHoursText(e.target.value)} placeholder={'{"Monday":"8:00 AM - 5:00 PM"}'}/></label>
            <label>Maximum images per product<input type="number" min="1" max="20" value={settings.max_product_images ?? 5} onChange={e => setSettings({...settings,max_product_images:Number(e.target.value)})}/><small>Choose between 1 and 20 images. Default: 5.</small></label>
            <div className="editor-checks"><label><input type="checkbox" checked={settings.ai_assistance_enabled !== false} onChange={e => setSettings({...settings,ai_assistance_enabled:e.target.checked})}/> Enable AI assistance for this business</label></div>
            <label>Catalog currency<select value={settings.currency} onChange={e => setSettings({...settings,currency:e.target.value})}><option value="KES">KES · Kenyan shilling</option><option value="USD">USD · US dollar</option><option value="EUR">EUR · Euro</option></select></label>
            <div className="editor-checks"><label><input type="checkbox" checked={!!settings.show_prices} onChange={e => setSettings({...settings,show_prices:e.target.checked})}/> Show product prices publicly and in PDF downloads</label></div>
          </div><div className="editor-actions"><button className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save business profile'} <Icon name="Check"/></button></div></form>
        </section>}

        {tab === 'inquiries' && <section id="leads" className="admin-panel management-panel inquiry-workspace">
          <div className="inquiry-workspace-heading"><div><span className="section-kicker">CUSTOMER RELATIONSHIPS</span><h2>Enquiry inbox</h2><p>Read the full request, contact the customer and update its progress without opening a wide table.</p></div><div className="inquiry-summary"><b>{inquiries.length}</b><span>Total enquiries</span><b>{inquiries.filter(item => item.status === 'new').length}</b><span>New</span></div></div>
          <div className="inquiry-controls"><label className="inquiry-search"><Icon name="Search"/><input value={inquirySearch} onChange={event => setInquirySearch(event.target.value)} placeholder="Search customer, phone, reference or message…" aria-label="Search enquiries"/></label><select value={inquiryFilter} onChange={event => setInquiryFilter(event.target.value)} aria-label="Filter enquiries by status"><option value="all">All statuses</option>{['new','contacted','quoted','won','lost','spam'].map(status => <option key={status} value={status}>{status[0].toUpperCase()+status.slice(1)}</option>)}</select></div>
          <div className="inquiry-card-list">{inquiries.filter(item => (inquiryFilter === 'all' || item.status === inquiryFilter) && `${item.customer_name || ''} ${item.phone || ''} ${item.reference || ''} ${item.message || ''}`.toLowerCase().includes(inquirySearch.toLowerCase())).map(item => {
            const phoneDigits = String(item.phone || '').replace(/\D/g,'');
            const whatsappNumber = phoneDigits.startsWith('0') ? `254${phoneDigits.slice(1)}` : phoneDigits.startsWith('254') ? phoneDigits : phoneDigits;
            return <article className="inquiry-card" key={item.id}>
              <header className="inquiry-card-header"><div className="inquiry-avatar">{String(item.customer_name || 'C').trim().slice(0,1).toUpperCase()}</div><div className="inquiry-customer"><h3>{item.customer_name || 'Customer'}</h3><span>{item.phone || 'No phone number provided'}</span></div><span className={`status-pill status-${item.status}`}>{item.status}</span></header>
              <div className="inquiry-reference"><span>REFERENCE</span><b>{item.reference || 'Not assigned'}</b></div>
              <p className="inquiry-message">{item.message || 'No message provided.'}</p>
              <footer className="inquiry-card-footer"><div className="inquiry-contact-actions">{item.phone && <a href={`tel:${phoneDigits}`} className="inquiry-contact-button"><Icon name="Phone"/> Call</a>}{whatsappNumber && <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer" className="inquiry-contact-button inquiry-whatsapp-button"><Icon name="MessageCircle"/> WhatsApp</a>}</div><label className="inquiry-status-control"><span>Update status</span><select value={item.status} onChange={async event => {const nextStatus = event.target.value;try {await api(`/api/admin/inquiries/${item.id}`,{method:'PATCH',body:JSON.stringify({status:nextStatus})});setInquiries(current => current.map(row => row.id === item.id ? {...row,status:nextStatus} : row));} catch(err) {setError(err.message);}}}>{['new','contacted','quoted','won','lost','spam'].map(status => <option key={status} value={status}>{status[0].toUpperCase()+status.slice(1)}</option>)}</select></label></footer>
            </article>;
          })}{!inquiries.length && <div className="empty-state">No enquiries have arrived yet.</div>}{inquiries.length > 0 && !inquiries.some(item => (inquiryFilter === 'all' || item.status === inquiryFilter) && `${item.customer_name || ''} ${item.phone || ''} ${item.reference || ''} ${item.message || ''}`.toLowerCase().includes(inquirySearch.toLowerCase())) && <div className="empty-state">No enquiries match those filters.</div>}</div>
        </section>}

        {importPreview && <div className="modal-backdrop" role="presentation"><section className="import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title"><div className="panel-heading"><div><span className="section-kicker">BULK IMPORT PREVIEW</span><h3 id="import-title">Review before importing</h3><p>{importPreview.filename} · {importPreview.products.length} product rows</p></div><button type="button" className="icon-button" onClick={() => setImportPreview(null)} aria-label="Close import preview"><Icon name="X"/></button></div><div className="import-summary">{importPreview.headers.map(h => <span key={h}>{h}</span>)}</div><div className="import-preview-table"><table><thead><tr>{importPreview.headers.slice(0,5).map(h => <th key={h}>{h}</th>)}</tr></thead><tbody>{importPreview.products.slice(0,6).map((r,i) => <tr key={i}>{importPreview.headers.slice(0,5).map(h => <td key={h}>{r[h]}</td>)}</tr>)}</tbody></table></div><p className="csv-hint"><Icon name="Info"/> Existing products with matching slugs will be updated. New slugs will create products. Check your columns before proceeding.</p><div className="editor-actions"><button type="button" className="button button-outline" onClick={() => setImportPreview(null)}>Cancel</button><button type="button" className="button button-primary" disabled={busy} onClick={confirmImport}>{busy ? 'Importing…' : `Import ${importPreview.products.length} rows`} <Icon name="Check"/></button></div></section></div>}
        <footer className="admin-footer"><span>Pastel Pro Merchants · Admin workspace</span><span>Clear tools for better business decisions.</span></footer>
      </main>
    </div>
  );
}

function Metric({icon,label,value}) {
  return <div className="metric-card"><span className="metric-icon"><Icon name={icon}/></span><div><p>{label}</p><strong>{Number(value || 0).toLocaleString()}</strong><small>Last 30 days</small></div></div>;
}
function PanelHeading({title,subtitle}) {
  return <div className="panel-heading"><div><h3>{title}</h3><p>{subtitle}</p></div></div>;
}
function Login({onLogin,settings = {}}) {
  const [email,setEmail] = useState(''), [password,setPassword] = useState(''), [showPassword,setShowPassword] = useState(false), [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const submit = async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { const d = await api('/api/auth/login',{method:'POST',body:JSON.stringify({email,password})}); onLogin(d.token); }
    catch(e) { setError(e.message); } finally { setBusy(false); }
  };
  return <div className="login-screen"><div className="login-card">
    <a href="/" className={`admin-brand login-brand ${settings.logo_url ? 'has-admin-brand-logo' : ''}`}>
      {settings.logo_url ? <span className="admin-brand-logo-frame"><img className="admin-brand-logo" src={resolveImageUrl(settings.logo_url)} alt={`${settings.business_name || 'Pastel Pro Merchants'} logo`}/></span> : <><span className="brand-mark"><Icon name="House" size={25}/></span><span>{settings.business_name || 'Pastel Pro'}<br/><b>Administration</b></span></>}
    </a>
    <span className="section-kicker">ADMINISTRATION</span><h1>Welcome back.</h1><p>Sign in to manage products, your business profile and customer enquiries.</p>
    <form onSubmit={submit}>
      <label>Email address<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@example.com" autoComplete="username" required/></label>
      <label>Password<span className="password-input-wrap"><input type={showPassword ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required/><button type="button" className="password-visibility" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}><Icon name={showPassword ? 'EyeOff' : 'Eye'}/></button></span></label>
      {error && <p className="login-error" role="alert">{error}</p>}
      <button className="button button-primary w-full justify-center" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <Icon name="ArrowRight"/></button>
    </form>
    <a href="/" className="login-back">← Back to storefront</a>
  </div></div>;
}
function parseCsv(text) {
  const rows = []; let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (c === '"' && quoted && next === '"') { field += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === ',' && !quoted) { row.push(field); field = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && next === '\n') i++; row.push(field); if (row.some(v => v.trim())) rows.push(row); row = []; field = ''; }
    else field += c;
  }
  row.push(field); if (row.some(v => v.trim())) rows.push(row); return rows;
}
function CategoriesManager({categories,onRefresh,onError,onNotice}) {
  const emptyForm = {id:null,name:'',slug:'',description:'',image_url:''};
  const [form,setForm] = useState(emptyForm);
  const [modalOpen,setModalOpen] = useState(false);
  const [busy,setBusy] = useState(false);
  const [uploading,setUploading] = useState(false);
  const [previewUrl,setPreviewUrl] = useState('');
  const [localError,setLocalError] = useState('');
  const closeRef = useRef(null);

  const openCreate = () => { setForm({...emptyForm}); setPreviewUrl(''); setLocalError(''); setModalOpen(true); };
  const openEdit = item => { setForm({...emptyForm,...item}); setPreviewUrl(item.image_url || ''); setLocalError(''); setModalOpen(true); };
  const closeEditor = () => { if (busy || uploading) return; setModalOpen(false); setPreviewUrl(''); setForm({...emptyForm}); setLocalError(''); };

  useEffect(() => {
    if (!modalOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const frame = window.requestAnimationFrame(() => closeRef.current?.focus?.({preventScroll:true}));
    const onKeyDown = event => { if (event.key === 'Escape' && !busy && !uploading) closeEditor(); };
    document.addEventListener('keydown',onKeyDown);
    return () => { window.cancelAnimationFrame(frame); document.body.style.overflow = previousOverflow; document.removeEventListener('keydown',onKeyDown); };
  },[modalOpen,busy,uploading]);

  useEffect(() => () => { if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl); },[previewUrl]);

  const save = async event => {
    event.preventDefault(); setBusy(true);
    try {
      const payload = {...form};
      delete payload.preview_url;
      const path = form.id ? `/api/admin/categories/${form.id}` : '/api/admin/categories';
      await api(path,{method:form.id ? 'PATCH' : 'POST',body:JSON.stringify(payload)});
      setModalOpen(false); setPreviewUrl(''); setForm({...emptyForm});
      await onRefresh(); onNotice(form.id ? 'Category updated.' : 'Category created.');
    } catch(error) { setLocalError(error.message); onError(error.message); } finally { setBusy(false); }
  };

  const uploadCategoryImage = async file => {
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)) { setLocalError('Use JPG, PNG, WEBP or AVIF images.'); onError('Use JPG, PNG, WEBP or AVIF images.'); return; }
    if (file.size > 8 * 1024 * 1024) { setLocalError('The category image must be 8 MB or smaller.'); onError('The category image must be 8 MB or smaller.'); return; }
    const localUrl = URL.createObjectURL(file);
    setLocalError(''); setPreviewUrl(localUrl); setUploading(true);
    try {
      const body = new FormData(); body.append('asset','category'); body.append('file',file);
      const response = await fetch(`${import.meta.env.VITE_API_BASE || ''}/api/admin/uploads/branding`,{method:'POST',headers:{Authorization:`Bearer ${localStorage.getItem('ppm_admin_token')}`},body});
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Category image upload failed.');
      setForm(current => ({...current,image_url:result.url}));
      setPreviewUrl(result.url);
    } catch(error) { setPreviewUrl(form.image_url || ''); setLocalError(error.message); onError(error.message); }
    finally { URL.revokeObjectURL(localUrl); setUploading(false); }
  };

  const remove = async item => {
    if (!confirm(`Delete category “${item.name}”? Products will become uncategorized.`)) return;
    try { await api(`/api/admin/categories/${item.id}`,{method:'DELETE'}); await onRefresh(); onNotice('Category deleted.'); }
    catch(error) { onError(error.message); }
  };

  return <section className="category-workspace">
    <header className="category-workspace-heading"><div><span className="section-kicker">CATALOG STRUCTURE</span><h2>Product categories</h2><p>Organize products into collections customers can understand and browse.</p></div><button type="button" className="button button-primary" onClick={openCreate}><Icon name="Plus"/> Create category</button></header>
    <div className="category-workspace-summary"><b>{categories.length}</b><span>{categories.length === 1 ? 'category' : 'categories'} in your catalogue</span></div>
    <div className="category-admin-grid">{categories.map(item => <article className="category-admin-card" key={item.id}>
      <div className="category-admin-card-image">{item.image_url ? <img src={resolveImageUrl(item.image_url)} alt={`${item.name} category`} loading="lazy"/> : <span><Icon name="Image"/>No category image</span>}</div>
      <div className="category-admin-card-copy"><div><h3>{item.name}</h3><small>/{item.slug}</small></div><p>{item.description || 'No category description added yet.'}</p></div>
      <div className="category-admin-card-actions"><button type="button" className="button button-outline" onClick={() => openEdit(item)}><Icon name="Pencil"/> Edit category</button><button type="button" className="icon-button category-delete-button" onClick={() => remove(item)} aria-label={`Delete ${item.name}`} title="Delete category"><Icon name="Trash2"/></button></div>
    </article>)}{!categories.length && <div className="category-empty"><Icon name="Tags"/><h3>No categories yet</h3><p>Create your first category to organize the product catalogue.</p><button type="button" className="button button-primary" onClick={openCreate}><Icon name="Plus"/> Create category</button></div>}</div>

    {modalOpen && <div className="admin-modal-backdrop category-modal-backdrop" role="presentation" onMouseDown={event => {if (event.target === event.currentTarget) closeEditor();}}><section className="admin-modal category-modal" role="dialog" aria-modal="true" aria-labelledby="category-modal-title">
      <form onSubmit={save} className="category-modal-form">
        <header className="admin-modal-header"><div><span className="admin-modal-kicker">CATALOG COLLECTION</span><h2 id="category-modal-title">{form.id ? 'Edit category' : 'Create category'}</h2><p>Give the collection a clear name, description and image.</p></div><button ref={closeRef} type="button" className="admin-modal-close" onClick={closeEditor} aria-label="Close category editor"><Icon name="X"/></button></header>
        <div className="category-modal-body">
          {localError && <div className="modal-inline-alert" role="alert"><Icon name="AlertCircle"/><span>{localError}</span><button type="button" onClick={() => setLocalError('')} aria-label="Dismiss error"><Icon name="X"/></button></div>}
          <div className="category-live-preview"><div className="category-live-image">{(previewUrl || form.image_url) ? <img src={(previewUrl || '').startsWith('blob:') ? previewUrl : resolveImageUrl(previewUrl || form.image_url)} alt="Category image preview" onError={event => {event.currentTarget.style.opacity='.2';}}/> : <span><Icon name="ImagePlus"/>Your category image preview</span>}</div><div><b>{form.name || 'Category name'}</b><p>{form.description || 'Your category description will appear here.'}</p></div></div>
          <div className="category-modal-fields"><label>Category name<input required value={form.name} onChange={event => setForm({...form,name:event.target.value,slug:form.id ? form.slug : event.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')})} placeholder="e.g. Bathroom fittings"/></label>
            <label>URL slug<input required value={form.slug} onChange={event => setForm({...form,slug:event.target.value})} placeholder="bathroom-fittings"/></label>
            <label>Description<textarea rows="3" value={form.description} onChange={event => setForm({...form,description:event.target.value})} placeholder="Briefly describe the products in this category."/></label>
            <label>Image URL<input value={form.image_url || ''} onChange={event => {setForm({...form,image_url:event.target.value});setPreviewUrl(event.target.value);}} placeholder="Paste a direct image URL"/></label>
            <label className="category-upload-button"><input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => {const file=event.target.files?.[0];if(file) uploadCategoryImage(file);event.target.value='';}} disabled={uploading}/><span><Icon name="Upload"/>{uploading ? 'Uploading image…' : 'Upload category image'}</span></label>
            <small className="category-image-hint">JPG, PNG, WEBP or AVIF · maximum 8 MB. The preview updates as soon as you select an image.</small>
          </div>
        </div>
        <footer className="admin-modal-footer"><span className="modal-save-hint">Preview the category before saving.</span><div className="modal-footer-actions"><button type="button" className="button button-outline" onClick={closeEditor} disabled={busy || uploading}>Cancel</button><button className="button button-primary" disabled={busy || uploading}>{busy ? 'Saving…' : form.id ? 'Save category' : 'Create category'} <Icon name="Check"/></button></div></footer>
      </form>
    </section></div>}
  </section>;
}

function CatalogArtworkField({asset,title,description,value,defaultUrl,uploading,onUpload,onChange}) {
  const preview = resolveImageUrl(value || defaultUrl);
  return <div className="branding-asset-field catalog-artwork-field"><b>{title}</b><small>{description}</small>
    <div className="catalog-artwork-preview"><img src={preview} alt={`${title} preview`} onError={e => {e.currentTarget.style.opacity = '.15';}}/><span>{value ? 'Custom artwork selected' : 'Built-in default artwork'}</span></div>
    <div className="catalog-artwork-actions"><label className="button button-outline upload-button"><Icon name="ImagePlus"/>{uploading === asset ? 'Uploading…' : 'Upload image'}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden disabled={!!uploading} onChange={event => {const file = event.target.files?.[0];if (file) onUpload(asset,file);event.target.value = '';}}/></label><button type="button" className="button button-quiet" onClick={() => onChange('')}>Use built-in default</button></div>
    <input value={value || ''} onChange={e => onChange(e.target.value)} placeholder="Or paste a direct image URL" aria-label={`${title} image URL`}/>
  </div>;
}
function EmailMarketing({onError,onNotice}) {
  const [subscribers,setSubscribers] = useState([]), [subject,setSubject] = useState(''), [content,setContent] = useState(''), [busy,setBusy] = useState(false), [preview,setPreview] = useState(false);
  const load = async () => {try {const result = await api('/api/admin/newsletter/subscribers');setSubscribers(result.subscribers || []);} catch(error) {onError(error.message);}};
  useEffect(() => {load();},[]);
  const broadcast = async event => {
    event.preventDefault();
    if (!confirm(`Send this campaign to ${subscribers.filter(s => s.status === 'active').length} active subscribers?`)) return;
    setBusy(true);
    try {const result = await api('/api/admin/newsletter/broadcast',{method:'POST',body:JSON.stringify({subject,html:content})});onNotice(`Campaign submitted to ${result.sent} subscribers.`);setSubject('');setContent('');}
    catch(error) {onError(error.message);} finally {setBusy(false);}
  };
  return <section className="admin-panel management-panel"><div className="management-toolbar"><div><h3>Email marketing</h3><p>Grow an opted-in audience and send product updates or collection announcements.</p></div><div className="metric-card compact"><div><p>Active subscribers</p><strong>{subscribers.filter(s => s.status === 'active').length}</strong></div></div></div>
    <form className="broadcast-form" onSubmit={broadcast}><label>Campaign subject<input required maxLength="180" value={subject} onChange={e => setSubject(e.target.value)} placeholder="New arrivals from Pastel Pro Merchants"/></label><label>Campaign message<textarea required rows="9" value={content} onChange={e => setContent(e.target.value)} placeholder="Write a helpful, honest update for your subscribers…"/></label>
      <div className="editor-actions"><button type="button" className="button button-outline" onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : 'Preview message'}</button><button className="button button-primary" disabled={busy || !subscribers.some(s => s.status === 'active')}>{busy ? 'Sending…' : 'Send to active subscribers'} <Icon name="Send"/></button></div>
      {preview && <div className="email-preview"><small>EMAIL PREVIEW</small><h3>{subject || 'Campaign subject'}</h3><p>{content || 'Your message will appear here.'}</p></div>}
    </form>
    <div className="table-wrap" role="region" aria-label="Newsletter subscribers table" tabIndex={0}><table><thead><tr><th>Email address</th><th>Signup source</th><th>Status</th><th>Joined</th></tr></thead><tbody>{subscribers.map(item => <tr key={item.id}><td>{item.email}</td><td>{item.source || 'Website'}</td><td><span className={`status-pill ${item.status === 'active' ? 'status-won' : 'status-lost'}`}>{item.status}</span></td><td>{new Date(item.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!subscribers.length && <div className="empty-state">No newsletter subscribers yet.</div>}</div>
  </section>;
}
