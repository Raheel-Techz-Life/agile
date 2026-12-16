import type { TestProject } from 'vitest/node';
import { MongoMemoryServer } from 'mongodb-memory-server';

declare module 'vitest' { export interface ProvidedContext { mongoUri: string } }

let mongod: MongoMemoryServer | undefined;
export async function setup(project: TestProject) {
  // TEST_MONGO_URI lets CI or a developer run against a real server. The database named in it is DROPPED by the tests.
  let uri = process.env.TEST_MONGO_URI;
  if (!uri) { mongod = await MongoMemoryServer.create(); uri = mongod.getUri('bidshield_test'); }
  project.provide('mongoUri', uri);
}
export async function teardown() { await mongod?.stop(); }
