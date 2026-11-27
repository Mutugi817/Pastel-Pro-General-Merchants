-- Keep image_url synchronized with the first ordered gallery item.
-- The first uploaded/promoted photograph is the canonical card and PDF image.
UPDATE products
   SET image_url = gallery->>0,
       updated_at = NOW()
 WHERE jsonb_typeof(gallery) = 'array'
   AND CASE WHEN jsonb_typeof(gallery) = 'array' THEN jsonb_array_length(gallery) > 0 ELSE FALSE END
   AND COALESCE(gallery->>0, '') <> ''
   AND image_url IS DISTINCT FROM gallery->>0;

-- Legacy single-image products become a one-entry ordered gallery.
UPDATE products
   SET gallery = jsonb_build_array(image_url),
       updated_at = NOW()
 WHERE image_url IS NOT NULL
   AND image_url <> ''
   AND CASE WHEN gallery IS NULL OR jsonb_typeof(gallery) <> 'array' THEN TRUE ELSE jsonb_array_length(gallery) = 0 END;
