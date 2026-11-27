import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './pool.js';

const imageByCategory = {
  'taps-faucets': 'https://cdn.pixabay.com/photo/2023/11/07/13/57/faucet-8372443_1280.jpg',
  showers: 'https://cdn.pixabay.com/photo/2024/04/10/14/03/bathroom-8688132_1280.jpg',
  'bathroom-accessories': 'https://cdn.pixabay.com/photo/2017/03/26/01/17/bathtub-2174699_640.jpg',
  'plumbing-fittings': 'https://cdn.pixabay.com/photo/2016/11/29/03/53/architecture-1867187_1280.jpg',
  'pipes-drainage': 'https://cdn.pixabay.com/photo/2016/11/29/03/53/architecture-1867187_1280.jpg',
  'tools-hardware': 'https://cdn.pixabay.com/photo/2017/08/06/00/27/tools-2584486_1280.jpg',
  'kitchen-sinks': 'https://cdn.pixabay.com/photo/2023/11/07/13/57/faucet-8372443_1280.jpg'
};

const categories = [
  ['Taps & Faucets','taps-faucets','Kitchen and bathroom taps, mixers and water-control fittings.'],
  ['Showers & Shower Systems','showers','Shower fittings and bathroom shower inspiration.'],
  ['Bathroom Accessories','bathroom-accessories','Finishing details and useful bathroom accessories.'],
  ['Plumbing Fittings','plumbing-fittings','Everyday plumbing connectors, valves and installation fittings.'],
  ['Pipes & Drainage','pipes-drainage','Pipework and drainage essentials for plumbing projects.'],
  ['Tools & Hardware','tools-hardware','Practical tools and hardware for installation and maintenance.'],
  ['Kitchen Sinks','kitchen-sinks','Kitchen sink styles and related fittings.']
];

/** Seeds the admin account, editable business profile and starter categories. No products are created. */
async function seed() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD || 'programmer', 12);
    await client.query(`INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'owner') ON CONFLICT(email) DO UPDATE SET name=EXCLUDED.name,password_hash=EXCLUDED.password_hash`, [process.env.ADMIN_NAME || 'Brian Mutugi', process.env.ADMIN_EMAIL || 'admin@pastelpro.com', passwordHash]);
    await client.query(`INSERT INTO business_settings(id,business_name,tagline,location,service_area,phone,whatsapp,email,website,introduction,mission,cover_title,cover_subtitle,hero_image,catalog_intro,catalog_closing,trust_points,footer_description,logo_url,favicon_url) VALUES(1,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19) ON CONFLICT(id) DO NOTHING`, [
      process.env.BUSINESS_NAME || 'Pastel Pro Merchants', process.env.BUSINESS_TAGLINE || 'Hardware & Plumbing Solutions', process.env.BUSINESS_LOCATION || 'Nairobi, Kenya', process.env.BUSINESS_SERVICE_AREA || 'Please enquire to confirm service and delivery coverage.', process.env.BUSINESS_PHONE || '0721589043', process.env.BUSINESS_WHATSAPP || '+254721589043', process.env.BUSINESS_EMAIL || '87brianmutugi@gmail.com', process.env.BUSINESS_WEBSITE || 'https://pastelpro.co.ke',
      process.env.BUSINESS_INTRO || 'Pastel Pro Merchants is a hardware and plumbing product destination focused on making product discovery clear and convenient. Explore product collections, review available information and contact the business to confirm specifications, availability and suitability for your project. This profile can be edited at any time from the administration workspace.',
      process.env.BUSINESS_MISSION || 'To make discovering hardware and plumbing products easier through organized product information, a convenient digital catalog and helpful customer communication.',
      process.env.BUSINESS_COVER_TITLE || 'Build Better. Live Smarter.', process.env.BUSINESS_COVER_SUBTITLE || 'Explore hardware and plumbing essentials for construction, renovation, installation and property improvement.', process.env.BUSINESS_HERO_IMAGE || '',
      process.env.BUSINESS_CATALOG_INTRO || 'Explore the collections, discover relevant product options and contact the team to discuss your project requirements.',
      process.env.BUSINESS_CATALOG_CLOSING || 'Thank you for exploring Pastel Pro Merchants. Contact the team to confirm product information and availability.',
      JSON.stringify(['Clear product information','Convenient product discovery','Direct customer enquiries']),
      process.env.BUSINESS_FOOTER_DESCRIPTION || 'Explore hardware and plumbing products for construction, renovation, installation and everyday property improvement.',
      process.env.BUSINESS_LOGO_URL || '', process.env.BUSINESS_FAVICON_URL || ''
    ]);
    for (let index = 0; index < categories.length; index += 1) {
      const [name, slug, description] = categories[index];
      await client.query(`INSERT INTO categories(name,slug,description,image_url,sort_order) VALUES($1,$2,$3,$4,$5) ON CONFLICT(slug) DO NOTHING`, [name, slug, description, imageByCategory[slug], index + 1]);
    }
    const productCount = Number((await client.query('SELECT COUNT(*)::int AS count FROM products')).rows[0].count);
    await client.query('COMMIT');
    console.log(`[database] Seed complete. ${categories.length} categories; ${productCount} products currently in the catalog (no demo products inserted).`);
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); await pool.end(); }
}
seed().catch((error) => { console.error('[database] Seed failed:', error); process.exitCode = 1; });
