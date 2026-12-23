const { connectDB, flushSave } = require('../src/config/db');
const { seedSampleData, seedUsersIfEmpty, seedSettingsIfEmpty } = require('../src/services/seedService');
const app = require('../src/app');

let initPromise = null;

async function ensureInitialized() {
  if (!initPromise) {
    initPromise = (async () => {
      await connectDB();
      await seedUsersIfEmpty();
      await seedSettingsIfEmpty();
      await seedSampleData({ reset: false });
      flushSave();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

module.exports = async (req, res) => {
  await ensureInitialized();
  return app(req, res);
};
