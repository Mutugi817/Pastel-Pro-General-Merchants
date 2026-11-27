import 'dotenv/config';
import { getStorageInfo, verifyStorageProvider } from '../src/utils/storage.js';

try {
  const info = getStorageInfo();
  console.log(`Selected image provider: ${info.provider}`);
  const result = await verifyStorageProvider();
  console.log(`OK: ${result.message}`);
  console.log('Configured provider flags:', JSON.stringify(info.configuredProviders));
} catch (error) {
  console.error(`Image provider check failed: ${error.message}`);
  process.exitCode = 1;
}
