import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { User } from '../models/index.js';

export interface AuthedRequest extends Request { user?: { id: string; role: 'user' | 'admin'; name: string } }

export async function attachUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token = req.cookies?.token;
  if (token) {
    try {
      const p = jwt.verify(token, config.jwtSecret) as { sub: string };
      const u = await User.findById(p.sub);
      if (u) req.user = { id: String(u._id), role: u.role, name: u.name };
    } catch { /* invalid token => anonymous */ }
  }
  next();
}
export const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) =>
  req.user ? next() : res.status(401).json({ error: 'Authentication required.' });
export const requireAdmin = (req: AuthedRequest, res: Response, next: NextFunction) =>
  !req.user ? res.status(401).json({ error: 'Authentication required.' }) : req.user.role !== 'admin' ? res.status(403).json({ error: 'Administrator access required.' }) : next();
