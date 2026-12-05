const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { JWT_SECRET } = require('./config/env');
const Match = require('./models/Match');

let io = null;

function initSocket(server, origins) {
  io = new Server(server, { cors: { origin: origins, credentials: true } });

  io.use((socket, next) => {
    try {
      const { id } = jwt.verify(socket.handshake.auth?.token, JWT_SECRET);
      socket.userId = String(id);
      next();
    } catch {
      next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`user:${socket.userId}`);

    // "typing" goes only to the other person in a match the sender belongs to.
    socket.on('typing', async ({ matchId } = {}) => {
      if (!mongoose.isValidObjectId(matchId)) return;
      try {
        const match = await Match.findOne({ _id: matchId, users: socket.userId }).select('users').lean();
        if (!match) return;
        match.users
          .filter((u) => String(u) !== socket.userId)
          .forEach((u) => io.to(`user:${u}`).emit('typing', { matchId, from: socket.userId }));
      } catch (err) {
        console.error('typing event failed:', err.message);
      }
    });
  });

  return io;
}

function emitToUser(userId, event, payload) {
  // Round-trip through JSON so Mongoose docs / ObjectIds arrive as plain objects and strings.
  if (io) io.to(`user:${userId}`).emit(event, JSON.parse(JSON.stringify(payload)));
}

module.exports = { initSocket, emitToUser };
