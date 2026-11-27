# Image provider setup

Pastel Pro Merchants supports four image storage providers. The two recommended hosted-image providers are **Cloudflare Images** and **Cloudinary**.

## Which Cloudflare product should I choose?

Cloudflare exposes two different products that are easy to confuse:

- **R2 Object Storage** is general-purpose S3-compatible object storage. It is suitable for arbitrary files, backups, PDFs and application assets, but you must configure bucket access and a public delivery domain yourself.
- **Cloudflare Images** is purpose-built for image upload, image hosting, variants/resizing and image delivery. That is the better Cloudflare product for this product catalog because the app mainly needs product photos, logos, category images and PDF artwork.

This project uses the Cloudflare Images API directly. It does not use an R2 bucket, an S3 access key or an R2 public URL when `IMAGE_PROVIDER=cloudflare-images` is selected. Cloudflare's upload API accepts a multipart image upload, and its response includes delivery variants. The app saves the returned public delivery URL in PostgreSQL.

Cloudflare Images uploads are made with `requireSignedURLs=false` because product photographs and catalog artwork are intended to be publicly viewable. Do not use this option for confidential/private images.

## Option A — Cloudflare Images (recommended)

### 1. Enable Cloudflare Images

1. Sign in to the Cloudflare dashboard and select the account that owns the domain.
2. Open **Images** (sometimes grouped under **Storage & databases** or **Media** in the dashboard navigation).
3. Open the Images overview and activate/enable the Images product if prompted.
4. Confirm that hosted image delivery is enabled for the account.

### 2. Find the Account ID

1. Return to the account overview/home page.
2. Find the **Account ID** in the account details/API section.
3. Copy the Account ID, not the Zone ID and not the R2 bucket name.

### 3. Create an API token

1. Open **Manage Account → Account API Tokens** (or **My Profile → API Tokens**, depending on your dashboard layout).
2. Choose **Create Token** and select a custom token.
3. Give it a descriptive name, for example `Pastel Pro Merchants Images`.
4. Under account permissions, grant **Images Write** (the dashboard may display this as Cloudflare Images edit/write access).
5. Scope it to the single Cloudflare account that contains the Images product.
6. Create the token and copy it immediately. Cloudflare does not show the token secret again after you leave the creation screen.

The application needs image write access to upload and delete images. Keep this token in the backend `.env`; never put it in `frontend/.env`, React code, Git, screenshots or a public repository.

### 4. Configure the project

In the root `.env` file (same folder as the root `package.json`), set:

```env
IMAGE_PROVIDER=cloudflare-images
CF_IMAGES_ACCOUNT_ID=PASTE_CLOUDFLARE_ACCOUNT_ID
CF_IMAGES_API_TOKEN=PASTE_IMAGES_WRITE_TOKEN
CF_IMAGES_VARIANT=public
```

Leave the R2 fields blank if you are not using R2. The application does not require an R2 bucket, R2 access key, R2 secret or `R2_PUBLIC_BASE_URL` for Cloudflare Images.

The `public` variant is Cloudflare Images' default delivery variant. The application uses the URL returned by Cloudflare after a successful upload rather than guessing an account hash or constructing a delivery URL itself. If you create a custom variant in Cloudflare Images, set `CF_IMAGES_VARIANT` to that exact variant name.

### 5. Restart and verify

Stop the backend completely and restart it:

```bash
npm run dev
```

Run the credential check from the project root:

```bash
npm run storage:check
```

This confirms the Cloudflare API token is active. It does not perform an upload or prove the token has Images Write permission; the first real image upload verifies the account ID and Images Write scope. Then open:

```text
http://localhost:3000/api/health
```

When Cloudflare Images is selected, the response should include:

```json
{
  "storage": {
    "provider": "cloudflare-images"
  }
}
```

Upload one test product photo from Admin → Products. The backend log should identify `cloudflare-images`, and the uploaded image URL should use `https://imagedelivery.net/...` unless your account/API returns a configured custom delivery domain.

If upload fails, read the Fastify terminal output. The adapter includes Cloudflare's API error text (for example, an invalid account ID, a token without Images Write permission, an Images account not activated, or an unsupported upload). Do not paste API tokens into support messages.

## Option B — Cloudinary

Cloudinary is the alternate image provider. It gives the app a separate provider implementation with a Node.js SDK, managed image hosting, transformations and CDN URLs.

### 1. Create a Cloudinary account

