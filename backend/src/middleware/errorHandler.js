function notFound(req, res) {
  res.status(404).json({ error: `API route not found: ${req.method} ${req.originalUrl}` });
}

function errorHandler(err, req, res, next) {
  console.error(`[API ERROR] ${req.method} ${req.originalUrl}:`, err.message);

  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: err.errors.map((e) => ({ field: e.path.join('.'), message: e.message })),
    });
  }

  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'field';
    return res.status(409).json({ error: `A record with that ${field} already exists.` });
  }

  if (err.name === 'CastError') {
    return res.status(400).json({ error: `Invalid identifier format for ${err.path}.` });
  }

  const status = err.statusCode || err.status || 500;
  const payload = { error: err.message || 'Internal server error' };
  if (err.blockedExpiredBatches) payload.blockedExpiredBatches = err.blockedExpiredBatches;
  if (err.plan) payload.plan = err.plan;
  res.status(status).json(payload);
}

module.exports = { notFound, errorHandler };
