import { describe, it, expect } from 'vitest';
import { configProblems } from '../src/config/index.js';

describe('config guard', () => {
  it('allows the development secret outside production', () => {
    expect(configProblems({ env: 'development', jwtSecret: 'dev-only-change-me' })).toEqual([]);
  });
  it('refuses the development or a short secret in production', () => {
    expect(configProblems({ env: 'production', jwtSecret: 'dev-only-change-me' })).toHaveLength(1);
    expect(configProblems({ env: 'production', jwtSecret: 'short' })).toHaveLength(1);
    expect(configProblems({ env: 'production', jwtSecret: 'x'.repeat(32) })).toEqual([]);
  });
});
