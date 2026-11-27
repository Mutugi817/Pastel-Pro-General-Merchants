const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

/** A branded browser-facing error page; API clients continue receiving JSON. */
export function renderErrorPage({ status = 500, title, message, requestId = '' } = {}) {
  const safeStatus = Number.isInteger(Number(status)) ? Number(status) : 500;
  const business = escapeHtml(process.env.BUSINESS_NAME || 'Pastel Pro Merchants');
  const heading = escapeHtml(title || (safeStatus === 404 ? 'We could not find that page.' : 'Something did not go as expected.'));
  const detail = escapeHtml(message || (safeStatus === 404
    ? 'The page may have moved, the link may be incorrect, or the address may no longer be available.'
    : 'Our team has been notified. Please try again, or return to the catalog and continue browsing.'));
  const reference = requestId ? `<p class="reference">Reference: ${escapeHtml(requestId)}</p>` : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#242a2f"><meta name="robots" content="noindex,nofollow">
  <title>${safeStatus} · ${business}</title>
  <style>
    :root{color-scheme:light;font-family:Inter,Manrope,Arial,sans-serif;background:#f4f1ec;color:#242a2f}
    *{box-sizing:border-box}body{margin:0;min-height:100svh;display:grid;place-items:center;padding:24px;background:radial-gradient(circle at 88% 12%,#ffe2cc 0,transparent 30%),#f4f1ec}
    main{width:min(100%,690px);padding:clamp(28px,6vw,58px);border:1px solid #e3ddd5;border-radius:24px;background:#fff;box-shadow:0 24px 80px #252b3012}
    .brand{display:flex;align-items:center;gap:12px;font-size:14px;font-weight:850;letter-spacing:-.02em}.mark{display:grid;width:42px;height:42px;place-items:center;border-radius:13px;background:#f07828;color:#fff;font-size:19px}
    .eyebrow{margin:48px 0 10px;color:#c95517;font-size:11px;font-weight:850;letter-spacing:.18em;text-transform:uppercase}
    .code{margin:0;color:#f07828;font-size:clamp(64px,13vw,108px);font-weight:900;line-height:.92;letter-spacing:-.075em}
    h1{margin:20px 0 12px;font-size:clamp(25px,5vw,38px);line-height:1.12;letter-spacing:-.045em}p{color:#69747c;font-size:15px;line-height:1.75;max-width:520px}
    .actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:28px}.button{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border-radius:999px;text-decoration:none;font-size:13px;font-weight:800}.primary{background:#f07828;color:#fff}.secondary{border:1px solid #ded9d2;color:#242a2f;background:#fff}.reference{margin-top:28px;font-size:11px;color:#90979b}
    @media(max-width:480px){main{border-radius:18px}.actions{display:grid}.button{width:100%}}
  </style>
</head>
<body><main>
  <div class="brand"><span class="mark">P</span><span>${business}</span></div>
  <p class="eyebrow">A little detour</p><p class="code">${safeStatus}</p>
  <h1>${heading}</h1><p>${detail}</p>
  <div class="actions"><a class="button primary" href="/">Return to homepage</a><a class="button secondary" href="/products">Browse products</a></div>
  ${reference}
</main></body></html>`;
}

export function requestWantsHtml(request) {
  const accept = String(request.headers.accept || '');
  return accept.includes('text/html') && !accept.includes('application/json');
}
