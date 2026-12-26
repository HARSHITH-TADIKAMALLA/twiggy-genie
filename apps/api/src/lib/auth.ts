import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { PublicUser, User } from '../db/schema.js';

const BCRYPT_ROUNDS = 10;

export interface AuthTokenPayload {
  sub: string;
  email: string;
  isEvalUser: boolean;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signAuthToken(
  payload: AuthTokenPayload,
  secret: string,
  expiresIn: jwt.SignOptions['expiresIn'] = '7d'
): string {
  return jwt.sign(payload, secret, { expiresIn });
}

export function verifyAuthToken(token: string, secret: string): AuthTokenPayload {
  const decoded = jwt.verify(token, secret);
  if (
    typeof decoded !== 'object' ||
    decoded === null ||
    typeof decoded.sub !== 'string' ||
    typeof decoded.email !== 'string'
  ) {
    throw new Error('Invalid token payload');
  }
  return {
    sub: decoded.sub,
    email: decoded.email,
    isEvalUser: Boolean((decoded as Record<string, unknown>).isEvalUser),
  };
}

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _omitted, ...publicUser } = user;
  return publicUser;
}
