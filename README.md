# Pastel Pro Merchants v5.9.8

A premium, single-business digital catalog and marketing application for Pastel Pro Merchants. This is **not a SaaS or multi-tenant platform**. It is one configurable business workspace with a public product-marketing site and a protected administration area.

## Technology stack

| Area | Package | Version |
|---|---|---:|
| Runtime | Node.js | 22.12+ |
| Frontend | React / React DOM | 19.3.1 |
| Routing | React Router DOM | 7.18.5 |
| Build | Vite / React plugin | 8.3.8 / 6.3.0 |
| Styling | Tailwind CSS / Vite plugin | 4.3.5 |
| Interface icons | Lucide React | 1.72.0 |
| Social brand icons | Simple Icons | 16.37.0 |
| Analytics charts | Chart.js | 4.6.1 |
| Backend | Fastify | 5.12.8 |
| Security | @fastify/helmet | 13.2.0 |
| Database | PostgreSQL client (`pg`) | 8.23.1 |
| PDF generation | PDFKit | 0.20.2 |
| AI | Groq-compatible chat/vision API | Configurable |
| Image processing | Sharp | 0.35.5 |
| Email delivery | Nodemailer SMTP | 10.5.0 |
| Cloudinary image provider | Cloudinary Node.js SDK | 2.11.0 |

The versions above are pinned exactly rather than using floating `latest` tags. The shared BrandIcons component supplies recognizable Facebook, Instagram, TikTok and WhatsApp marks for social controls, using their established brand colours. Fastify 5 is paired with Fastify 5-compatible plugin majors. The app uses `chart.js/auto` directly and does not depend on `react-chartjs-2` or Chart.js internal `dist` paths.

## Design reference

The approved visual direction is included at [`docs/design-reference.png`](docs/design-reference.png). The live React interface uses its premium hardware-and-plumbing direction, with graphite, warm white, metal neutrals and orange accents.

## What is included

### Public marketing catalog

- Premium hardware and plumbing storefront with graphite, warm-white, metal-neutral and orange brand styling.
- Responsive navigation with a right-side animated mobile drawer, blurred backdrop, outside-click close, Escape close and scroll close.
- Dedicated `/products` collection page with searchable products, category filters and sorting.
- Dedicated `/products/:slug` product detail pages with image gallery, product specifications, native sharing and WhatsApp sharing.
- Product cards with saved products, share, details and enquiry actions. No “Buy now” wording or fake checkout flow.
- Product prices remain hidden unless the admin enables public price display.
- Runtime PDF catalog download at `/api/catalog/download?format=pdf`. The PDF has configurable cover and closing artwork, a category directory with each category’s image, continuous-flow product profiles, and clickable website/category/WhatsApp/product links. The former About and commitment pages are not included.
- Public AI catalog assistant (requires Groq configuration).
- Newsletter signup with explicit consent, 90-second optional subscribe prompt and unsubscribe support.
- Privacy choice banner. First-party visitor analytics are not recorded until the visitor accepts analytics; essential-only visitors are not tracked.
- Footer contact details are loaded from the configurable business profile. The footer includes the requested developer credit and faith statement.

### Administration

The admin workspace is directly accessible at `/admin`. Its sections have their own addressable routes:

- `/admin` — overview and analytics.
- `/admin/products` — create, edit, publish, unpublish and delete products; image uploads; variants; CSV import; create a social-media PNG poster for any product.
- `/admin/categories` — add, edit and delete categories.
- `/admin/inquiries` — review enquiries and update their pipeline status.
- `/admin/marketing` — view subscribers and send email broadcasts.
- `/admin/settings` — configure business identity, content, contacts, policies, social links, prices, homepage artwork, PDF cover and closing artwork, detailed catalog information sections, visibility switches and product-image limits.
- `/admin/ai` — AI business-growth assistant.

