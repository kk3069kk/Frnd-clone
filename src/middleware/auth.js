const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');

module.exports = function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Not authenticated' });

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId = String(payload.id);
    return next();
  } catch {
    return res.status(401).json({ message: 'Session expired, please log in again' });
  }
};
