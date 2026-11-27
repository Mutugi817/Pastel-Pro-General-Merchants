/** First-party behavioral analytics with visitor consent and aggregate reporting. */
export default async function analyticsRoutes(app) {
  app.post('/api/events', async (request, reply) => {
    const { event, visitorId, sessionId, productId, pagePath, source, metadata = {} } = request.body || {};
    const allowed = new Set(['page_view','product_view','product_click','search','empty_search','whatsapp_click','catalog_download','share','category_filter','scroll_depth','client_error','newsletter_subscribe','privacy_consent','cta_click','time_on_page','ai_chat_open']);
    if (!allowed.has(event)) return reply.code(400).send({ error: 'Unsupported event.' });
    if (event === 'scroll_depth' && ![25, 50, 75, 100].includes(Number(metadata?.depth))) return reply.code(400).send({ error: 'Unsupported scroll-depth milestone.' });
    if (productId != null && (!Number.isSafeInteger(Number(productId)) || Number(productId) < 1)) return reply.code(400).send({ error: 'Invalid product reference.' });
    const serializedMetadata = metadata && typeof metadata === 'object' && !Array.isArray(metadata) ? JSON.stringify(metadata) : '{}';
    const redactedMetadata = serializedMetadata.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]').replace(/\+?\d[\d\s().-]{7,}\d/g, '[redacted-phone]');
    const safeMetadata = redactedMetadata.length <= 4000 ? redactedMetadata : '{}';
    await app.pg.query(`INSERT INTO analytics_events(visitor_id,session_id,event_name,product_id,page_path,source,metadata) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)`, [String(visitorId || '').slice(0,100), String(sessionId || '').slice(0,100), event, productId || null, String(pagePath || '').slice(0,300), String(source || '').slice(0,160), safeMetadata]);
    return reply.code(202).send({ accepted: true });
  });

  app.get('/api/admin/analytics', { preHandler: [app.authenticate] }, async (request) => {
    const days = Math.min(Math.max(Number(request.query.days) || 30, 7), 90);
    const interval = `${days} days`;
    const [totals, trend, events, topProducts, sources, errors, subscribers, topSearches, scrollDepth] = await Promise.all([
      app.pg.query(`SELECT COUNT(*) FILTER(WHERE event_name='page_view')::int AS visits,COUNT(DISTINCT visitor_id)::int AS visitors,COUNT(DISTINCT session_id)::int AS sessions,COUNT(*) FILTER(WHERE event_name='product_view')::int AS product_views,COUNT(*) FILTER(WHERE event_name='whatsapp_click')::int AS whatsapp_clicks,COUNT(*) FILTER(WHERE event_name='search')::int AS searches,COUNT(*) FILTER(WHERE event_name='client_error')::int AS client_errors,COUNT(*) FILTER(WHERE event_name='scroll_depth')::int AS scroll_events FROM analytics_events WHERE created_at>=NOW()-$1::interval`, [interval]),
      app.pg.query(`SELECT TO_CHAR(day,'Mon DD') AS label,COALESCE(count,0)::int AS visits FROM generate_series(CURRENT_DATE-$1::int+1,CURRENT_DATE,INTERVAL '1 day') day LEFT JOIN (SELECT DATE(created_at) d,COUNT(*) count FROM analytics_events WHERE event_name='page_view' AND created_at>=CURRENT_DATE-$1::int+1 GROUP BY 1) x ON x.d=DATE(day) ORDER BY day`, [days]),
      app.pg.query(`SELECT event_name,COUNT(*)::int AS total FROM analytics_events WHERE created_at>=NOW()-$1::interval GROUP BY event_name ORDER BY total DESC`, [interval]),
      app.pg.query(`SELECT p.id,p.name,COUNT(e.id)::int AS views FROM products p LEFT JOIN analytics_events e ON e.product_id=p.id AND e.event_name IN ('product_view','product_click') AND e.created_at>=NOW()-$1::interval WHERE p.is_published=TRUE GROUP BY p.id ORDER BY views DESC LIMIT 8`, [interval]),
      app.pg.query(`SELECT COALESCE(NULLIF(source,''),'Direct / unknown') AS source,COUNT(*)::int AS visits FROM analytics_events WHERE event_name='page_view' AND created_at>=NOW()-$1::interval GROUP BY 1 ORDER BY visits DESC LIMIT 8`, [interval]),
      app.pg.query(`SELECT metadata->>'message' AS message,COUNT(*)::int AS occurrences,MAX(created_at) AS last_seen FROM analytics_events WHERE event_name='client_error' AND created_at>=NOW()-$1::interval GROUP BY 1 ORDER BY occurrences DESC LIMIT 10`, [interval]),
      app.pg.query(`SELECT COUNT(*) FILTER(WHERE status='active')::int AS active,COUNT(*) FILTER(WHERE status='unsubscribed')::int AS unsubscribed FROM newsletter_subscribers`),
      app.pg.query(`SELECT LEFT(metadata->>'query',80) AS term,COUNT(*)::int AS searches FROM analytics_events WHERE event_name='search' AND COALESCE(metadata->>'query','')<>'' AND created_at>=NOW()-$1::interval GROUP BY 1 ORDER BY searches DESC LIMIT 8`, [interval]),
      app.pg.query(`SELECT (metadata->>'depth')::int AS depth,COUNT(*)::int AS visitors FROM analytics_events WHERE event_name='scroll_depth' AND created_at>=NOW()-$1::interval GROUP BY (metadata->>'depth')::int ORDER BY depth`, [interval])
    ]);
    const inquiries = await app.pg.query(`SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE status='new')::int AS new,COUNT(*) FILTER(WHERE status='won')::int AS won FROM inquiries WHERE created_at>=NOW()-$1::interval`, [interval]);
    return { periodDays: days, totals: totals.rows[0], trend: trend.rows, events: events.rows, topProducts: topProducts.rows, sources: sources.rows, errors: errors.rows, subscribers: subscribers.rows[0], topSearches: topSearches.rows, scrollDepth: scrollDepth.rows, inquiries: inquiries.rows[0] };
  });
}