Product uploads accept JPG, PNG, WebP and AVIF with server-side file-signature checks. When `IMAGE_PROVIDER=cloudinary` and `CLOUDINARY_BACKGROUND_REMOVAL=true`, product photos are stored using a dedicated transparent PNG derivative. Uploads fail visibly instead of silently keeping the original opaque photo if Cloudinary background removal is unavailable. Business logos, catalog covers, category scenes and hero backgrounds retain their original backgrounds. Existing Cloudinary product images are requested with a background-removal transformation in storefront cards, product details, thumbnails and social posters; re-upload older assets if Cloudinary Background Removal is not enabled for the account. The first image in the saved gallery is the canonical product-card and PDF product image; subsequent images appear in the product detail gallery. Failed product images show an explicit placeholder rather than being silently replaced with an unrelated stock photo. Uploaded assets use the provider selected by `IMAGE_PROVIDER`: Cloudflare Images, Cloudinary, legacy Cloudflare R2 or local `uploads/` storage. With `auto`, the selection order is Cloudflare Images → Cloudinary → R2 → local. The maximum image count per product is configurable from 1 to 20 (default 5); each image is limited to 8 MB. AI analyzes uploaded image groups in safe batches because the configured Groq vision model accepts up to three images per request. The AI output remains an editable draft and never publishes automatically.

### Environment configuration

Start from the single root `.env.example` file and copy it to `.env`. Do not merge old `.env` blocks into it. Keep one `DATABASE_URL`, one `PORT`, one `JWT_SECRET`, one `IMAGE_PROVIDER`, and one copy of each provider credential. The PostgreSQL URL must be plain dotenv text such as `postgresql://postgres:YOUR_PASSWORD@localhost:5432/pastel_pro_merchants` (no Markdown link syntax, no `*#` comments and no backslash before `://`). If a password contains URL-reserved characters, percent-encode them in the URL.

For local development, the React app is served from `http://localhost:5173` and Fastify from `http://127.0.0.1:3000`; keep `CORS_ORIGIN=http://localhost:5173`, `PUBLIC_BASE_URL=http://localhost:5173` and `SEED_API_URL=http://127.0.0.1:3000`. In production, set `PUBLIC_BASE_URL` to the public website origin (for example, `https://pastelpro.co.ke`) and set `CORS_ORIGIN` to the actual frontend origin. `SEED_API_URL` should point to the reachable Fastify backend, not the public frontend URL. Do not expose backend secrets in any `VITE_` variable.

## AI product folder seeding

The application includes a command-line folder seeder that uses the same AI metadata-generation, image-upload and product-save endpoints as the admin product form. It analyzes local photographs with the configured Groq vision model, selects only an active category, applies confident AI crop suggestions through the existing upload pipeline, stores images through the configured image provider and saves each listing through the existing product endpoint (which assigns the category-linked PPM product code).

Set `SEED_PRODUCTS_DIR` in `.env` to the folder that contains your product photographs. The default is `./product-images`, relative to the project root. You can also use an absolute path; on Windows, forward slashes are recommended in `.env`:

```dotenv
SEED_PRODUCTS_DIR=C:/Users/YourUser/Pictures/PastelProductImages
```

Start the backend first (`npm start`), then open another terminal in the project root:

```bash
npm run products:seed -- --dry-run
npm run products:seed
```

The first command calls the AI and reports proposed metadata but does not upload images or create products. The second performs the import. An explicit `--dir` overrides `SEED_PRODUCTS_DIR`:

```bash
npm run products:seed -- --dir "D:/Product Photos/Pastel Pro" --dry-run
```

