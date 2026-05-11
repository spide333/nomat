import { config as loadDotenv } from 'dotenv';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
loadDotenv({ path: join(__dirname, '..', '..', '..', '.env.local') });

import { createClient } from '@supabase/supabase-js';

async function main() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing');
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { count, error } = await sb.from('songs').select('id', { count: 'exact', head: true });
  if (error) {
    console.error('FAIL:', error.message);
    process.exit(1);
  }
  console.log(`OK: songs table exists, row count = ${count}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
