import mongoose from 'mongoose';
import { config, configProblems } from './config/index.js';
import { createApp } from './app.js';
import { closeAllExpired } from './services/auctions.js';

const problems = configProblems(config);
if (problems.length) { for (const p of problems) console.error(`Config error: ${p}`); process.exit(1); }
if (config.jwtSecret === 'dev-only-change-me') console.warn('Warning: using the development JWT secret. Set JWT_SECRET in server/.env.');

await mongoose.connect(config.mongoUri);
await Promise.all(Object.values(mongoose.models).map(m => m.syncIndexes()));
await closeAllExpired(); // reconcile anything that expired while the server was down
const sweep = setInterval(() => closeAllExpired().catch(e => console.error('closure sweep failed:', e.message)), 10_000); // auctions also close lazily on every read; this bounds how late an unwatched auction closes
const server = createApp().listen(config.port, () => console.log(`BidShield API on :${config.port}`));

/** Extra cleanup to run on shutdown (dev-memory registers the in-memory DB here). */
export const shutdownHooks: Array<() => Promise<unknown>> = [];
let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return; stopping = true;
  console.log(`${signal} received, shutting down…`);
  clearInterval(sweep);
  server.close();
  await mongoose.disconnect().catch(() => {});
  for (const hook of shutdownHooks) await hook().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
