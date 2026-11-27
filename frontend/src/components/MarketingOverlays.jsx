import { useEffect, useState } from 'react';
import { Bot, Check, MessageCircle, Send, ShieldCheck, X } from 'lucide-react';
import { track } from '../lib/api.js';

/** Consent choices are explicit and stored locally; analytics remains first-party. */
export function PrivacyConsent() {
  const [visible, setVisible] = useState(() => !localStorage.getItem('ppm_privacy_choice'));
  const choose = (choice) => { localStorage.setItem('ppm_privacy_choice', choice); setVisible(false); track('privacy_consent', { metadata: { choice } }); };
  if (!visible) return null;
  return <aside className="privacy-banner" role="dialog" aria-label="Privacy preferences"><div className="privacy-icon"><ShieldCheck size={20}/></div><div><b>Your privacy matters</b><p>We use essential storage and privacy-conscious analytics to understand how visitors use this catalog. You can choose whether to allow analytics.</p></div><div className="privacy-actions"><button className="button button-outline" onClick={() => choose('essential_only')}>Essential only</button><button className="button button-primary" onClick={() => choose('accepted')}>Accept</button></div><button className="privacy-close" aria-label="Close privacy notice" onClick={() => choose('essential_only')}><X size={17}/></button></aside>;
}

/** A single optional newsletter prompt after a visitor has had time to explore. */
export function TimedSubscribePrompt() {
  const [open, setOpen] = useState(false); const [email, setEmail] = useState(''); const [consent, setConsent] = useState(false); const [done, setDone] = useState(false);
  useEffect(() => {
    if (sessionStorage.getItem('ppm_subscribe_dismissed') || localStorage.getItem('ppm_newsletter_subscribed')) return undefined;
    let remaining = 90000;
    let startedAt = 0;
    let timer;
    const start = () => {
      if (document.visibilityState !== 'visible' || remaining <= 0) return;
      startedAt = Date.now();
      timer = window.setTimeout(() => setOpen(true), remaining);
    };
    const pause = () => {
      if (timer) window.clearTimeout(timer);
      if (startedAt) remaining = Math.max(0, remaining - (Date.now() - startedAt));
      startedAt = 0;
    };
    const onVisibility = () => { if (document.visibilityState === 'visible') start(); else pause(); };
    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => { pause(); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);
  const close = () => { setOpen(false); sessionStorage.setItem('ppm_subscribe_dismissed', '1'); };
  const submit = async (event) => { event.preventDefault(); try { const response = await fetch('/api/newsletter/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, source: 'timed_prompt', consent }) }); if (!response.ok) throw new Error(); setDone(true); localStorage.setItem('ppm_newsletter_subscribed', '1'); track('newsletter_subscribe'); } catch { /* The visitor can retry without losing the form. */ } };
  if (!open) return null;
  return <div className="subscribe-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><section className="subscribe-modal" role="dialog" aria-modal="true" aria-label="Subscribe to updates"><button className="subscribe-close" onClick={close} aria-label="Close subscription prompt"><X size={20}/></button><span className="subscribe-kicker">A LITTLE INSPIRATION, OCCASIONALLY</span><h2>Good choices start with good ideas.</h2><p>Subscribe for product highlights, practical tips and updates from Pastel Pro Merchants.</p>{done ? <p className="newsletter-success"><Check size={17}/> Thank you for subscribing.</p> : <form onSubmit={submit}><input type="email" required placeholder="Enter your email address" value={email} onChange={(event) => setEmail(event.target.value)}/><label className="newsletter-consent"><input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)}/> I agree to receive occasional email updates.</label><button className="button button-primary">Subscribe</button></form>}<button className="subscribe-skip" onClick={close}>No thanks, maybe later</button></section></div>;
}

/** Lightweight public AI helper; server owns the provider key and rate limits. */
export function CatalogAssistant() {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => { fetch('/api/settings').then((response) => response.ok ? response.json() : null).then((data) => { if (data?.settings?.ai_assistance_enabled === false) setEnabled(false); }).catch(() => {}); }, []);
  const [open, setOpen] = useState(false); const [question, setQuestion] = useState(''); const [messages, setMessages] = useState([{ role: 'assistant', content: 'Hello! I can help you explore our hardware and plumbing collection. What are you working on?' }]); const [busy, setBusy] = useState(false);
  const send = async (event) => { event.preventDefault(); const text = question.trim(); if (!text || busy) return; setMessages((items) => [...items, { role: 'user', content: text }]); setQuestion(''); setBusy(true); try { const response = await fetch('/api/ai/catalog-chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Assistant unavailable'); setMessages((items) => [...items, { role: 'assistant', content: data.reply }]); } catch (error) { setMessages((items) => [...items, { role: 'assistant', content: error.message || 'Please contact our team for help.' }]); } finally { setBusy(false); } };
  if (!enabled) return null;
  return <><button className="catalog-ai-launcher" onClick={() => { if (!open) track('ai_chat_open'); setOpen(!open); }} aria-label="Chat with catalog assistant">{open ? <X size={23}/> : <Bot size={23}/>}<span>Ask us</span></button>{open && <section className="catalog-ai-panel" aria-label="Catalog assistant"><header><div><Bot size={19}/><span><b>Product guide</b><small>AI-assisted catalog help</small></span></div><button onClick={() => setOpen(false)} aria-label="Close assistant"><X size={19}/></button></header><div className="catalog-ai-messages">{messages.map((message, index) => <p key={index} className={`chat-bubble ${message.role}`}>{message.content}</p>)}{busy && <p className="chat-bubble assistant">Thinking…</p>}</div><form onSubmit={send}><input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about a product…"/><button disabled={busy || !question.trim()} aria-label="Send message"><Send size={17}/></button></form><small className="chat-disclaimer">AI suggestions may be incomplete. Confirm product details with our team.</small></section>}</>;
}
