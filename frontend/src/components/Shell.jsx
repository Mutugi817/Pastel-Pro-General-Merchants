import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowDownToLine, ArrowRight, Check, House, Mail, MapPin, Menu, Moon, Phone, Sun, X } from 'lucide-react';
import { BrandIcon, WhatsAppIcon } from './BrandIcons.jsx';
import { track } from '../lib/api.js';
import { resolveImageUrl } from '../lib/product-images.js';

function useBusinessSettings(initial = {}) {
  const [settings, setSettings] = useState(initial);
  useEffect(() => { fetch('/api/settings').then((response) => response.ok ? response.json() : null).then((data) => { if (data?.settings) setSettings(data.settings); }).catch(() => {}); }, []);
  return settings;
}

export function Brand({ light = false, logoUrl = '', businessName = 'Pastel Pro Merchants' }) {
  const resolvedLogo = resolveImageUrl(logoUrl);
  if (resolvedLogo) {
    return (
      <Link
        to="/"
        className={`brand-lockup has-custom-brand-logo ${light ? 'text-white' : ''}`}
        aria-label={`${businessName} home`}
        title={businessName}
      >
        <span className={`brand-logo-frame ${light ? 'on-dark-surface' : ''}`}>
          <img className="brand-lockup-image" src={resolvedLogo} alt={`${businessName} logo`} />
        </span>
      </Link>
    );
  }

  return (
    <Link to="/" className={`brand-lockup ${light ? 'text-white' : ''}`} aria-label={`${businessName} home`}>
      <span className="brand-mark"><House size={24}/></span>
      <span>{businessName}</span>
    </Link>
  );
}

export function Header({ settings: suppliedSettings = {} }) {
  const settings = useBusinessSettings(suppliedSettings);
  const [menuOpen, setMenuOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem('ppm_theme') === 'dark');
  const location = useLocation();
  const panelRef = useRef(null);
  useEffect(() => { document.documentElement.classList.toggle('dark', dark); localStorage.setItem('ppm_theme', dark ? 'dark' : 'light'); }, [dark]);
  useEffect(() => {
    if (settings.business_name) document.title = `${settings.business_name} — ${settings.tagline || 'Hardware & Plumbing Solutions'}`;
    if (settings.favicon_url) { let icon = document.querySelector('link[rel=\"icon\"]'); if (!icon) { icon = document.createElement('link'); icon.rel = 'icon'; document.head.appendChild(icon); } icon.href = resolveImageUrl(settings.favicon_url); }
  }, [settings.business_name, settings.tagline, settings.favicon_url]);
  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => { if (event.key === 'Escape') setMenuOpen(false); };
    const closeOnScroll = () => setMenuOpen(false);
    window.addEventListener('keydown', closeOnEscape); window.addEventListener('scroll', closeOnScroll, { passive: true });
    return () => { window.removeEventListener('keydown', closeOnEscape); window.removeEventListener('scroll', closeOnScroll); };
  }, [menuOpen]);
  const closeMenu = () => setMenuOpen(false);
  return <>
    <header className="site-header"><div className="container-wide site-header-inner"><Brand logoUrl={settings.logo_url} businessName={settings.business_name || 'Pastel Pro Merchants'}/>
      <nav className="desktop-nav" aria-label="Main navigation"><NavLink to="/" end>Home</NavLink><NavLink to="/products">Products</NavLink><a href="/#collections">Collections</a><a href="/#about">Our story</a><a href="/#contact">Contact</a></nav>
      <div className="header-actions"><button className="theme-toggle" aria-label="Toggle colour theme" onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>}</button><a className="button button-primary header-download" href="/api/catalog/download?format=pdf" onClick={() => track('catalog_download')}><ArrowDownToLine size={17}/> <span>Get catalog</span></a><button className="mobile-menu-trigger" aria-label="Open navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={24}/></button></div>
    </div></header>
    <div className={`mobile-nav-backdrop ${menuOpen ? 'is-open' : ''}`} onClick={closeMenu} aria-hidden={!menuOpen}/>
    <aside ref={panelRef} className={`mobile-nav-panel ${menuOpen ? 'is-open' : ''}`} aria-hidden={!menuOpen} aria-label="Mobile navigation">
      <div className="mobile-nav-head"><Brand logoUrl={settings.logo_url} businessName={settings.business_name || 'Pastel Pro Merchants'}/><button className="icon-button" onClick={closeMenu} aria-label="Close navigation"><X size={23}/></button></div>
      <div className="mobile-nav-content"><p className="mobile-nav-kicker">EXPLORE PASTEL PRO</p><NavLink to="/" end onClick={closeMenu}>Home <ArrowRight size={18}/></NavLink><NavLink to="/products" onClick={closeMenu}>All products <ArrowRight size={18}/></NavLink><a href="/#collections" onClick={closeMenu}>Collections <ArrowRight size={18}/></a><a href="/#about" onClick={closeMenu}>Our story <ArrowRight size={18}/></a><a href="/#contact" onClick={closeMenu}>Contact <ArrowRight size={18}/></a><a href="/api/catalog/download?format=pdf" onClick={() => { closeMenu(); track('catalog_download'); }}>Download catalog <ArrowDownToLine size={18}/></a></div>
      <div className="mobile-nav-bottom"><p>Need help finding the right product?</p><a className="button button-primary" href={`https://wa.me/${(settings.whatsapp || '').replace(/\D/g, '')}`} onClick={closeMenu}><WhatsAppIcon size={18}/> Chat with our team</a><button className="mobile-theme-button" onClick={() => setDark(!dark)}>{dark ? <Sun size={17}/> : <Moon size={17}/>} Switch to {dark ? 'light' : 'dark'} mode</button></div>
    </aside>
  </>;
}

