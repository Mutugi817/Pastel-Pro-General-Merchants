-- Separate catalog art direction from product photography.
-- Product images are reserved for product cards and product detail galleries.
ALTER TABLE business_settings
  ADD COLUMN IF NOT EXISTS catalog_cover_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2022/04/14/13/19/real-estate-7132373_1280.jpg',
  ADD COLUMN IF NOT EXISTS catalog_intro_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2016/11/23/00/56/bathroom-1851566_1280.jpg',
  ADD COLUMN IF NOT EXISTS catalog_category_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2023/11/07/13/57/faucet-8372443_1280.jpg',
  ADD COLUMN IF NOT EXISTS catalog_closing_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2018/04/24/07/15/bathroom-3346387_1280.jpg';

UPDATE business_settings
SET catalog_cover_image = COALESCE(NULLIF(catalog_cover_image, ''), 'https://cdn.pixabay.com/photo/2022/04/14/13/19/real-estate-7132373_1280.jpg'),
    catalog_intro_image = COALESCE(NULLIF(catalog_intro_image, ''), 'https://cdn.pixabay.com/photo/2016/11/23/00/56/bathroom-1851566_1280.jpg'),
    catalog_category_image = COALESCE(NULLIF(catalog_category_image, ''), 'https://cdn.pixabay.com/photo/2023/11/07/13/57/faucet-8372443_1280.jpg'),
    catalog_closing_image = COALESCE(NULLIF(catalog_closing_image, ''), 'https://cdn.pixabay.com/photo/2018/04/24/07/15/bathroom-3346387_1280.jpg');
