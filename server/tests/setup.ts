import { jest } from '@jest/globals';
import { mockDeep, mockReset, DeepMockProxy } from 'jest-mock-extended';
import { PrismaClient } from '@prisma/client';
import { prisma } from '../db';
import { issueAuthToken } from '../auth/token';

process.env.AUTH_TOKEN_SECRET = 'test-auth-token-secret';

jest.mock('../db', () => ({
  __esModule: true,
  prisma: mockDeep<PrismaClient>(),
}));

export const prismaMock = prisma as unknown as DeepMockProxy<PrismaClient>;
const testUserRoles = new Map<string, string>();

export const authHeader = (role: 'Admin' | 'Doctor' | 'Data Entry' | 'Driver' = 'Admin', userId = `${role.toLowerCase().replace(' ', '-')}-1`) => {
  testUserRoles.set(userId, role);
  return {
    Authorization: `Bearer ${issueAuthToken(userId, role)}`,
  };
};

const inferRoleFromId = (id: string) => {
  const lower = id.toLowerCase();
  if (lower.includes('driver')) return 'Driver';
  if (lower.includes('doctor')) return 'Doctor';
  if (lower.includes('entry')) return 'Data Entry';
  return 'Admin';
};

beforeEach(() => {
  mockReset(prismaMock);
  prismaMock.user.findUnique.mockImplementation((({ where }: any) => {
    if (!where?.id) return Promise.resolve(null);
    const role = testUserRoles.get(where.id) ?? inferRoleFromId(where.id);
    return Promise.resolve({ id: where.id, isActive: true, role });
  }) as any);
});
