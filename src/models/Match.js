const mongoose = require('mongoose');

const { ObjectId } = mongoose.Schema.Types;

const matchSchema = new mongoose.Schema(
  {
    users: [{ type: ObjectId, ref: 'User', required: true }],
    // Sorted "idA_idB" so a pair can only ever have one match document.
    pairKey: { type: String, required: true, unique: true },
    lastMessage: {
      text: String,
      sender: { type: ObjectId, ref: 'User' },
      createdAt: Date,
    },
  },
  { timestamps: true }
);

matchSchema.index({ users: 1, updatedAt: -1 });

matchSchema.statics.pairKeyFor = (a, b) => [String(a), String(b)].sort().join('_');

module.exports = mongoose.model('Match', matchSchema);
