CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(140) NOT NULL,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'admin' CHECK (role IN ('owner','admin','editor')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE categories (
  id BIGSERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  slug VARCHAR(120) NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE products (
  id BIGSERIAL PRIMARY KEY,
  category_id BIGINT REFERENCES categories(id) ON DELETE SET NULL,
  name VARCHAR(180) NOT NULL,
  slug VARCHAR(200) NOT NULL UNIQUE,
  sku VARCHAR(80) UNIQUE,
  short_description VARCHAR(300) NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  seo_title VARCHAR(180) NOT NULL DEFAULT '',
  seo_description VARCHAR(320) NOT NULL DEFAULT '',
  alt_text VARCHAR(240) NOT NULL DEFAULT '',
  image_url TEXT,
  gallery JSONB NOT NULL DEFAULT '[]'::jsonb,
  specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
  tags TEXT[] NOT NULL DEFAULT '{}',
  price NUMERIC(12,2),
  currency CHAR(3) NOT NULL DEFAULT 'KES',
  availability VARCHAR(30) NOT NULL DEFAULT 'available' CHECK (availability IN ('available','limited','on_request','unavailable')),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  view_count BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX products_category_idx ON products(category_id);
CREATE INDEX products_published_idx ON products(is_published, is_featured);
CREATE INDEX products_created_idx ON products(created_at DESC);

CREATE TABLE business_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  business_name VARCHAR(180) NOT NULL,
  tagline VARCHAR(240) NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  phone VARCHAR(50) NOT NULL DEFAULT '',
  whatsapp VARCHAR(50) NOT NULL DEFAULT '',
  email VARCHAR(190) NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  introduction TEXT NOT NULL DEFAULT '',
  mission TEXT NOT NULL DEFAULT '',
  cover_title VARCHAR(220) NOT NULL DEFAULT 'Build Better. Live Smarter.',
  cover_subtitle TEXT NOT NULL DEFAULT '',
  hero_image TEXT NOT NULL DEFAULT '',
  catalog_cover_image TEXT NOT NULL DEFAULT '/uploads/branding/pastel-pro-catalog-cover.png',
  catalog_intro_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2016/11/23/00/56/bathroom-1851566_1280.jpg',
  catalog_category_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2023/11/07/13/57/faucet-8372443_1280.jpg',
  catalog_closing_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2018/04/24/07/15/bathroom-3346387_1280.jpg',
  max_product_images SMALLINT NOT NULL DEFAULT 5 CHECK (max_product_images BETWEEN 1 AND 20),
  ai_assistance_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  show_prices BOOLEAN NOT NULL DEFAULT FALSE,
  currency CHAR(3) NOT NULL DEFAULT 'KES',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE inquiries (
  id BIGSERIAL PRIMARY KEY,
  reference VARCHAR(30) NOT NULL UNIQUE,
  customer_name VARCHAR(160) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  email VARCHAR(190),
  company VARCHAR(180),
  message TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','quoted','won','lost','spam')),
  internal_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX inquiries_status_created_idx ON inquiries(status, created_at DESC);

CREATE TABLE analytics_events (
  id BIGSERIAL PRIMARY KEY,
  visitor_id VARCHAR(100),
  session_id VARCHAR(100),
  event_name VARCHAR(80) NOT NULL,
  product_id BIGINT REFERENCES products(id) ON DELETE SET NULL,
  category_id BIGINT REFERENCES categories(id) ON DELETE SET NULL,
  page_path TEXT,
  source VARCHAR(160),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX analytics_events_created_idx ON analytics_events(created_at DESC);
CREATE INDEX analytics_events_name_idx ON analytics_events(event_name);

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
  action VARCHAR(100) NOT NULL,
  entity_type VARCHAR(80),
  entity_id VARCHAR(80),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Product variants keep size, finish, colour and pack options independently manageable.
CREATE TABLE product_variants (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name VARCHAR(140) NOT NULL,
  sku VARCHAR(80),
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  price NUMERIC(12,2),
  stock_label VARCHAR(80) NOT NULL DEFAULT 'Enquire for availability',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(product_id, sku)
);
CREATE INDEX product_variants_product_idx ON product_variants(product_id);

-- Newsletter records are only created after an explicit visitor opt-in.
CREATE TABLE newsletter_subscribers (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  source VARCHAR(80) NOT NULL DEFAULT 'website',
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','unsubscribed')),
  consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unsubscribe_token UUID NOT NULL DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX newsletter_status_created_idx ON newsletter_subscribers(status, created_at DESC);

CREATE TABLE email_campaigns (
  id BIGSERIAL PRIMARY KEY,
  subject VARCHAR(180) NOT NULL,
  body_html TEXT NOT NULL,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  provider_id TEXT,
  created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE business_settings
  ADD COLUMN IF NOT EXISTS service_area TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS opening_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS facebook_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS instagram_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tiktok_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS catalog_intro TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS catalog_closing TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS return_policy TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS delivery_information TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS trust_points JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE business_settings
  ADD COLUMN IF NOT EXISTS logo_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS favicon_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS footer_description TEXT NOT NULL DEFAULT '';

-- The first ordered gallery image is the canonical product-card and PDF image.
UPDATE products
   SET image_url = gallery->>0
 WHERE jsonb_typeof(gallery) = 'array'
   AND CASE WHEN jsonb_typeof(gallery) = 'array' THEN jsonb_array_length(gallery) > 0 ELSE FALSE END
   AND COALESCE(gallery->>0, '') <> '';

-- Advanced, fully configurable catalog business-information sections.
ALTER TABLE business_settings
  ADD COLUMN IF NOT EXISTS order_process TEXT NOT NULL DEFAULT 'Browse the catalog, note the product names or PPM codes you are interested in, then contact our team. We will help confirm the details and the next steps for your enquiry.',
  ADD COLUMN IF NOT EXISTS payment_information TEXT NOT NULL DEFAULT 'Payment methods and payment instructions are confirmed directly by the business when an order is agreed. Please verify payment details with an authorized representative before sending money.',
  ADD COLUMN IF NOT EXISTS warranty_information TEXT NOT NULL DEFAULT 'Where a manufacturer or supplier warranty applies, its coverage and conditions should be confirmed for the specific product before purchase. Keep any relevant proof of purchase.',
  ADD COLUMN IF NOT EXISTS installation_information TEXT NOT NULL DEFAULT 'Installation requirements vary by product. Confirm dimensions, connections, compatibility and any specialist installation needs with a qualified professional before fitting.',
  ADD COLUMN IF NOT EXISTS bulk_order_information TEXT NOT NULL DEFAULT 'Contractors, plumbers, property teams and customers sourcing multiple items are welcome to enquire about quantities, product combinations and current supply arrangements.',
  ADD COLUMN IF NOT EXISTS availability_information TEXT NOT NULL DEFAULT 'Product availability may change. Please contact the team to confirm the current status, available variations and quantities before making arrangements.',
  ADD COLUMN IF NOT EXISTS customer_support_information TEXT NOT NULL DEFAULT 'For product questions, specifications or assistance with an enquiry, contact the business using the details on the final page. Please include the relevant product name or PPM code.',
  ADD COLUMN IF NOT EXISTS catalog_show_order_process BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_delivery BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_service_area BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_payment BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_availability BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_warranty BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_installation BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_returns BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_bulk_orders BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_customer_support BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS catalog_show_trust_points BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE business_settings
SET delivery_information = COALESCE(NULLIF(BTRIM(delivery_information), ''),
      'Contact our team to discuss delivery or collection arrangements. Availability, timing and any applicable charges are confirmed for your location and order before you proceed.'),
    service_area = COALESCE(NULLIF(BTRIM(service_area), ''),
      'Please share your location when making an enquiry so the team can confirm whether the requested service or delivery arrangement is available in your area.'),
    return_policy = COALESCE(NULLIF(BTRIM(return_policy), ''),
      'Please contact the business before returning or exchanging an item. The applicable product-condition, proof-of-purchase and supplier requirements will be confirmed for your order.')
WHERE id=1;


ALTER TABLE business_settings
  ALTER COLUMN delivery_information SET DEFAULT 'Contact our team to discuss delivery or collection arrangements. Availability, timing and any applicable charges are confirmed for your location and order before you proceed.',
  ALTER COLUMN return_policy SET DEFAULT 'Please contact the business before returning or exchanging an item. The applicable product-condition, proof-of-purchase and supplier requirements will be confirmed for your order.',
  ALTER COLUMN service_area SET DEFAULT 'Please share your location when making an enquiry so the team can confirm whether the requested service or delivery arrangement is available in your area.';