The tool asks for an admin email and password when run interactively; password input is hidden. For non-interactive use, set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env`, and optionally set `SEED_API_URL` and `SEED_AI_DELAY_MS`.

By default, each image is one product. To import products with multiple gallery views, put each product's images in its own subfolder and add `--group-by-folder`. The importer respects the configured maximum image count per product and the existing 8 MB image limit. Supported types are JPG, PNG, WebP and AVIF.

Duplicate protection checks normalized product names, exact SHA-256 image fingerprints and conservative perceptual fingerprints (to catch resized or re-encoded copies) against the current product catalogue and the current import. The seeder first fingerprints the saved product images; if a saved image cannot be safely read, it stops before creating any products rather than claiming duplicate safety it cannot verify. Existing product records are never overwritten. Duplicate image groups and duplicate product names are skipped. AI requests are sequential and AI rate-limit retries are included; non-idempotent image-upload and product-create requests are not automatically retried.

Products are saved as published listings with no price, using the same defaults as the product form. Review the generated descriptions/specifications and storefront after importing; the vision model is instructed not to invent unsupported product facts.

### Social media product posters

The poster generator uses the original first-generation cream layout: an orange top rule, full business logo, category pill, large Georgia product title, concise description, rounded neutral product-image stage, soft product shadow and charcoal enquiry panel. It does not use an architectural arch or bathroom-scene background. Product images are verified to have a real transparent alpha channel. The full uploaded logo is used once without repeating its embedded business name or tagline. Calls and WhatsApp display 0721 589 043.

Each product row in `/admin/products` has a **Create social poster** action. It generates a full-resolution PNG in 1080 × 1920 (Status/Stories), 1080 × 1350 (portrait feed) or 1080 × 1080 (square) format. The business-uploaded logo is used whenever `logo_url` is configured; otherwise a custom built-in Pastel Pro mark is rendered. Download and native sharing are available from the preview dialog.

### Analytics and customer intelligence

The application records consented page views, product views/clicks, CTA clicks, searches, category filtering, WhatsApp enquiries, product shares, catalog downloads, scroll-depth milestones, time on page, newsletter subscriptions and client-side errors. The admin dashboard presents quantitative charts and qualitative error summaries, traffic sources, product interest and customer activity.

The analytics are first-party event aggregates. They are not an advertising retargeting pixel or a cross-site identity system. Do not use analytics to identify individual visitors or infer sensitive characteristics.

### Email marketing

Newsletter signup requires a valid email address and explicit consent. Admin broadcasts are sent through Nodemailer over SMTP in small concurrency batches and include individual unsubscribe links. Gmail SMTP requires a Google App Password when using password authentication (2-Step Verification must be enabled); do not use your normal Gmail account password. Email sending remains disabled until `SMTP_USER`, `SMTP_PASS` and `EMAIL_FROM` are configured. Gmail is suitable for development and modest sending volumes; use a dedicated transactional SMTP provider for higher-volume production campaigns. The application stores campaign delivery counts and subscriber status.

### Runtime PDF book

The PDF is generated on the server from the current business profile, active categories, published products and active product variants each time the endpoint is requested. Product-profile measurement and drawing are implemented together in `src/modules/documents/routes.js`; source validation checks that both helpers exist, that the product loop uses the profile renderer and that PDF links/artwork settings are present. No pre-generated PDF or Word template is shipped.

The book includes:

- A full-bleed bathroom/plumbing cover photograph and large, bold sans-serif typography styled to echo the storefront homepage. The cover and closing-page artwork can be changed independently in the admin profile; category directory cards use their own category images. Cover and closing photos are kept clear, without full-page gradient strips or banding overlays.
- A clean sans-serif type hierarchy with bold, large headlines and readable body copy. PDFKit Helvetica faces are used; no serif fonts are used.
- A category contents directory.
- Configurable customer-information sections for ordering, delivery, service area, payment, product availability, warranty, installation, returns, trade/bulk enquiries and customer support. Each section has editable default text and an independent show/hide switch.
- Continuous-flow product profiles with the primary photograph, all of that product’s gallery images, product name, availability and price, overview, description, specifications, variants and tags. Product codes are intentionally omitted from the PDF. Long profiles continue naturally across pages, and the next product follows after the previous profile ends. Category headings appear once per product group.
- Discreet clickable text links for product pages, collection/category pages, website, WhatsApp contact, telephone and email. Category links open the selected collection directly on the storefront.
- A photographic closing/contact page with the configured business details.

The business-information starter text is intentionally cautious: it tells customers to confirm actual delivery, availability, warranty, payment and return arrangements rather than promising services the business may not provide. Edit the text and visibility settings in Admin > Business Profile before publishing. Existing non-empty business copy is preserved by migration `004_catalog_content_sections.sql`; empty fields receive the starter values.

## Setup

Requirements: Node.js 22.12 or newer, npm 10+, PostgreSQL 14+.

1. Create a dedicated development database:

   ```sql
   CREATE DATABASE pastel_pro_merchants;
   ```

2. Copy and configure the environment file:

   ```bash
   cp .env.example .env
   ```

   Set `DATABASE_URL`, a long random `JWT_SECRET`, and the admin credentials. The supplied `.env.example` selects Cloudinary because this release uses it for transparent product cut-outs: replace the Cloudinary placeholders with credentials from your Cloudinary product environment before starting the API. Keep `CLOUDINARY_API_SECRET` on the backend only. Add `GROQ_API_KEY` to enable AI metadata and crop suggestions; without it, image uploads still work but AI analysis is unavailable. Set email keys only when you want email delivery.

   Image storage is selected using `IMAGE_PROVIDER`. This release defaults to `IMAGE_PROVIDER=cloudinary` because transparent product cut-outs require Cloudinary Background Removal. Other storage providers can still serve non-product artwork, but they do not provide the required product cut-out workflow. Keep `CLOUDINARY_BACKGROUND_REMOVAL=true` for product uploads. See [`docs/IMAGE_PROVIDERS.md`](docs/IMAGE_PROVIDERS.md) for credential walkthroughs and provider switching.

   Example for Cloudflare Images:

   ```env
   IMAGE_PROVIDER=cloudflare-images
   CF_IMAGES_ACCOUNT_ID=your-cloudflare-account-id
   CF_IMAGES_API_TOKEN=your-images-write-token
   CF_IMAGES_VARIANT=public
   ```

   Example for Cloudinary (the default provider in this release):

   ```env
   IMAGE_PROVIDER=cloudinary
   CLOUDINARY_CLOUD_NAME=your-cloud-name
   CLOUDINARY_API_KEY=your-api-key
   CLOUDINARY_API_SECRET=your-api-secret
   CLOUDINARY_FOLDER=pastel-pro-merchants
   CLOUDINARY_BACKGROUND_REMOVAL=true
   GROQ_API_KEY=your-groq-api-key
   ```

   Background removal is required for product uploads while `CLOUDINARY_BACKGROUND_REMOVAL=true`. It requires the Cloudinary Background Removal feature to be enabled for your account and consumes the provider's special transformation allowance. If Cloudinary cannot create a transparent derivative, the upload fails clearly and does not save an opaque fallback as the product's primary image. Business logos, catalog covers, category imagery and scene backgrounds retain their original backgrounds.

   Existing R2 installations remain supported. Set `IMAGE_PROVIDER=r2` and retain the R2 account, S3 credentials, bucket and public base URL. New uploads do not use R2 unless it is explicitly selected or chosen by `auto`. The PDF generator and AI image-enrichment endpoint read provider-managed URLs through the shared storage adapter.

3. Install backend and frontend packages:

   ```bash
   npm install
   npm install --prefix frontend
   ```

4. Reset the development schema and seed the admin account, business profile and starter categories:

   ```bash
   npm run db:init
   npm run db:seed
   ```

   The seed inserts **7 editable starter categories and zero products**. No sample products are inserted. Add real product records from `/admin/products` or import a CSV when you are ready.

5. Start the Fastify API:

   ```bash
   npm run dev
   ```

6. In a second terminal, start React:

   ```bash
   npm run dev:frontend
   ```

7. Open `http://localhost:5173`. The API runs on `http://localhost:3000`. To verify the selected image provider connection before testing an upload, run `npm run storage:check` from the project root. For Cloudflare Images it checks that the API token is active; the first upload also verifies the account ID and Images Write permission.

