# Changelog

## 5.9.8 — Social poster batch download and interface refinement

- Preserved the original Quiet Luxury / Architectural Editorial poster design from the first poster implementation (warm ivory micro-grid, sculpted arch, transparent product cut-out, subtle grounding shadow, Georgia editorial typography and charcoal/orange enquiry block).
- Added product-row selection, select-all-visible and clear-selection controls in Admin → Products.
- Added authenticated batch generation and ZIP download for up to 250 selected products per batch, with per-product failure handling and an export report listing skipped items.
- Added format options for Stories/Status, portrait feed and square posts to the bulk download toolbar.
- Replaced long/truncated platform text in the single-poster format picker with recognizable WhatsApp, Instagram, Facebook and TikTok brand marks, readable format labels, dimensions and hover titles.
- Made the product poster action icon-only to match Edit, Variants and Delete actions; added descriptive `title` and accessible labels to each action.
- Kept the uploaded business logo, transparent-alpha validation, Cloudinary background-removal flow and owner contact number 0721 589 043 for calls and WhatsApp.

## 5.9.7

- Restored the original Quiet Luxury / Architectural Editorial poster composition.
- Retained transparent product image validation, logo handling and existing document/catalogue functionality.

- Restored the original v5.9.4 Quiet Luxury / Architectural Editorial product-poster composition.
- Kept strict background-free product-image validation, alpha trimming and subtle cut-out shadow.
- Uses the complete uploaded logo lock-up once; suppresses duplicate business name/tagline text when a logo is configured.
- Removed the bathroom-scene background-photo dependency from poster generation.
- Keeps all three PNG export sizes and the owner's call/WhatsApp number 0721 589 043.

# Changelog

## 5.9.4 - Art-directed social campaign posters

- Replaced the generic rounded-card social poster with a premium architectural-editorial campaign composition in warm stone, ivory, charcoal and restrained Pastel Pro orange.
- Rebuilt story, portrait-feed and square layouts independently around their native aspect ratios to protect text, artwork, logo and footer safe areas.
- The composition now follows a deliberate graphic-design sequence: designed backdrop and spatial geometry, authentic transparent product cut-out, then product-led typography and enquiry hierarchy.
- Added subtle product grounding shadow while preserving the original product photograph and transparent edges.
- Product name is the central headline; descriptions and specification highlights use saved product data only. No prices or product codes are shown.
- Uploaded business logo remains preferred; the custom built-in Pastel Pro mark is used only when no logo is configured.
- Added an editorial art-direction note to the poster dialog.
- Preserved the three PNG export sizes, PDF output, AI folder seeder, existing product workflows and image transparency behaviour.


## 5.9.3

- Fixed social poster image retrieval to use resilient Cloudinary delivery retries for temporary 420/423/429/5xx responses, matching the PDF image-loading behaviour.
- Improved Cloudinary background-removal URL construction so prior output-format transformations cannot force an opaque JPEG/auto response over the required transparent PNG.
- Preserved the alpha-channel validation: posters still fail clearly if Cloudinary does not actually return a transparent image.
- Matched poster primary-image ordering to the storefront/admin gallery convention (first gallery item, then legacy `image_url`).
- Improved browser product-image URL handling to keep background removal enabled while forcing an alpha-capable WebP output format.

# Changelog

## 5.9.2 - Transparent product images, poster layout fixes and environment alignment

- Fixed poster generation image lookup for absolute local `/uploads/...` URLs and Cloudinary transformed product URLs; errors now explain when a transparent product cut-out must be restored.
- Social posters now request a Cloudinary background-removal PNG derivative for legacy Cloudinary product images, verify an alpha channel, trim transparent canvas edges and composite the isolated product over the poster artwork.
- Cloudinary background removal now applies only to product photographs, not to business logos, catalog covers, hero scenes, category artwork or closing backgrounds.
- Product uploads no longer silently fall back to opaque originals when background removal is required. If the Cloudinary feature is unavailable, the upload is rejected with an actionable message and the just-uploaded source asset is cleaned up.
- Storefront cards, product detail images, thumbnails, admin product previews and product table images use transparent Cloudinary delivery URLs and `contain` layouts on neutral surfaces.
- Hardened poster copy layout: long product names and descriptions wrap safely, long unbroken words are split, business names shrink/truncate within the header, and footer/contact text is bounded. Added dialog responsive and overflow rules to prevent labels and controls escaping their boxes.
- Added `SEED_PRODUCTS_DIR` support so the source folder can be configured once in `.env`; an explicit `--dir` remains an override. Added Windows/macOS/Linux folder examples and simplified run commands.
- Replaced the conflicting environment sample with one valid `.env.example`, correcting PostgreSQL URI syntax, frontend/public origins, Cloudinary and Groq configuration, and the folder seeder settings.
- Preserved the three PDF metadata-section removals from v5.9.1.

