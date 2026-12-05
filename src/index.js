const env = require('./config/env');
const fs = require('fs');
const http = require('http');
const path = require('path');
const cors = require('cors');
const express = require('express');
const connectDB = require('./config/db');
const { initSocket } = require('./socket');

const app = express();
const server = http.createServer(app);

app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads'), { maxAge: '7d' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/users', require('./routes/users'));
app.use('/api/matches', require('./routes/matches'));
app.use('/api', (_req, res) => res.status(404).json({ message: 'Not found' }));

// In production, serve the built React app from the same origin.
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (env.NODE_ENV === 'production' && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  let status = err.status || 500;
  let { message } = err;
  if (err.name === 'ValidationError' || err.name === 'CastError') status = 400;
  if (err.name === 'MulterError') {
    status = 400;
    if (err.code === 'LIMIT_FILE_SIZE') message = 'Photo must be smaller than 5 MB';
  }
  if (err.code === 11000) {
    status = 409;
    message = 'That already exists';
  }
  if (status >= 500) {
    console.error(err);
    message = 'Something went wrong';
  }
  res.status(status).json({ message });
});

initSocket(server, env.CLIENT_URL);

connectDB(env.MONGO_URI)
  .then(() => {
    server.listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}`));
  })
  .catch((err) => {
    console.error('Could not connect to MongoDB:', err.message);
    process.exit(1);
  });
