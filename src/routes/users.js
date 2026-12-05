const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const mongoose = require('mongoose');
const User = require('../models/User');
const Match = require('../models/Match');
const auth = require('../middleware/auth');
const { emitToUser } = require('../socket');
const { DEMO_AUTO_LIKE } = require('../config/env');
const { asyncHandler, HttpError } = require('../utils/http');

const { PUBLIC_FIELDS } = User;
const MAX_PHOTOS = 6;
const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const EXT_BY_MIME = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' };

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) =>
      cb(null, `${req.userId}-${crypto.randomBytes(6).toString('hex')}${EXT_BY_MIME[file.mimetype]}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    EXT_BY_MIME[file.mimetype]
      ? cb(null, true)
      : cb(new HttpError(400, 'Only JPG, PNG, WEBP or GIF images are allowed')),
});

const removeLocalPhoto = (photoPath) => {
  if (!photoPath || !photoPath.startsWith('/uploads/')) return;
  fs.unlink(path.join(UPLOAD_DIR, path.basename(photoPath)), () => {});
};

const router = express.Router();
router.use(auth);

// ---------- Own profile ----------

router.put(
  '/me',
  asyncHandler(async (req, res) => {
    const allowed = ['name', 'age', 'bio', 'gender', 'interestedIn'];
    const update = {};
    allowed.forEach((key) => {
      if (req.body[key] !== undefined) update[key] = req.body[key];
    });
    if (Array.isArray(req.body.interests)) {
      update.interests = req.body.interests
        .map((s) => String(s).trim().slice(0, 30))
        .filter(Boolean)
        .slice(0, 10);
    }
    const user = await User.findByIdAndUpdate(req.userId, update, { returnDocument: 'after', runValidators: true });
    if (!user) throw new HttpError(404, 'User not found');
    res.json({ user });
  })
);

router.post(
  '/me/photos',
  upload.single('photo'),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new HttpError(400, 'No photo uploaded');
    const user = await User.findById(req.userId);
    if (!user || user.photos.length >= MAX_PHOTOS) {
      fs.unlink(req.file.path, () => {});
      throw new HttpError(400, `You can have at most ${MAX_PHOTOS} photos`);
    }
    user.photos.push(`/uploads/${req.file.filename}`);
    await user.save();
    res.json({ user });
  })
);

router.put(
  '/me/photos/:index/primary',
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId);
    const i = Number(req.params.index);
    if (!user || !Number.isInteger(i) || i < 0 || i >= user.photos.length) {
      throw new HttpError(400, 'Invalid photo');
    }
    const [photo] = user.photos.splice(i, 1);
    user.photos.unshift(photo);
    await user.save();
    res.json({ user });
  })
);

router.delete(
  '/me/photos/:index',
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.userId);
    const i = Number(req.params.index);
    if (!user || !Number.isInteger(i) || i < 0 || i >= user.photos.length) {
      throw new HttpError(400, 'Invalid photo');
    }
    const [removed] = user.photos.splice(i, 1);
    await user.save();
    removeLocalPhoto(removed);
    res.json({ user });
  })
);

// Bring back everyone you swiped left on.
router.delete(
  '/me/passes',
  asyncHandler(async (req, res) => {
    await User.updateOne({ _id: req.userId }, { $set: { passes: [] } });
    res.json({ ok: true });
  })
);

// ---------- Discovery ----------

router.get(
  '/feed',
  asyncHandler(async (req, res) => {
    const me = await User.findById(req.userId).select('gender interestedIn likes passes');
    if (!me) throw new HttpError(401, 'Account no longer exists');

    const filter = {
      _id: { $nin: [me._id, ...me.likes, ...me.passes] },
      // They must be open to someone of my gender, too.
      interestedIn: { $in: ['everyone', me.gender] },
    };
    if (me.interestedIn !== 'everyone') filter.gender = me.interestedIn;

    const users = await User.aggregate([
      { $match: filter },
      { $sample: { size: 20 } },
      { $project: Object.fromEntries(PUBLIC_FIELDS.split(' ').map((f) => [f, 1])) },
    ]);
    res.json({ users });
  })
);

const getTarget = async (req) => {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id) || id === req.userId) throw new HttpError(400, 'Invalid user');
  const target = await User.findById(id).select(`${PUBLIC_FIELDS} isDemo`);
  if (!target) throw new HttpError(404, 'User not found');
  return target;
};

router.post(
  '/:id/like',
  asyncHandler(async (req, res) => {
    const target = await getTarget(req);
    await User.updateOne(
      { _id: req.userId },
      { $addToSet: { likes: target._id }, $pull: { passes: target._id } }
    );

    let likedBack = await User.exists({ _id: target._id, likes: req.userId });
    if (!likedBack && target.isDemo && DEMO_AUTO_LIKE) {
      await User.updateOne({ _id: target._id }, { $addToSet: { likes: req.userId } });
      likedBack = true;
    }
    if (!likedBack) return res.json({ matched: false });

    const pairKey = Match.pairKeyFor(req.userId, target._id);
    const match = await Match.findOneAndUpdate(
      { pairKey },
      { $setOnInsert: { pairKey, users: [req.userId, target._id] } },
      { upsert: true, returnDocument: 'after' }
    );

    const me = await User.findById(req.userId).select(PUBLIC_FIELDS);
    emitToUser(target._id, 'match', { matchId: match._id, user: me });
    return res.json({ matched: true, matchId: match._id, user: target });
  })
);

router.post(
  '/:id/pass',
  asyncHandler(async (req, res) => {
    const target = await getTarget(req);
    await User.updateOne(
      { _id: req.userId },
      { $addToSet: { passes: target._id }, $pull: { likes: target._id } }
    );
    res.json({ ok: true });
  })
);

module.exports = router;