8. Check source syntax and create a production frontend bundle:

   ```bash
   npm run check
   npm run build
   ```

## Database reset and safe schema updates

`npm run db:init` is intentionally destructive. It drops and recreates the PostgreSQL `public` schema for the database in `DATABASE_URL`, removing existing tables and data. It refuses to run when `NODE_ENV=production` or when the database name contains `prod`/`production`. Use it only when deliberately resetting the dedicated `pastel_pro_merchants` development database.

For an existing installation, use `npm run db:apply` to apply the included forward-only, idempotent schema updates (including `005_pdf_artwork_and_links.sql`) without deleting business data. The migration preserves an administrator-selected cover image and only replaces empty or known starter-image values. `npm run db:check` verifies database connectivity and required tables. Do not run destructive resets against a live customer database.

## Environment variable reference

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `IMAGE_PROVIDER` | `cloudflare-images`, `cloudinary`, legacy `r2`, `local` or `auto` |
| `CF_IMAGES_ACCOUNT_ID`, `CF_IMAGES_API_TOKEN`, `CF_IMAGES_VARIANT` | Cloudflare Images account identifier, Images Write API token and delivery variant |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary product environment credentials (server-only) |
| `CLOUDINARY_FOLDER` | Root folder for Cloudinary uploads |
| `CLOUDINARY_BACKGROUND_REMOVAL` | Keep `true` to require transparent Cloudinary product uploads; false disables the cut-out workflow |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL` | Legacy/general-purpose R2 settings, used only when `IMAGE_PROVIDER=r2` or auto selects R2 |
| `UPLOAD_DIR` | Local storage directory (default `uploads`) |
| `JWT_SECRET` | Admin JWT signing secret; at least 32 random characters in production |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Initial admin account created by seed |
| `BUSINESS_NAME`, `BUSINESS_TAGLINE`, `BUSINESS_LOCATION`, `BUSINESS_PHONE`, `BUSINESS_WHATSAPP`, `BUSINESS_EMAIL` | Initial business identity/contact values |
| `GROQ_API_KEY` | Enables AI features |
| `GROQ_TEXT_MODEL` | Default `openai/gpt-oss-120b` |
| `GROQ_VISION_MODEL` | Default `qwen/qwen3.8-27b` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` | SMTP server configuration (defaults to Gmail on port 465) |
| `SMTP_USER`, `SMTP_PASS` | SMTP account and app password |
| `EMAIL_FROM` | Sender identity matching the authenticated SMTP mailbox |
| `PUBLIC_BASE_URL` | Public site origin used for unsubscribe links |
| `CORS_ORIGIN` | Comma-separated allowed frontend origins |

