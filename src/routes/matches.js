const express = require('express');
const mongoose = require('mongoose');
const Match = require('../models/Match');
const Message = require('../models/Message');
const User = require('../models/User');
const auth = require('../middleware/auth');
const { emitToUser } = require('../socket');
const { asyncHandler, HttpError } = require('../utils/http');

const { PUBLIC_FIELDS } = User;
const router = express.Router();
router.use(auth);

// Shape a match for the current user: who is on the other side, and the last message.
const present = (match, userId) => ({
  _id: match._id,
  createdAt: match.createdAt,
  updatedAt: match.updatedAt,
  lastMessage: match.lastMessage?.text ? match.lastMessage : null,
  user: match.users.find((u) => u && String(u._id) !== userId) || null,
});

const findMyMatch = async (req) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Match not found');
  const match = await Match.findOne({ _id: req.params.id, users: req.userId });
  if (!match) throw new HttpError(404, 'Match not found');
  return match;
};

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const matches = await Match.find({ users: req.userId })
      .sort({ updatedAt: -1 })
      .populate('users', PUBLIC_FIELDS)
      .lean();
    res.json({ matches: matches.map((m) => present(m, req.userId)).filter((m) => m.user) });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const match = await findMyMatch(req);
    await match.populate('users', PUBLIC_FIELDS);
    res.json({ match: present(match.toObject(), req.userId) });
  })
);

router.get(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const match = await findMyMatch(req);
    const messages = await Message.find({ match: match._id }).sort({ createdAt: -1 }).limit(200);
    res.json({ messages: messages.reverse() });
  })
);

router.post(
  '/:id/messages',
  asyncHandler(async (req, res) => {
    const match = await findMyMatch(req);
    const text = String(req.body?.text || '').trim();
    if (!text) throw new HttpError(400, 'Message cannot be empty');
    if (text.length > 1000) throw new HttpError(400, 'Message is too long (max 1000 characters)');

    const message = await Message.create({ match: match._id, sender: req.userId, text });
    match.lastMessage = { text, sender: req.userId, createdAt: message.createdAt };
    await match.save();

    match.users.forEach((u) => emitToUser(u, 'message', message.toJSON()));
    res.status(201).json({ message });
  })
);

// Unmatch: remove the match and its chat; neither person shows up for the other again.
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const match = await findMyMatch(req);
    const [a, b] = match.users;
    await Promise.all([
      Message.deleteMany({ match: match._id }),
      Match.deleteOne({ _id: match._id }),
      User.updateOne({ _id: a }, { $pull: { likes: b }, $addToSet: { passes: b } }),
      User.updateOne({ _id: b }, { $pull: { likes: a }, $addToSet: { passes: a } }),
    ]);
    match.users.forEach((u) => emitToUser(u, 'unmatch', { matchId: String(match._id) }));
    res.json({ ok: true });
  })
);

module.exports = router;
