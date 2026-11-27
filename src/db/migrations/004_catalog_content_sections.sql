-- Configurable catalog information sections with safe, editable starter copy.
-- Empty fields are populated; existing business-authored content is preserved.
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
      'Please contact the business before returning or exchanging an item. The applicable product-condition, proof-of-purchase and supplier requirements will be confirmed for your order.'),
    order_process = COALESCE(NULLIF(BTRIM(order_process), ''),
      'Browse the catalog, note the product names or PPM codes you are interested in, then contact our team. We will help confirm the details and the next steps for your enquiry.'),
    payment_information = COALESCE(NULLIF(BTRIM(payment_information), ''),
      'Payment methods and payment instructions are confirmed directly by the business when an order is agreed. Please verify payment details with an authorized representative before sending money.'),
    availability_information = COALESCE(NULLIF(BTRIM(availability_information), ''),
      'Product availability may change. Please contact the team to confirm the current status, available variations and quantities before making arrangements.'),
    warranty_information = COALESCE(NULLIF(BTRIM(warranty_information), ''),
      'Where a manufacturer or supplier warranty applies, its coverage and conditions should be confirmed for the specific product before purchase. Keep any relevant proof of purchase.'),
    installation_information = COALESCE(NULLIF(BTRIM(installation_information), ''),
      'Installation requirements vary by product. Confirm dimensions, connections, compatibility and any specialist installation needs with a qualified professional before fitting.'),
    bulk_order_information = COALESCE(NULLIF(BTRIM(bulk_order_information), ''),
      'Contractors, plumbers, property teams and customers sourcing multiple items are welcome to enquire about quantities, product combinations and current supply arrangements.'),
    customer_support_information = COALESCE(NULLIF(BTRIM(customer_support_information), ''),
      'For product questions, specifications or assistance with an enquiry, contact the business using the details on the final page. Please include the relevant product name or PPM code.'),
    trust_points = CASE WHEN trust_points IS NULL OR trust_points = '[]'::jsonb
      THEN '["Clear product information","Convenient product discovery","Direct customer enquiries"]'::jsonb
      ELSE trust_points END,
    catalog_show_order_process = COALESCE(catalog_show_order_process, TRUE),
    catalog_show_delivery = COALESCE(catalog_show_delivery, TRUE),
    catalog_show_service_area = COALESCE(catalog_show_service_area, TRUE),
    catalog_show_payment = COALESCE(catalog_show_payment, TRUE),
    catalog_show_availability = COALESCE(catalog_show_availability, TRUE),
    catalog_show_warranty = COALESCE(catalog_show_warranty, TRUE),
    catalog_show_installation = COALESCE(catalog_show_installation, TRUE),
    catalog_show_returns = COALESCE(catalog_show_returns, TRUE),
    catalog_show_bulk_orders = COALESCE(catalog_show_bulk_orders, TRUE),
    catalog_show_customer_support = COALESCE(catalog_show_customer_support, TRUE),
    catalog_show_trust_points = COALESCE(catalog_show_trust_points, TRUE)
WHERE id=1;

-- Replace only the old starter cover image, never a business-customized image.
UPDATE business_settings
SET catalog_cover_image='https://cdn.pixabay.com/photo/2024/04/10/14/03/bathroom-8688132_1280.jpg'
WHERE id=1
  AND catalog_cover_image='https://cdn.pixabay.com/photo/2022/04/14/13/19/real-estate-7132373_1280.jpg';

ALTER TABLE business_settings
  ALTER COLUMN delivery_information SET DEFAULT 'Contact our team to discuss delivery or collection arrangements. Availability, timing and any applicable charges are confirmed for your location and order before you proceed.',
  ALTER COLUMN return_policy SET DEFAULT 'Please contact the business before returning or exchanging an item. The applicable product-condition, proof-of-purchase and supplier requirements will be confirmed for your order.',
  ALTER COLUMN service_area SET DEFAULT 'Please share your location when making an enquiry so the team can confirm whether the requested service or delivery arrangement is available in your area.';