The Groq defaults intentionally avoid the decommissioned `llama-3.3-70b-versatile` and `meta-llama/llama-4-scout-17b-16e-instruct` model IDs. Groq currently lists Qwen 3.8 vision as a preview model and limits it to three images per request; the backend batches galleries accordingly. Preview availability and quotas can change, so verify access in your Groq account before enabling AI for a live business. Check the provider's model catalogue before changing model IDs.

## Branded error handling

- Unknown React routes display the storefront's designed 404 page instead of redirecting silently to the homepage.
- Unavailable product pages display a branded 404 state; collection-loading and React render failures show a recoverable application error screen.
- Direct browser requests that return an API error render a branded HTML error page rather than raw JSON on a blank browser screen.
- Frontend API calls explicitly request JSON, so forms and components can continue showing concise inline error messages.
- The Fastify server returns structured JSON for API clients and a branded HTML error document for browser navigation.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | API health |
| POST | `/api/auth/login` | Admin login |
| GET | `/api/auth/me` | Current admin user |
| GET | `/api/settings` | Public business settings |
| PUT | `/api/admin/settings` | Update business profile |
| GET | `/api/categories` | Public categories |
| POST/PATCH/DELETE | `/api/admin/categories` | Category management |
| GET | `/api/products` | Published product collection |
| GET | `/api/products/:slug` | Product detail |
| GET | `/api/share/products/:slug` | Social preview metadata and redirect |
| GET/POST | `/api/admin/products` | Product list/create |
| PATCH/DELETE | `/api/admin/products/:id` | Product update/delete |
| POST | `/api/admin/uploads/images` | Protected product image upload |
| POST | `/api/admin/uploads/branding` | Protected logo, homepage, favicon, category and PDF catalog artwork image upload |
| POST | `/api/inquiries` | Public enquiry submission |
| GET/PATCH | `/api/admin/inquiries` | Admin enquiry pipeline |
| POST | `/api/events` | Consent-aware analytics event intake |
| GET | `/api/admin/analytics` | Analytics aggregates |
| POST | `/api/newsletter/subscribe` | Newsletter opt-in |
| GET | `/api/newsletter/unsubscribe/:token` | Unsubscribe action |
| GET | `/api/admin/newsletter/subscribers` | Subscriber list |
| POST | `/api/admin/newsletter/broadcast` | Authenticated email broadcast |
| POST | `/api/ai/catalog-chat` | Public catalog AI assistant |
| POST | `/api/admin/ai/product-enrichment` | AI product-image analysis |
| POST | `/api/admin/ai/assist` | Admin AI assistant |
| GET | `/api/catalog/download?format=pdf` | Generate current PDF book |

## Image and icon policy

There are no standalone `.svg` files. Lucide React is used for interface icons, and the local social-brand component renders the approved Facebook, Instagram, TikTok and WhatsApp marks as inline SVG; these are icons, not product imagery. The frontend does not import the `simple-icons` package barrel. All product and catalog background photography is raster imagery (Pixabay defaults or admin-uploaded JPG/PNG/WebP/AVIF files).

## Important production checks

Before using this as a live customer-facing sales channel:

- Add verified products and licensed photographs; the starter database intentionally contains no product records.
- Configure real contact details, location, business introduction, policies and social links in `/admin/settings`.
- Change the initial admin password and use a strong `JWT_SECRET`.
- Configure and test SMTP delivery. For Gmail, create an App Password or configure OAuth2; never use the normal Gmail password.
- Test the PDF with the real business content and actual product photographs.
- If using the local fallback, put `uploads/` on persistent storage and back it up. If using R2, configure a production custom domain and include R2 bucket/versioning and recovery procedures in your backup plan.
- Configure HTTPS, a strict production CORS origin and an appropriate Content Security Policy.
- Run dependency installation, `npm audit`, the frontend production build and PostgreSQL integration tests in the deployment environment.

