const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const env = require('./env');

const state = {
  mode: 'json', // 'mongo' | 'json'
  connected: false,
  data: {},
  saveTimer: null,
};

const COLLECTIONS = [
  'users',
  'suppliers',
  'products',
  'batches',
  'stockmovements',
  'purchaseorders',
  'alerts',
  'forecastsnapshots',
  'settings',
];

function genId() {
  return crypto.randomBytes(12).toString('hex');
}

function loadJsonStore() {
  const dir = path.dirname(env.DATA_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(env.DATA_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(env.DATA_FILE, 'utf8'));
      state.data = {};
      COLLECTIONS.forEach((c) => {
        state.data[c] = Array.isArray(parsed[c]) ? parsed[c] : [];
      });
      return;
    } catch (err) {
      console.warn('[DB] Failed to parse existing JSON store, initializing fresh:', err.message);
    }
  }
  state.data = {};
  COLLECTIONS.forEach((c) => {
    state.data[c] = [];
  });
}

function persistJsonStore() {
  try {
    const dir = path.dirname(env.DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(env.DATA_FILE, JSON.stringify(state.data, null, 2), 'utf8');
  } catch (err) {
    console.error('[DB] Failed to persist JSON store:', err.message);
  }
}

function scheduleSave() {
  if (env.IS_VERCEL) {
    persistJsonStore();
    return;
  }
  if (state.saveTimer) clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(() => {
    persistJsonStore();
    state.saveTimer = null;
  }, 40);
}

function flushSave() {
  if (state.saveTimer) {
    clearTimeout(state.saveTimer);
    state.saveTimer = null;
  }
  if (state.mode === 'json') persistJsonStore();
}

async function connectDB() {
  if (!env.FORCE_JSON_STORE) {
    try {
      await mongoose.connect(env.MONGO_URI, {
        serverSelectionTimeoutMS: 2500,
        connectTimeoutMS: 2500,
      });
      state.mode = 'mongo';
      state.connected = true;
      console.log(`[DB] Connected to MongoDB at ${env.MONGO_URI}`);
      return state.mode;
    } catch (err) {
      console.warn(`[DB] MongoDB not reachable (${err.message}).`);
      console.warn(`[DB] Activating persisted JSON store mirroring Mongoose schemas at ${env.DATA_FILE}`);
    }
  } else {
    console.log(`[DB] FORCE_JSON_STORE=true — using persisted JSON store at ${env.DATA_FILE}`);
  }

  loadJsonStore();
  state.mode = 'json';
  state.connected = true;
  return state.mode;
}

function getMode() {
  return state.mode;
}

function isMongo() {
  return state.mode === 'mongo';
}

function getCollection(name) {
  if (!state.data[name]) state.data[name] = [];
  return state.data[name];
}

function setCollection(name, items) {
  state.data[name] = items;
  scheduleSave();
}

module.exports = {
  connectDB,
  getMode,
  isMongo,
  getCollection,
  setCollection,
  scheduleSave,
  flushSave,
  genId,
  COLLECTIONS,
};
