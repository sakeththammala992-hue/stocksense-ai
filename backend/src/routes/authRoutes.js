const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const env = require('../config/env');
const { User } = require('../models');
const asyncHandler = require('../utils/asyncHandler');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(6).max(100),
  role: z.enum(['admin', 'inventory_manager', 'staff', 'viewer']).optional(),
  department: z.string().max(60).optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function signToken(user) {
  return jwt.sign(
    { id: String(user._id), email: user.email, role: user.role },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

function sanitizeUser(user) {
  const { passwordHash, ...safe } = user;
  return safe;
}

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await User.findOne({ email: body.email.toLowerCase() }).lean();
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.active === false) {
      return res.status(403).json({ error: 'This account has been deactivated.' });
    }
    const token = signToken(user);
    res.json({ token, user: sanitizeUser(user) });
  })
);

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: body.email.toLowerCase() }).lean();
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const count = await User.countDocuments();
    // Self-registration defaults to 'viewer' unless first user in an empty DB
    const assignedRole = count === 0 ? 'admin' : 'viewer';
    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      name: body.name,
      email: body.email.toLowerCase(),
      passwordHash,
      role: assignedRole,
      department: body.department || 'Operations',
      isSample: false,
    });
    const token = signToken(user);
    res.status(201).json({ token, user: sanitizeUser(user.toObject ? user.toObject() : user) });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({ user: req.user });
  })
);

router.get(
  '/users',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const users = await User.find({}).select('-passwordHash').sort({ createdAt: -1 }).lean();
    res.json({ users });
  })
);

router.post(
  '/users',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: body.email.toLowerCase() }).lean();
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await User.create({
      name: body.name,
      email: body.email.toLowerCase(),
      passwordHash,
      role: body.role || 'staff',
      department: body.department || 'Operations',
      isSample: false,
    });
    res.status(201).json({ user: sanitizeUser(user.toObject ? user.toObject() : user) });
  })
);

router.patch(
  '/users/:id',
  authenticate,
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const patchSchema = z.object({
      role: z.enum(['admin', 'inventory_manager', 'staff', 'viewer']).optional(),
      active: z.boolean().optional(),
      department: z.string().max(60).optional(),
    });
    const updates = patchSchema.parse(req.body);
    const user = await User.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true }).lean();
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json({ user: sanitizeUser(user) });
  })
);

module.exports = router;
