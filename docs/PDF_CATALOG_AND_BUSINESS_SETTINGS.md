# PDF catalog and configurable business information (current v5.9.1)

The catalog PDF is generated on the server from the current PostgreSQL business profile, published products, active categories and product variants. It is not a static document template.

## PDF layout

1. Full-page thematic bathroom/plumbing cover image, editable in Admin > Business Profile > PDF catalog artwork.
2. Large business name, tagline, cover headline, supporting copy and contact details in a bold sans-serif style aligned with the storefront. The photograph is kept clear, without full-page darkening strips or banded overlays.
3. Category contents directory, with each category represented by its own saved category image.
4. Configurable customer information pages.
5. Category-grouped product profiles. Products flow continuously with a large primary photograph, optional gallery thumbnails, product name, short and full descriptions, availability/price, specifications, variants, tags and enquiry links. A new page is inserted only when the remaining page space is insufficient.
6. Photographic closing/contact page.

## Product information in the PDF

Each product profile includes the first gallery image as the primary image, additional gallery images as thumbnails, product name, short description, full description, saved specification key/value pairs, active variants and their attributes, tags, availability, and price when public price display is enabled. Product codes are intentionally omitted from the PDF. Search listing title, search listing description and main-image alternative text are not printed in the PDF; they remain saved for website SEO and accessibility. The category name is presented once as a heading at the start of its product group rather than repeated on every product page.

## Editable customer-information sections

In Admin > Business Profile > Catalog information and customer guidance, the administrator can edit the default text for:

- How to order
- Delivery and collection
- Service area
- Payment information
- Product availability
- Warranty and after-sales
- Installation and product guidance
- Returns and exchanges
- Trade and bulk enquiries
- Customer support
- Customer trust points

Each section has its own visibility switch. Text is general starter copy designed not to imply an unverified guarantee, delivery service, warranty or payment method. Replace it with the business's actual policy before publishing the catalog.

## Database update

For an existing v5.5.0 or newer database that has not yet applied the corresponding content/artwork migrations, back up the database and then run:

```bash
npm run db:apply
```

This applies `004_catalog_content_sections.sql`. It does not delete products or business settings. Existing non-empty business text is preserved; blank information fields are populated with safe starter copy. Do not run the destructive `npm run db:init` against a database whose data you need to keep.


## PDF artwork, product profiles and text links (v5.8.2)

The PDF uses independently configurable cover and closing artwork. Category-directory cards use their respective category images. The former About and commitment pages are not included in the current document route. Product profiles use only their own product photographs; category artwork is not inserted behind product images.

Published products are arranged in category groups. A category name appears once as the heading for that group, then products flow continuously beneath it. The next product begins immediately after the previous product's complete content and links; the renderer creates another A4 page only when there is not enough room left. A long product may continue onto another page, and the following product begins as soon as that profile is complete. Product names, descriptions, specifications, variant attributes, tags, availability and price information are measured and wrapped rather than cut off with ellipses. Every image in a product's configured gallery is included (the application permits up to 20).

Large PDF action buttons have been replaced by understated, underlined clickable text links. Product links open the matching `/products/<slug>` page; collection links open `/products?category=<slug>`. Website, WhatsApp, phone and email links appear where the corresponding business contact information is configured.

PDF typography uses a bold sans-serif hierarchy aligned with the storefront. PDF-safe Helvetica sans-serif faces are used.


For existing installations, run `npm run db:apply` from the project root before starting the updated application. This applies migration `005_pdf_artwork_and_links.sql` without deleting products or existing business settings.


## Product image loading (v5.8.2)

PDF generation loads product images from the active storage adapter first. Cloudinary images are also explicitly supported as trusted delivery URLs, including `res.cloudinary.com` and a configured `CLOUDINARY_DELIVERY_BASE_URL`. If an `e_background_removal` derivative is unavailable or too large, the PDF loader tries a delivery-sized Cloudinary derivative and then the original uploaded asset. Product images are decoded and resized by Sharp before being embedded in PDFKit. Failed image loads now produce actionable backend warnings rather than being silently discarded.

Every saved gallery image is included in the product profile. Product details flow in this order: product name and code, photographs, short description, full description, availability and price (when enabled), specifications, active variants and their attributes, clickable product/collection/enquiry links, then product tags as the final line. The following product begins directly after the tags.
