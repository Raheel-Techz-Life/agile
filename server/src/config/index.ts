import 'dotenv/config';

const DEV_SECRET = 'dev-only-change-me';
const num = (v: string | undefined, fallback: number) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : fallback;
};

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: num(process.env.PORT, 4000),
  mongoUri: process.env.MONGO_URI ?? 'mongodb://127.0.0.1:27017/bidshield',
  jwtSecret: process.env.JWT_SECRET || DEV_SECRET,
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  minIncrementPaise: num(process.env.MIN_INCREMENT_PAISE, 10000),
  /** A bid placed within this many seconds of the deadline pushes the deadline out to now + this window. 0 disables. */
  antiSnipeWindowSec: num(process.env.ANTI_SNIPE_WINDOW_SEC, 120),
  risk: {
    weights: { concentration: 0.4, repetition: 0.3, escalation: 0.3 },
    thresholds: { medium: 40, high: 70 },
    repetitionWindowSec: 60,
    version: 'v1.0'
  }
};

/** Refuses to run in production with a missing, default, or short JWT secret. Returns the problems found (empty = OK). */
export function configProblems(c: { env: string; jwtSecret: string }) {
  const problems: string[] = [];
  if (c.env === 'production') {
    if (c.jwtSecret === DEV_SECRET) problems.push('JWT_SECRET is not set (the development fallback cannot be used in production).');
    else if (c.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters in production.');
  }
  return problems;
}