## 5.9.1 - AI folder seeding, social posters and refined PDF output

- Added a command-line AI product seeder that scans a chosen image folder, generates listing metadata using the same Groq vision enrichment endpoint as the admin product form, uploads through the existing image pipeline and saves through the existing product creation endpoint.
- Added exact SHA-256 and conservative perceptual image duplicate detection against existing product galleries and images already processed in the current import. Cloudinary-backed products are checked against both the displayed derivative and original uploaded source where available. Duplicate product names are checked before saving; category-linked PPM product codes continue to be generated by the existing product-save flow.
- Added partial image-batch cleanup and a database reconciliation check for uncertain product-save responses. Non-idempotent upload/save requests are not automatically retried, reducing the risk of duplicate assets or product records.
- Supports one image per product by default and optional subfolder-as-product grouping for multi-view galleries. Includes dry-run, import limits, rate-limit retries, per-file validation and an import summary.
- Added three server-rendered social poster PNG formats (1080 × 1920, 1080 × 1350 and 1080 × 1080), with the uploaded business logo taking precedence and a custom built-in Pastel Pro brand mark as fallback. Registered the endpoint with the admin JWT guard, integrated poster generation into each product row, and corrected the frontend API base and bearer-token handling.
- Removed search listing title, search listing description and main image description blocks from the downloadable PDF. SEO title, SEO description and alternative-text values remain in the product records and website.

## 5.8.2 - Cloudinary PDF image loading and full product metadata

- Fixed PDF product-photo loading for Cloudinary-hosted images, including transparent-background derivatives and custom delivery hosts configured in the backend environment.
- Added safe, explicit Cloudinary URL handling for PDF downloads. If a derived background-removed image is unavailable or too large, the renderer tries a delivery-sized derivative and then the original uploaded source.
- Increased the supported PDF image download budget and optimized images server-side before embedding them in PDFKit.
- Replaced silent image-load failures with useful backend warnings, including the image host and failure reason, while avoiding full signed URLs in logs.
- Kept the original product gallery order and includes every saved gallery image in the PDF.
- Included short description, full description, specifications, active variants and attributes, search title, search description, image alt text, and tags. Tags remain the final product metadata block before its links and the next product.
- Removed remaining ellipsis-based truncation from catalog category names, closing copy and business contact values.

## 5.8.1 - Continuous PDF product flow and complete product details

- Replaced the one-product-per-page layout with a continuous catalogue flow. The next product begins immediately after the previous product's content and links; a new page is created only when the remaining space is insufficient.
- Product entries can continue across pages without clipping descriptions, specifications, variant attributes, tags or gallery images.
- Removed fixed-height and ellipsis truncation from product names and customer-facing metadata. Long text wraps naturally, including very long unbroken identifiers.
- Kept category headings as collection dividers shown once at the beginning of each category group, never as badges on every product.
- Retained compact clickable text links instead of large PDF buttons.

## 5.8.0 - AI-assisted product cleanup and PDF product profiles

- Added vision-assisted object bounds for selected product photographs. The AI returns normalized crop coordinates only when it can identify a clear product boundary with sufficient confidence; uncertain images are left untouched.
- Crop coordinates are validated on the backend, applied after EXIF orientation, and expanded with a 7% safety margin. Uncertain images remain uncropped, and draft images stay local until the administrator saves the product.
- Cloudinary uploads retain the full-frame, EXIF-corrected source and generate separate crop-only and transparent background-removed derivatives. Product cards, galleries and PDFs use the transparent crop when available, the crop-only version when background removal fails, and the full-frame source as a final fallback.
- Added `CLOUDINARY_BACKGROUND_REMOVAL=false` as an explicit opt-out. Background-removal processing is subject to Cloudinary account eligibility and transformation usage (currently listed at 75 special transformation-count units per generated derivative, plus standard transformation accounting).
- Reworked product PDF profiles to emphasize the primary image, full supported gallery and complete product metadata. In v5.8.1, profiles now flow continuously across pages rather than being forced to one page.
- Category headings now act as collection dividers and appear once at the beginning of each category group, not on every product page.
- Replaced oversized PDF action buttons with discreet clickable text links for product pages, collections, WhatsApp, website, phone and email.

