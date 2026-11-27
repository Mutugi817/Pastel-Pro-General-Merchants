import { Route, Routes } from 'react-router-dom';
import Storefront from './pages/Storefront.jsx';
import ProductsPage from './pages/Products.jsx';
import ProductDetail from './pages/ProductDetail.jsx';
import Admin from './pages/Admin.jsx';
import { Header, Footer } from './components/Shell.jsx';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { track } from './lib/api.js';
import { CatalogAssistant, PrivacyConsent, TimedSubscribePrompt } from './components/MarketingOverlays.jsx';
import { AppErrorBoundary, ErrorPage } from './pages/ErrorPages.jsx';

/** Route table keeps public pages and every administration section addressable. */
function PublicLayout() {
  return <><Header/><Routes><Route path="/" element={<Storefront/>}/><Route path="/products" element={<ProductsPage/>}/><Route path="/products/:slug" element={<ProductDetail/>}/><Route path="*" element={<ErrorPage status={404}/>}/></Routes><Footer/><CatalogAssistant/><PrivacyConsent/><TimedSubscribePrompt/></>;
}

function Telemetry() {
  const location = useLocation();
  useEffect(() => {
    if (!location.pathname.startsWith('/admin')) track('page_view', { metadata: { title: document.title } });
    const started = Date.now();
    const onClick = (event) => {
      if (location.pathname.startsWith('/admin')) return;
      const target = event.target.closest('a,button');
      if (!target) return;
      const label = (target.getAttribute('aria-label') || target.innerText || target.getAttribute('href') || target.tagName).trim().slice(0, 120);
      track('cta_click', { metadata: { label, href: target.getAttribute('href') || '', page: location.pathname } });
    };
    document.addEventListener('click', onClick, true);
    return () => { document.removeEventListener('click', onClick, true); if (!location.pathname.startsWith('/admin')) track('time_on_page', { metadata: { seconds: Math.max(0, Math.round((Date.now() - started) / 1000)), page: location.pathname } }); };
  }, [location.pathname]);
  useEffect(() => {
    const onError = (event) => track('client_error', { metadata: { message: String(event.message || 'Runtime error').slice(0, 300), source: event.filename || '', line: event.lineno || 0 } });
    const onRejection = (event) => track('client_error', { metadata: { message: String(event.reason?.message || event.reason || 'Unhandled promise rejection').slice(0, 300) } });
    const onScroll = () => {
      const denominator = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const depth = Math.min(100, Math.round((window.scrollY / denominator) * 100));
      if (location.pathname.startsWith('/admin')) return;
      for (const threshold of [25, 50, 75, 100]) {
        const key = `ppm_scroll_${location.pathname}_${threshold}`;
        if (depth >= threshold && !sessionStorage.getItem(key)) { sessionStorage.setItem(key, '1'); track('scroll_depth', { metadata: { depth: threshold } }); }
      }
    };
    window.addEventListener('error', onError); window.addEventListener('unhandledrejection', onRejection); window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection); window.removeEventListener('scroll', onScroll); };
  }, [location.pathname]);
  return null;
}

export default function App() {
  return <AppErrorBoundary><Telemetry/><Routes><Route path="/admin/*" element={<Admin/>}/><Route path="/*" element={<PublicLayout/>}/><Route path="*" element={<ErrorPage status={404}/>}/></Routes></AppErrorBoundary>;
}