This is a single-business Pastel Pro Merchants application. It does not include multi-tenant SaaS, subscription billing or tenant isolation.


## v5.2.0 — Cloudflare R2 and branded error pages

- Added R2-backed image persistence with automatic local disk fallback.
- Reused the storage adapter in product/branding uploads, AI product image analysis and PDF catalog rendering.
- Replaced unsupported Lucide brand icon imports with supported Lucide interface icons.
- Added storefront 404 routing, React render-error recovery and server-side browser error HTML while preserving JSON responses for API clients.
- Added Cloudflare R2 configuration and setup guidance.

## v5.1.0 fixes and updates

- Product creation starts with product photos and then offers a separate **Generate metadata with AI** action. AI can analyse already-uploaded photos; it no longer opens the file picker or asks the operator to upload them a second time. AI is optional and manual product entry is supported.
- Admin login password visibility toggle added; the login component now receives the business settings object safely instead of referencing an out-of-scope variable.
- Logo, homepage hero, favicon and category artwork can be uploaded as raster files. Transparent logo backgrounds are preserved during WebP conversion.
- Product deletion explicitly clears analytics references and removes variants transactionally before deleting the product.
- Global API rate limit is 500 requests per 5 minutes; intentionally stricter per-route limits remain on sensitive operations such as login, AI and broadcasts.
- Newsletter campaigns use Nodemailer SMTP. Resend references and dependency removed.
- Database name defaults to `pastel_pro_merchants`; admin defaults in `.env.example` are Brian Mutugi / `admin@pastelpro.com`. Change the starter password and JWT secret before deployment.
- Fresh seeding creates no product records.

### Product photographs and automatic PPM IDs

In the admin product editor, selected photographs are previewed immediately in the browser before they are uploaded. Reorder the images before saving: the first image is the storefront card and PDF image; the rest remain in the product detail gallery. Selected files are staged in the browser. AI analysis sends them directly to the backend in memory and does not persist them; permanent upload happens only when you save the product.

Every new product must be assigned an active category. Its product code is generated by the Fastify backend in the format `PPM-{CATEGORY}-{SEQUENCE}` (for example, `PPM-TF-0001`). The AI assistant chooses only from existing active categories in PostgreSQL. It does not invent categories.

For an existing v5.3.0 database, run `npm run db:apply` to apply migration `003_product_primary_gallery.sql`. It synchronizes the stored primary image with the first ordered gallery photograph without dropping product records. Do not run the destructive `npm run db:init` when you need to keep existing business data.


## v5.4.0 troubleshooting

### Vite previously failed while parsing `simple-icons/index.mjs`

The `simple-icons` dependency range remains `^16.37.0`, but the React application no longer imports its very large package-root barrel. `frontend/src/components/BrandIcons.jsx` contains the small local social-brand SVG components used by the footer and WhatsApp enquiry/share actions. This avoids Vite's parser failure in the generated package barrel while keeping the package version in the dependency manifest. Do not re-add `import { siFacebook, ... } from 'simple-icons'` to the UI.

### Product image preview and order

The admin form creates local browser previews immediately after file selection. No network upload occurs at selection time. The first tile is labelled **Card image**. Use **Make card image** to promote another photo, or Remove to delete an item from the staged list. AI analysis uses transient multipart uploads and does not persist photos. Permanent storage is performed only when you save the product.

### Existing v5.3.0 data

For an existing v5.3.0/v5.4.0 database, run `npm run db:apply` if you have not yet applied migration `003_product_primary_gallery.sql`. The v5.4.1 preview/storage fix itself requires no database migration. The new `003_product_primary_gallery.sql` migration synchronizes each product's `image_url` with the first gallery image, preserving records and category links. Avoid the destructive `npm run db:init` on an existing database.



## v5.4.1 image preview and storage troubleshooting

