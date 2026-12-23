const { connectDB, flushSave } = require('../config/db');
const { seedSampleData } = require('../services/seedService');

async function main() {
  const reset = process.argv.includes('--reset');
  await connectDB();
  const res = await seedSampleData({ reset });
  flushSave();
  console.log('[SEED RESULT]', res);
  process.exit(0);
}

main().catch((err) => {
  console.error('[SEED ERROR]', err);
  process.exit(1);
});