1. Open [Cloudinary](https://cloudinary.com/) and sign in or create an account.
2. Open the Cloudinary Console.
3. Go to **Settings → API Keys**.
4. Copy the product environment's **Cloud name**, **API Key** and **API Secret**.

Cloudinary's official guide documents these credentials in the API Keys page: https://cloudinary.com/documentation/developer_onboarding_faq_find_credentials

### 2. Configure the project

In the root `.env` file, set:

```env
IMAGE_PROVIDER=cloudinary
CLOUDINARY_CLOUD_NAME=PASTE_CLOUD_NAME
CLOUDINARY_API_KEY=PASTE_API_KEY
CLOUDINARY_API_SECRET=PASTE_API_SECRET
CLOUDINARY_FOLDER=pastel-pro-merchants
```

The API secret must remain on the Fastify backend. Do not place it in the React frontend or a `VITE_` environment variable.

### 3. Install/update packages and restart

From the project root:

```bash
npm install
npm install --prefix frontend
npm run dev
```

A successful upload returns a Cloudinary HTTPS `secure_url`. Product cards, galleries, PDF generation and AI image analysis continue using the normal image URL interface, so switching the provider does not require changes in React components.

## Switching providers

Only change `IMAGE_PROVIDER` in the **root `.env`**, then restart the Fastify backend.

| Desired provider | `IMAGE_PROVIDER` |
|---|---|
| Cloudflare Images | `cloudflare-images` |
| Cloudinary | `cloudinary` |
| Existing Cloudflare R2 bucket | `r2` |
| Local `uploads/` directory | `local` |
| Automatic selection | `auto` |

With `auto`, the order is Cloudflare Images → Cloudinary → R2 → local. A provider is selected only when all its required settings are present. To avoid ambiguity, use an explicit value (`cloudflare-images` or `cloudinary`) when switching manually.

An explicitly selected hosted provider fails at startup when its required credentials are missing. This prevents the app from silently writing new uploads to a different provider than the one you intended.

## Important notes when switching

- Changing `IMAGE_PROVIDER` affects **new uploads only**. Existing image URLs in PostgreSQL remain as they are and continue to load from their original provider.
- Do not delete the previous provider credentials or bucket until you have migrated old images and tested every product, brand image and PDF artwork image.
- Existing R2 URLs remain supported when the old R2 credentials and `R2_PUBLIC_BASE_URL` are retained in `.env`.
- Cloudflare Images and Cloudinary public image URLs are read by the PDF and AI modules through the common image adapter.
- Do not use `R2_ENABLED` as the provider switch in new deployments. Use `IMAGE_PROVIDER`. `R2_ENABLED` remains only for older v5.4.x configurations.
- If the project is deployed on an ephemeral filesystem, choose Cloudflare Images or Cloudinary rather than local storage.

## Provider credentials are secrets

Never commit `.env`. Keep `.env` in `.gitignore`. If an API token, API secret or access key is exposed, rotate it in the provider console and update the backend environment. The React frontend receives only the final public image URL; it never receives a provider secret.


## Product image cleanup (v5.8.0)

When `IMAGE_PROVIDER=cloudinary`, the product upload pipeline can use Cloudinary's AI background-removal transformation. Keep this in the backend root `.env`:

```env
IMAGE_PROVIDER=cloudinary
CLOUDINARY_BACKGROUND_REMOVAL=true
```

The application asks the Groq vision model for a product bounding box only when the complete product can be isolated confidently. Coordinates are normalized to 0–1000, previewed in the admin editor, and validated again by the backend. The server corrects EXIF orientation and adds a 7% safety margin. With Cloudinary, it stores the full-frame upright source and creates a separate coordinate-based crop derivative; with other providers, Sharp applies the crop before storage. A photograph with an uncertain boundary is not cropped.

When enabled, Cloudinary creates an eager `e_background_removal` derivative after the validated crop and forces PNG output so the alpha channel is retained. The full-frame source remains in Cloudinary; the derived transparent image is stored as the product's primary/gallery URL. The application deliberately fails the product upload if Cloudinary does not return a usable transparent derivative: it does not store a crop-only or full-frame opaque fallback as the product image. This prevents a product from appearing cut out in one part of the application and with its original background in another. The browser storefront also requests transparent Cloudinary transformations for older Cloudinary product URLs at render time. Background removal is restricted to the `products` asset folder; logos, category scene photography, catalog covers, hero images and closing artwork retain their original backgrounds. Cloudinary Background Removal depends on account eligibility and may consume provider-specific transformation allowance. Check your account's current availability and billing before processing a large catalog. If the account cannot use background removal, enable the feature or do not use product image uploads until the account is ready.

The AI crop is not a full retouching service. It is designed to trim margins and isolate a clearly visible product. It will deliberately skip photographs where the product is obscured, mixed with other items, or still inside packaging in a way that makes the correct boundary uncertain. Review each photo before saving.

