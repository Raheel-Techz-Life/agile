// Starts a throwaway in-memory MongoDB (no install needed; data is lost on exit), seeds demo data, then starts the API.
import { MongoMemoryServer } from 'mongodb-memory-server';
const mongod = await MongoMemoryServer.create();
process.env.MONGO_URI = mongod.getUri('bidshield');
console.log('In-memory MongoDB at', process.env.MONGO_URI);
const { shutdownHooks } = await import('./server.js');
shutdownHooks.push(() => mongod.stop());
const { seedDemoData } = await import('./demo-seed.js');
await seedDemoData();
