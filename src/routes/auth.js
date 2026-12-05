const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config/env');
const { asyncHandler, HttpError } = require('../utils/http');

const router = express.Router();

const signToken = (id) => jwt.sign({ id: String(id) }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { name, email, password, age, gender, interestedIn } = req.body || {};
    if (!name || !email || !password || !age || !gender) {
      throw new HttpError(400, 'Please fill in all required fields');
    }
    if (String(password).length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
    if (Number(age) < 18) throw new HttpError(400, 'You must be 18 or older to join');

    const normalizedEmail = String(email).toLowerCase().trim();
    if (await User.exists({ email: normalizedEmail })) {
      throw new HttpError(409, 'An account with this email already exists');
    }

    const user = await User.create({
      name,
      email: normalizedEmail,
      password: String(password),
      age: Number(age),
      gender,
      interestedIn: interestedIn || 'everyone',
    });
    res.status(201).json({ token: signToken(user._id), user });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) throw new HttpError(400, 'Email and password are required');

    const user = await User.findOne({ email: String(email).toLowerCase().trim() }).select('+password');
    if (!user || !(await user.comparePassword(String(password)))) {
      throw new HttpError(401, 'Invalid email or password');
    }
    res.json({ token: signToken(user._id), user });
  })
);

router.get(
  '/me',
  auth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId);
    if (!user) throw new HttpError(401, 'Account no longer exists');
    res.json({ user });
  })
);

module.exports = router;
