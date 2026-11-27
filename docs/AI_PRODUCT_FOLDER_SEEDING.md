# AI Product Folder Seeding

## What it does

`npm run products:seed -- --dir <folder>` imports product photographs from a local folder. The script authenticates as an existing administrator, calls the same Groq vision product-enrichment endpoint used by the Add Product form, uploads the photographs through the existing managed-image upload route (including validated AI crop suggestions), then creates each record through the normal product API. The normal API assigns the category-linked PPM product code.

No product, category or image is overwritten. The tool skips duplicate product names, exact duplicate photographs (SHA-256) and very close perceptual image matches (64-bit difference hash). It also removes repeated views within a grouped gallery. Before importing, it fingerprints the images already used in product records. If it cannot read one of those saved images, it stops before creating products so duplicate protection is not falsely reported as complete.

## Requirements

- Node.js 22.12 or newer.
- Backend dependencies installed (`npm install`).
- Configured `DATABASE_URL`, `GROQ_API_KEY`, `JWT_SECRET` and image-provider credentials in `.env`.
- AI assistance enabled in Business Profile settings.
- At least one active product category.
- A running Pastel Pro backend, started with `npm start`.
- An administrator account.

## Choose the source folder

Set `SEED_PRODUCTS_DIR` in the project's root `.env` file. Relative paths are resolved from the project root:

```dotenv
SEED_PRODUCTS_DIR=./product-images
```

For a Windows folder, use an absolute path and forward slashes:

```dotenv
SEED_PRODUCTS_DIR=D:/PastelPro/ProductImages
```

For macOS/Linux, an absolute path works too:

```dotenv
SEED_PRODUCTS_DIR=/home/your-user/PastelPro/ProductImages
```

An explicit command-line path overrides the `.env` setting.

## Basic import

Start the backend in one terminal:

```bash
npm start
```

In another terminal, from the project root, first preview the folder and then import it:

```bash
npm run products:seed -- --dry-run
npm run products:seed
```

To override the folder for a one-off run:

```bash
npm run products:seed -- --dir "D:/Another Product Folder" --dry-run
npm run products:seed -- --dir "D:/Another Product Folder"
```

`--dry-run` still calls Groq to generate and display the metadata proposal, so it consumes AI usage. It does not upload files or write product records. Run without `--dry-run` to perform the import.

The seeder prompts for the administrator email and hidden password if `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are not already in the environment. Avoid putting credentials in command-line arguments or source control. `SEED_API_URL` defaults to `http://127.0.0.1:<PORT>` (port 3000 unless configured); `SEED_AI_DELAY_MS` defaults to 5500 milliseconds between product AI jobs.

## Folder layouts

### One photograph per product (default)

```text
product-images/
  basin-mixer-01.jpg
  rain-shower-head.jpg
  angle-valve.png
```

Every image is treated as a separate product. File names are sent to AI as hints, not trusted product data.

### Multiple photographs for one product

```text
product-images/
  square-basin-mixer/
    front.jpg
    side.jpg
    detail.jpg
  rain-shower-kit/
    main.png
    accessories.png
```

Use `--group-by-folder` to treat each image-containing subfolder as one product gallery:

```bash
npm run products:seed -- --dir "./product-images" --group-by-folder
```

Images are sorted by filename. The first image becomes the primary image. Each gallery must fit the maximum image count configured in Business Profile settings.

## Options

| Option | Purpose |
|---|---|
| `--dir PATH` | Required root folder |
| `--group-by-folder` | Group files by their immediate parent folder |
| `--dry-run` | Run AI and duplicate checks without upload/save |
| `--limit NUMBER` | Limit number of product groups |
| `--delay-ms NUMBER` | Override delay between AI jobs |
| `--help` | Print command help |

Only JPG, JPEG, PNG, WebP and AVIF are scanned. Files over 8 MB, invalid signatures and undecodable images are skipped. Symbolic links and hidden paths are ignored.

## Import behaviour

- AI chooses an existing active category only. If it cannot find a suitable category, that product is skipped for correction rather than inventing a category.
- AI-generated name, descriptions, tags, SEO fields and visible specifications are saved. Unverified facts are not intentionally inferred; review AI-generated content after import.
- Product price is left empty, availability defaults to `available`, and products are published like products saved from the existing admin form.
- Images are uploaded through the existing storage adapter. With `IMAGE_PROVIDER=cloudinary` and `CLOUDINARY_BACKGROUND_REMOVAL=true`, each product photograph receives a transparent PNG derivative before it is saved. Cloudinary Background Removal must be enabled for the account; the upload endpoint returns a clear failure rather than storing an opaque fallback. The script does not create a second storage path or a separate AI metadata implementation.
- Product codes are generated by the existing product creation transaction.
- Existing products are never updated by this tool.
- If image storage fails partway through a batch, the upload endpoint removes assets already created in that batch. If product creation fails, the seeder checks the database for a committed matching record before deleting uploaded images. If the save outcome cannot be verified, it retains the images rather than risking deletion of files referenced by a committed product.
- A summary is printed with created products, duplicate skips, invalid files and failures.

