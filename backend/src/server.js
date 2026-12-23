const env = require('./config/env');
const { connectDB, flushSave } = require('./config/db');
const { seedSampleData, seedUsersIfEmpty, seedSettingsIfEmpty } = require('./services/seedService');
const app = require('./app');

async function start() {
  const mode = await connectDB();
  await seedUsersIfEmpty();
  await seedSettingsIfEmpty();
  const seedResult = await seedSampleData({ reset: false });
  if (seedResult.seeded) {
    console.log(`[SEED] ${seedResult.message}`);
  }
  flushSave();

  const server = app.listen(env.PORT, () => {
    console.log('=======================================================');
    console.log('  StockSense AI — Inventory & Expiry Control Engine');
    console.log(`  API Server:  http://localhost:${env.PORT}/api`);
    console.log(`  Health:      http://localhost:${env.PORT}/api/health`);
    console.log(`  DB Mode:     ${mode === 'mongo' ? 'MongoDB (Mongoose)' : 'Persisted JSON Store (Mongo-ready)'}`);
    console.log(`  AI Service:  ${env.AI_SERVICE_URL}`);
    console.log('=======================================================');
  });

  process.on('SIGINT', () => {
    flushSave();
    server.close(() => process.exit(0));
  });
  process.on('SIGTERM', () => {
    flushSave();
    server.close(() => process.exit(0));
  });
}

start().catch((err) => {
  console.error('[FATAL] Failed to start server:', err);
  process.exit(1);
});
