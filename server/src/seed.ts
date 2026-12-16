import mongoose from 'mongoose';
import argon2 from 'argon2';
import { config } from './config/index.js';
import { User } from './models/index.js';
const email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD;
if (!email || !password || password.length < 8) { console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) in server/.env'); process.exit(1); }
await mongoose.connect(config.mongoUri); await User.syncIndexes();
await User.updateOne({ email: email.toLowerCase() }, { $set: { name: 'Administrator', role: 'admin', passwordHash: await argon2.hash(password, { type: argon2.argon2id }) } }, { upsert: true });
console.log(`Admin ready: ${email}`); await mongoose.disconnect();
