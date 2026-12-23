const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const env = require('./config/env');
const { getMode } = require('./config/db');
const { notFound, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/authRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const productRoutes = require('./routes/productRoutes');
const batchRoutes = require('./routes/batchRoutes');
const expiryRoutes = require('./routes/expiryRoutes');
const replenishmentRoutes = require('./routes/replenishmentRoutes');
const forecastRoutes = require('./routes/forecastRoutes');
const advisorRoutes = require('./routes/advisorRoutes');
const supplierRoutes = require('./routes/supplierRoutes');
const purchaseOrderRoutes = require('./routes/purchaseOrderRoutes');
const movementRoutes = require('./routes/movementRoutes');
const reportRoutes = require('./routes/reportRoutes');
const alertRoutes = require('./routes/alertRoutes');
const settingRoutes = require('./routes/settingRoutes');

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));
app.use(morgan('dev'));

app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'StockSense AI Backend API',
    health: '/api/health',
    dbMode: getMode(),
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'StockSense AI Backend API',
    dbMode: getMode(),
    aiServiceUrl: env.AI_SERVICE_URL,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/products', productRoutes);
app.use('/api/batches', batchRoutes);
app.use('/api/expiry', expiryRoutes);
app.use('/api/replenishment', replenishmentRoutes);
app.use('/api/forecast', forecastRoutes);
app.use('/api/advisor', advisorRoutes);
app.use('/api/suppliers', supplierRoutes);
app.use('/api/purchase-orders', purchaseOrderRoutes);
app.use('/api/movements', movementRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/settings', settingRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