- The product picker now has a fallback for `crypto.randomUUID()` on LAN-hosted HTTP addresses. Browsers may disable that method outside secure contexts; the previous code could throw before adding selected files to the preview list.
- Preview creation uses `URL.createObjectURL()` with a `FileReader` fallback. It also infers MIME type from the filename when Windows/browser file metadata is blank.
- AI metadata requests now send staged photographs as authenticated multipart files. The backend decodes and analyzes them in memory; AI generation no longer writes temporary photos to Cloudflare R2 or local uploads. Permanent upload happens only on **Save product**.
- The backend logs the selected image provider at startup, and `/api/health` reports `storage.provider`.
- To force local storage, set `R2_ENABLED=false` in the root `.env`, stop Fastify and start it again. This overrides any configured R2 credentials.
- To retain R2, ensure `R2_PUBLIC_BASE_URL` is a public bucket URL/custom domain, not the S3 API endpoint. See `docs/IMAGE_PREVIEW_AND_STORAGE_TROUBLESHOOTING.md`.


## v5.6.0 — Premium PDF book and configurable business information

- Redesigned the PDF cover with thematic bathroom/plumbing photography, stronger type hierarchy, large brand/title typography and a subtle dark photographic gradient with orange accents.
- Removed the business-introduction photograph so the “A little about us” text flows directly into “Our commitment” without an image immediately above it.
- Replaced the sparse four-up product cards with detailed, variable-height editorial product cards that flow naturally down the page. The first product photograph is prominent and the remaining gallery images appear as compact thumbnails inside the same product entry.
- Product entries now include category, PPM code, short and full descriptions, specifications, active variants, tags, availability and price where the business has enabled price display.
- Added configurable default copy and independent PDF visibility switches for ordering, delivery, service area, payment, availability, warranty, installation, returns, bulk enquiries, customer support and trust points.
- Added forward-only migration `004_catalog_content_sections.sql`; it preserves existing business copy and fills only blank fields with cautious starter text.
- Removed the unused business-introduction image control from the admin PDF artwork section.
- Changed admin login email state to start empty and use an actual placeholder.
- Added pointer cursors for interactive controls and `not-allowed` cursor feedback for disabled controls.

## PDF catalog behavior (v5.9.1)

The PDF is generated on the server from the current business profile, active categories, published products and active product variants. Products are grouped by category, with a category heading shown only at the beginning of each group. Product profiles flow continuously: the next product begins immediately after the previous product's complete content and links. A new A4 page is added only when the remaining page area is insufficient. A long product profile may continue over multiple pages, and the next product follows immediately after it finishes. All supported gallery images (up to the configured 20-image limit), descriptions, specifications, variants, attributes and tags are retained. Customer-facing product text is not shortened with ellipses. Product profiles use simple clickable text links rather than large buttons.


## Product page presentation (v5.9.1)

Product profiles use a clean editorial layout with a prominent main photograph and a compact gallery contact sheet showing all remaining product images. Availability, price (when enabled), overview, description, specifications, active variants, their attributes and product tags are displayed in full and may continue naturally onto later pages. The category name is not repeated on each product: it appears once as the divider for its category group. Product links, collection links and WhatsApp enquiries are underlined clickable text, not large button shapes.


## AI-assisted product photo cleanup (v5.8.0)

The admin product editor can ask the vision model to estimate product bounds. Confident crop boxes are previewed before saving and validated again by the backend. With `IMAGE_PROVIDER=cloudinary` and `CLOUDINARY_BACKGROUND_REMOVAL=true`, the full-frame source remains in Cloudinary while a transparent product cut-out is generated. The transparent derivative is the only product image saved for normal display; if Cloudinary cannot produce it, the upload fails clearly rather than falling back to an opaque photograph. Product cards, detail galleries, admin previews and social posters request transparent Cloudinary delivery for older Cloudinary product records as well. This setting applies only to product photos; uploaded logos, catalog covers, category scenes and other designed backgrounds remain unchanged. Cloudinary Background Removal must be enabled for the account and may incur provider usage charges; check your account allowance before processing a large catalog. See `docs/IMAGE_PROVIDERS.md` for setup and usage notes.

The PDF catalog uses category dividers and continuous product flow, with discreet clickable text links instead of large action buttons.


## v5.8.2 PDF image and metadata fix

The PDF image loader now handles Cloudinary delivery URLs directly, including background-removal derivatives. When a derivative cannot be downloaded, it retries a resized derivative and then the original source image. Images are processed with Sharp before PDFKit embedding, with clearer backend warnings when a source cannot be loaded.