## 5.7.2 - Refined product catalog presentation

- Advanced only the PDF product-profile presentation; cover, About, commitment, contents, business-information and closing sections remain unchanged.
- Added a stronger product-page hierarchy with a larger product title, clear product code/category metadata, price and availability tiles, and a larger primary image frame.
- Product photos use a contain-style fit so the complete product remains visible rather than cropping the image.
- Specifications are presented in a readable label/detail table with automatic continuation rows.
- Active variants are presented as separate cards including variant code, stock label, price (when enabled), and all attributes.
- Product gallery images use a clean two-column layout and include every image belonging to that product.
- Long descriptions, specification values, variant attributes and tags continue onto additional pages without fixed item-count caps.
- Kept category artwork completely out of product pages and retained only a text category label in the product header.
- Retained the WhatsApp enquiry action and removed all product-page links to unhosted online product pages.
- Updated release metadata and source checks for v5.7.2.

## 5.7.1 - Self-contained PDF product profiles

- Reworked PDF product pages to reproduce all product information shown on the storefront product detail page: product name, category, product code, description, visible price, availability, specifications, and product image gallery.
- Included every specification row, active product variant, variant attribute, and product tag without arbitrary item-count truncation.
- Added automatic continuation pages when the product copy, specifications, variants, tags, or photo gallery do not fit on the first product page.
- Removed the `View Product Online` PDF action and all PDF copy that directs readers to an online product listing for missing details.
- Kept the WhatsApp enquiry action on product pages.
- Removed category image selection and rendering from product profiles. The category appears only as text in the solid header; the only photos on a product profile come from that product's own primary image and gallery.
- Product photos are fitted within their image areas to avoid cropping important parts of the product.
- Kept the PDF's cover, introduction, closing artwork, configurable business information, and other catalog sections intact.
- Made the contents page a self-contained category index rather than a link to an unhosted category route.

## 5.7.0

- Previous release.


## v5.9.5 — Complete brand-logo integration

- Uploaded transparent business logos are displayed as self-contained artwork; adjacent wordmark and tagline text are suppressed to avoid duplication.
- Updated public header, mobile navigation, footer, admin sidebar and admin login branding.
- Social posters now place the uploaded full logo in a wide transparent logo area and omit repeated business-name/tagline text. The existing current poster renderer and product image/background-removal pipeline remain in place.
- PDF cover and closing page now use the complete uploaded logo instead of repeating its wordmark/tagline.
- Business profile logo help text explains that the complete wordmark is used throughout the application.
- Added responsive sizing and light backing surfaces where dark interface backgrounds would reduce logo contrast.


## v5.9.6 — Reference-matched product advertising posters

- Replaced the rejected abstract-card poster with a layout based on the supplied Pastel Pro Merchants advert reference.
- Added a photographic architectural scene layer using the configured catalogue cover or storefront hero image, with a built-in architectural fallback.
- Added the campaign headline, product title/category, trust-point icons, orange CTA and charcoal contact footer.
- Uses the uploaded full logo without repeating its embedded business name/tagline.
- Set the poster call/WhatsApp contact to 0721 589 043 by default through `SOCIAL_POSTER_CONTACT_PHONE`.
- Preserved transparent product cut-outs, Cloudinary background-removal retries and all three export sizes.


## 5.9.9
- Restored the original first-generation poster composition: warm cream background, orange top rule, category pill, Georgia product title, short description, rounded neutral product-image stage and charcoal enquiry block. No architectural arch or bathroom-scene background.
- The full uploaded logo is displayed once as the poster masthead; its business name and tagline are not duplicated.
- Retained strict transparent-alpha product validation, Cloudinary background removal, retry handling and soft product shadow.
- Poster contact is 0721 589 043 for calls and WhatsApp.
- Each poster-format option now displays exactly one social-platform logo, with compatibility destinations listed as readable text.
- Preserved multi-product selection and ZIP export.
