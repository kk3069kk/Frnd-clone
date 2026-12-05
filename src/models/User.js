const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { ObjectId } = mongoose.Schema.Types;

// Fields that are safe to show to other users.
const PUBLIC_FIELDS = 'name age gender bio photos interests';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 50 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6, select: false },
    age: { type: Number, required: true, min: 18, max: 100 },
    gender: { type: String, enum: ['male', 'female', 'other'], required: true },
    interestedIn: { type: String, enum: ['male', 'female', 'everyone'], default: 'everyone' },
    bio: { type: String, maxlength: 500, default: '' },
    photos: { type: [String], default: [] },
    interests: { type: [String], default: [] },
    likes: [{ type: ObjectId, ref: 'User' }],
    passes: [{ type: ObjectId, ref: 'User' }],
    isDemo: { type: Boolean, default: false },
  },
  { timestamps: true }
);

userSchema.index({ gender: 1, interestedIn: 1 });

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.comparePassword = function comparePassword(plain) {
  return bcrypt.compare(plain, this.password);
};

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.password;
    delete ret.likes;
    delete ret.passes;
    delete ret.isDemo;
    delete ret.__v;
    return ret;
  },
});

const User = mongoose.model('User', userSchema);
module.exports = User;
module.exports.PUBLIC_FIELDS = PUBLIC_FIELDS;
