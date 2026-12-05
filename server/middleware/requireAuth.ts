import { NextFunction, Request, Response } from 'express';
import { verifyAuthToken } from '../auth/token';
import { prisma } from '../db';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: string;
      };
    }
  }
}

export const requireAuth = async (req: Request, res: Response, next: NextFunction) => {
  const authorization = req.get('authorization');
  const [scheme, token] = authorization?.split(' ') ?? [];

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Authentication is required' });
  }

  const payload = verifyAuthToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }

  try {
    const account = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { isActive: true, role: true },
    });

    if (!account) {
      return res.status(401).json({ error: 'Invalid or expired authentication token' });
    }

    if (account.isActive === false) {
      return res.status(403).json({ error: 'This account has been deactivated. Please contact an administrator.' });
    }

    req.user = { id: payload.userId, role: account.role };
    next();
  } catch (error) {
    next(error);
  }
};
