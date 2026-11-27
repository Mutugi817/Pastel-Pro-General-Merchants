-- Refresh the PDF cover default and retain a dedicated configurable introduction image.
ALTER TABLE business_settings
  ADD COLUMN IF NOT EXISTS catalog_intro_image TEXT NOT NULL DEFAULT 'https://cdn.pixabay.com/photo/2016/11/23/00/56/bathroom-1851566_1280.jpg';

ALTER TABLE business_settings
  ALTER COLUMN catalog_cover_image SET DEFAULT '/uploads/branding/pastel-pro-catalog-cover.png';

-- Replace only known starter artwork URLs. Preserve any image explicitly chosen by the business.
UPDATE business_settings
SET catalog_cover_image = '/uploads/branding/pastel-pro-catalog-cover.png'
WHERE id = 1
  AND (COALESCE(BTRIM(catalog_cover_image), '') = ''
       OR catalog_cover_image IN (
         'https://cdn.pixabay.com/photo/2024/04/10/14/03/bathroom-8688132_1280.jpg',
         'https://cdn.pixabay.com/photo/2022/04/14/13/19/real-estate-7132373_1280.jpg'
       ));

UPDATE business_settings
SET catalog_intro_image = 'https://cdn.pixabay.com/photo/2016/11/23/00/56/bathroom-1851566_1280.jpg'
WHERE id = 1 AND COALESCE(BTRIM(catalog_intro_image), '') = '';