Product profiles preserve the customer-facing product information saved in the product editor: short and full descriptions, specifications, active variants and all variant attributes, and tags. Search listing title, search listing description and main-image alternative text are intentionally kept out of the PDF; they remain saved for website SEO and accessibility. Tags are the final metadata section before product links and the next product. No displayed product details are shortened with ellipses.


## Product image transparency (preserved from v5.9.3)

The PDF and social poster generators now share the same Cloudinary URL-normalisation rules and alpha-capable PNG format request. The poster route retries temporary Cloudinary delivery/processing responses before checking the returned alpha channel.

Product cut-outs use Cloudinary Background Removal. The public storefront/admin browser resolver requests an alpha-capable WebP derivative. The PDF and social poster generators request transparent PNG derivatives. The social poster route retries Cloudinary's temporary processing/rate-limit responses (including HTTP 420 and 423) before reporting a failure, and still validates that the downloaded bytes contain an alpha channel. Business logos, category photography, banners and catalog backgrounds are not background-removed.

If a poster still reports that no transparent alpha channel is available, verify that Cloudinary Background Removal is enabled for the account and that the product's saved primary image points to a Cloudinary upload. Re-save/re-upload the product's primary image after enabling the feature.


### Configure the complete business logo

Open **Admin → Business profile → Complete brand logo**, upload the transparent PNG/WebP logo, then select **Save business profile**. The full logo is used without separately repeating the business name or tagline in the storefront header/footer, admin branding, generated social posters and PDF cover/closing page. The browser favicon remains a separate square asset and can be uploaded in the Browser favicon field.


## Configure the complete brand logo

Open **Admin → Business profile → Complete brand logo**, upload the transparent PNG or WebP containing the wordmark and tagline, then select **Save business profile**. The uploaded artwork is displayed as a single self-contained logo in the storefront header/footer, admin workspace/login, PDF cover, PDF running headers and closing page, and social posters. The app suppresses duplicate typeset business-name and tagline text wherever that full logo is used. Upload a separate square symbol-only asset under **Browser favicon** for browser tabs.


## v5.9.7 — Original Quiet Luxury product posters restored

Product posters now use the original v5.9.4 Quiet Luxury / Architectural Editorial composition: a warm ivory micro-grid backdrop, restrained geometric corner accents, product-led editorial typography, a sculpted arch and platform, a real background-free product cut-out with a subtle grounding shadow, and a charcoal enquiry block. The bathroom-scene background-photo layout and trust-feature strip have been removed. The uploaded complete brand logo is used as a single self-contained masthead; the app suppresses duplicate business-name and tagline text whenever that logo is configured. Poster call and WhatsApp details default to 0721 589 043; the owner contact is fixed to 0721 589 043 in the current release. Poster exports remain 1080 × 1920, 1080 × 1350 and 1080 × 1080.


## Social poster generation

The product library supports individual and batch social poster exports.

1. In **Admin → Products**, select individual rows using the checkbox in the first column.
2. Use the checkbox above the table or the **Select all shown** control to select every product matching the current search.
3. Choose **Stories / Status (9:16)**, **Portrait feed (4:5)** or **Square (1:1)**.
4. Select **Download posters** to create one ZIP archive containing all generated PNG posters. If any product cannot produce a verified transparent cut-out, the rest of the batch continues and `EXPORT-REPORT.txt` lists skipped products and reasons.

The batch endpoint is authenticated and accepts up to 250 product IDs per request. Larger catalogues can be exported in multiple selections. The single-product action opens the poster preview; the product-row action buttons are icon-only and expose explanatory hover titles.

The poster renderer uses the original first-generation cream product-poster layout: category pill, large Georgia product title, framed neutral product-image stage and charcoal enquiry panel. It does not use the later architectural-arch or bathroom-scene layouts. Product imagery must have a real transparent alpha channel; the renderer uses Cloudinary background removal and never silently places an opaque product photograph into the poster. The uploaded business logo replaces the fallback brand mark and is not repeated as separate text. Calls and WhatsApp display 0721 589 043.


## Social poster design — v5.9.9
The poster uses the original first-generation composition: cream background, category pill, large Georgia product title, short description, rounded neutral image stage and charcoal enquiry panel. There is no architectural arch or bathroom-scene background. Product photographs must have a real transparent alpha channel; Cloudinary background removal and retry handling remain enabled. The complete uploaded logo is shown once without repeating its name or tagline. Calls and WhatsApp use 0721 589 043. Each format picker shows one platform logo and lists other compatible platforms in text.