export function Footer({ settings: suppliedSettings = {} }) {
  const settings = useBusinessSettings(suppliedSettings);
  const phone = settings.phone || '';
  const whatsapp = (settings.whatsapp || '').replace(/\D/g, '');
  const openingHours = settings.opening_hours && typeof settings.opening_hours === 'object' ? Object.entries(settings.opening_hours) : [];
  // Social networks use their actual brand marks rather than generic interface icons.
  const socialLinks = [
    { url: settings.facebook_url, label: 'Facebook', brand: 'facebook' },
    { url: settings.instagram_url, label: 'Instagram', brand: 'instagram' },
    { url: settings.tiktok_url, label: 'TikTok', brand: 'tiktok' }
  ].filter((item) => Boolean(item.url));
  return <footer id="contact" className="site-footer"><div className="container-wide footer-main"><div className="footer-brand-column"><Brand light logoUrl={settings.logo_url} businessName={settings.business_name || 'Pastel Pro Merchants'}/><p>{settings.footer_description || settings.introduction || 'Thoughtfully selected hardware and plumbing essentials for projects that deserve dependable details.'}</p><div className="footer-promise"><span><Check size={15}/> Product guidance</span><span><Check size={15}/> Helpful support</span></div><div className="footer-socials">{socialLinks.map(({url,label,brand})=><a key={label} href={url} target="_blank" rel="noreferrer" aria-label={label} title={label}><BrandIcon brand={brand} size={17}/></a>)}</div></div><div className="footer-column"><h3>Explore</h3><Link to="/products">All products</Link><a href="/#about">About Pastel Pro</a><a href="/api/catalog/download?format=pdf">Download catalog</a></div><div className="footer-column"><h3>Get in touch</h3><p><MapPin size={16}/>{settings.location || 'Contact us for our location'}</p>{phone ? <a href={`tel:${phone.replace(/[^+\d]/g, '')}`}><Phone size={16}/>{phone}</a> : <p><Phone size={16}/>Business contact details coming soon</p>}{settings.email && <a href={`mailto:${settings.email}`}><Mail size={16}/>{settings.email}</a>}{whatsapp && <a href={`https://wa.me/${whatsapp}`} className="footer-whatsapp-link"><WhatsAppIcon size={17}/>WhatsApp us</a>}{openingHours.length>0&&<div className="footer-hours"><b>Opening hours</b>{openingHours.map(([day,hours])=><p key={day}>{day}: {String(hours)}</p>)}</div>}</div><div className="footer-newsletter"><h3>Stay in the loop</h3><p>Get product highlights and useful updates from our team.</p><NewsletterForm/></div></div>
    <div className="footer-bottom container-wide"><p>© {new Date().getFullYear()} {settings.business_name || 'Pastel Pro Merchants'}. All rights reserved.</p><p className="faith-line">In God we trust 🙏</p><p className="developer-credit">Built with love by <b>Brian Mutugi</b> · <a href="tel:015793480">Contact developer · 015 793 480</a></p></div></footer>;
}

function NewsletterForm() {
  const [email, setEmail] = useState(''); const [consent, setConsent] = useState(false); const [done, setDone] = useState(false); const [busy, setBusy] = useState(false);
  const submit = async (event) => { event.preventDefault(); setBusy(true); try { const response = await fetch('/api/newsletter/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, source: 'footer', consent }) }); if (!response.ok) throw new Error('Subscription failed'); setDone(true); localStorage.setItem('ppm_newsletter_subscribed', '1'); setEmail(''); } catch { setDone(false); } finally { setBusy(false); } };
  if (done) return <p className="newsletter-success"><Check size={16}/> You're on the list. Thank you!</p>;
  return <form className="newsletter-form" onSubmit={submit}><input type="email" required placeholder="Your email address" value={email} onChange={(event) => setEmail(event.target.value)}/><label className="newsletter-consent"><input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)}/> I agree to receive email updates.</label><button disabled={busy} aria-label="Subscribe to newsletter"><ArrowRight size={18}/></button></form>;
}
