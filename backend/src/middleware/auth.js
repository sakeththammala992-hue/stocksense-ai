const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { User } = require('../models');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }
    const token = authHeader.slice(7).trim();
    const decoded = jwt.verify(token, env.JWT_SECRET);
    let user = await User.findById(decoded.id).select('-passwordHash').lean();
    // Resilient lookup for tokens issued across serverless JSON-store cold starts
    if (!user && decoded.email) {
      user = await User.findOne({ email: String(decoded.email).toLowerCase() }).select('-passwordHash').lean();
    }
    if (!user || user.active === false) {
      return res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    }
    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token.' });
  }
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Role '${req.user.role}' does not have permission for this action.`,
        requiredRoles: allowedRoles,
      });
    }
    next();
  };
}

module.exports = { authenticate, authorize };
