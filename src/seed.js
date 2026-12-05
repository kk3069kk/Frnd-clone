// Creates demo profiles so the swipe deck has people in it.
// Run with: npm run seed   (re-running replaces the old demo profiles)
const env = require('./config/env');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const User = require('./models/User');
const Match = require('./models/Match');
const Message = require('./models/Message');

const DEMO_PASSWORD = 'password123';
const portrait = (kind, n) => `https://randomuser.me/api/portraits/${kind}/${n}.jpg`;

const people = [
  ['Aanya', 24, 'female', 'Chai over coffee, always. Weekend trekker and amateur potter.', ['Trekking', 'Pottery', 'Chai']],
  ['Meera', 27, 'female', 'Product designer. Will judge your font choices, kindly.', ['Design', 'Museums', 'Indie music']],
  ['Riya', 25, 'female', 'Learning to surf, failing gracefully. Dog person.', ['Surfing', 'Dogs', 'Beach']],
  ['Isha', 29, 'female', 'Doctor by day, baker by night. Ask me about sourdough.', ['Baking', 'Running', 'Podcasts']],
  ['Sara', 26, 'female', 'Bookshop regular. Let us argue about the ending.', ['Books', 'Poetry', 'Cafes']],
  ['Kavya', 23, 'female', 'Classical dancer who also loves heavy metal.', ['Dance', 'Concerts', 'Travel']],
  ['Nina', 28, 'female', 'Climbing walls and the corporate ladder.', ['Climbing', 'Startups', 'Yoga']],
  ['Zoya', 30, 'female', 'Street food explorer. I know the best momos in town.', ['Food', 'Photography', 'Cycling']],
  ['Arjun', 27, 'male', 'Software engineer who cooks a mean biryani.', ['Cooking', 'Cricket', 'Gaming']],
  ['Kabir', 29, 'male', 'Guitarist in a band nobody has heard of (yet).', ['Music', 'Gigs', 'Vinyl']],
  ['Rohan', 25, 'male', 'Marathoner. Looking for someone to split dessert with after.', ['Running', 'Fitness', 'Desserts']],
  ['Vikram', 31, 'male', 'Architect. I will point at buildings and tell you facts.', ['Architecture', 'Sketching', 'Travel']],
  ['Dev', 26, 'male', 'Stand-up comedy open mics every Thursday. Come heckle.', ['Comedy', 'Theatre', 'Board games']],
  ['Aditya', 28, 'male', 'Plant dad of 23. Each has a name.', ['Plants', 'Gardening', 'Tea']],
  ['Sam', 24, 'male', 'Photographer chasing golden hour across the country.', ['Photography', 'Road trips', 'Film']],
  ['Neil', 30, 'male', 'Chess, chai and long walks. In that order.', ['Chess', 'Walking', 'History']],
];

async function seed() {
  await connectDB(env.MONGO_URI);

  const oldDemo = await User.find({ isDemo: true }).select('_id').lean();
  const oldIds = oldDemo.map((u) => u._id);
  if (oldIds.length) {
    const oldMatches = await Match.find({ users: { $in: oldIds } }).select('_id').lean();
    await Message.deleteMany({ match: { $in: oldMatches.map((m) => m._id) } });
    await Match.deleteMany({ _id: { $in: oldMatches.map((m) => m._id) } });
    await User.deleteMany({ _id: { $in: oldIds } });
  }

  const password = await bcrypt.hash(DEMO_PASSWORD, 10);
  const counters = { female: 10, male: 10 };
  const docs = people.map(([name, age, gender, bio, interests], i) => {
    const kind = gender === 'female' ? 'women' : 'men';
    const n = counters[gender]++;
    return {
      name,
      age,
      gender,
      bio,
      interests,
      interestedIn: 'everyone',
      email: `demo${i + 1}@example.com`,
      password, // already hashed: insertMany does not run the save hook
      photos: [portrait(kind, n), portrait(kind, n + 40)],
      isDemo: true,
    };
  });
  await User.insertMany(docs);

  console.log(`Seeded ${docs.length} demo profiles.`);
  console.log(`Log in as any of them: demo1@example.com ... demo${docs.length}@example.com / ${DEMO_PASSWORD}`);
}

seed()
  .catch((err) => {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
