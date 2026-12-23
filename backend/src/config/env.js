const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const isVercel = Boolean(process.env.VERCEL);
const hasExplicitMongo = Boolean(process.env.MONGO_URI && process.env.MONGO_URI.trim());

module.exports = {
  PORT: Number(process.env.PORT) || 5050,
  NODE_ENV: process.env.NODE_ENV || (isVercel ? 'production' : 'development'),
  IS_VERCEL: isVercel,
  MONGO_URI: hasExplicitMongo ? process.env.MONGO_URI.trim() : 'mongodb://127.0.0.1:27017/stocksense',
  FORCE_JSON_STORE:
    process.env.FORCE_JSON_STORE === 'true' || (isVercel && !hasExplicitMongo),
  JWT_SECRET: process.env.JWT_SECRET || 'stocksense_dev_secret_change_in_production_2026',
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8050',
  NVIDIA_API_KEY: (process.env.NVIDIA_API_KEY || '').trim(),
  NVIDIA_BASE_URL: (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').trim(),
  NVIDIA_MODEL: (process.env.NVIDIA_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b').trim(),
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5180',
  DATA_FILE: isVercel
    ? '/tmp/stocksense-db.json'
    : path.resolve(__dirname, '../../data/db.json'),
};
