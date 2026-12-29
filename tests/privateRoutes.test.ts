import { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as getBookmarks, POST as saveBookmark } from '@/app/api/user/bookmarks/route';
import { DELETE as clearVehicle, GET as getVehicle, PUT as saveVehicle } from '@/app/api/user/vehicle/route';
import { GET as getAdmin, POST as adminAction } from '@/app/api/admin/route';
import { pdfBandwidthReport } from '@/data/pdfCatalog';
import { createSessionToken, SESSION_COOKIE_NAME } from '@/lib/auth';
import type { User } from '@/types';

vi.hoisted(() => {
  vi.stubEnv('SESSION_SECRET', 'test-only-private-route-session-secret');
  vi.stubEnv('RESET_TOKEN_SECRET', 'test-only-private-route-reset-secret');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'http://localhost');
  vi.stubEnv('RESEND_API_KEY', '');
});
afterAll(() => vi.unstubAllEnvs());

let users: User[];
vi.mock('server-only', () => ({}));
vi.mock('@/data/pdfCatalog', () => ({
  pdfBandwidthReport: vi.fn(async () => ({ files: 1, records: 2 })),
}));
vi.mock('@/data/users', () => ({
  getUsers: async () => users,
  findUserById: async (id: string) => users.find(user => user.id === id),
  mutateUsers: async (update: (current: User[]) => User[]) => (users = update(users)),
}));
vi.mock('@/data/guides', () => ({
  getUserGuides: async () => [{ id: 'draft', approved: false, content: 'private draft' }],
}));
vi.mock('@/data/pdfs', () => ({
  getAllPdfs: async () => [
    { id: 'first', approved: true, uploadedById: 'private-id', searchText: 'private text' },
    { id: 'second' }, // Legacy approved record
    { id: 'pending', approved: false },
  ],
}));
vi.mock('@/lib/redis', () => ({
  consumeRateLimits: async () => ({ allowed: true }),
  isRedisUnavailableError: () => false,
}));

function account(id: string): User {
  return {
    id, username: id, email: id + '@example.test', role: 'user',
    passwordHash: 'fixture', createdAt: '2026-01-01', lastLogin: '2026-02-01',
    vehicle: { generation: 'mk4', model: 'Golf', nickname: id + '-car' },
    bookmarks: { pdfIds: [id, 'pending'], guideIds: ['draft'] },
  };
}

function request(path: string, token?: string, method = 'GET', body?: object) {
  const headers = new Headers({ origin: 'http://localhost' });
  if (token) headers.set('cookie', SESSION_COOKIE_NAME + '=' + token);
  return new NextRequest(new URL(path, 'http://localhost/api/user/'), {
    method, headers, body: body && JSON.stringify(body),
  });
}

describe('private account routes with signed sessions', () => {
  beforeEach(() => {
    users = [account('first'), account('second')];
  });

  it('rejects anonymous reads and sessions revoked by version change or deletion', async () => {
    const token = createSessionToken(users[0]);
    expect((await getVehicle(request('vehicle'))).status).toBe(401);
    expect((await getBookmarks(request('bookmarks'))).status).toBe(401);
    users[0].sessionVersion = 1;
    expect((await getVehicle(request('vehicle', token))).status).toBe(401);
    const current = createSessionToken(users[0]);
    users.shift();
    expect((await getBookmarks(request('bookmarks', current))).status).toBe(401);
  });

  it('limits bandwidth reports and moderation to current administrators', async () => {
    const path = '/api/admin?report=pdf-bandwidth';
    expect((await getAdmin(request(path))).status).toBe(403);
    const user = createSessionToken(users[0]);
    expect((await getAdmin(request(path, user))).status).toBe(403);
    const mutation = request('/api/admin', user, 'POST', { action: 'approvePdf', pdfId: 'pending' });
    expect((await adminAction(mutation)).status).toBe(403);
    expect(pdfBandwidthReport).not.toHaveBeenCalled();

    users[0].role = 'admin';
    const token = createSessionToken(users[0]);
    const report = await getAdmin(request(path, token));
    expect(report.status).toBe(200);
    expect(report.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await report.json()).toEqual({ files: 1, records: 2 });
    users[0].role = 'user';
    expect((await getAdmin(request(path, token))).status).toBe(403);
    expect(pdfBandwidthReport).toHaveBeenCalledTimes(1);
  });

  it('only reads, updates and deletes the session owner’s garage', async () => {
    const token = createSessionToken(users[0]);
    const second = structuredClone(users[1]);
    const path = 'vehicle?userId=second';
    const response = await getVehicle(request(path, token));
    expect(await response.json()).toEqual({ vehicle: users[0].vehicle, vehiclePublic: false });
    const edit = { userId: second.id, generation: 'mk4', model: 'Golf', nickname: 'new' };
    expect((await saveVehicle(request(path, token, 'PUT', edit))).status).toBe(200);
    expect(users[0].vehicle?.nickname).toBe('new');
    expect(users[1]).toEqual(second);
    expect((await clearVehicle(request(path, token, 'DELETE'))).status).toBe(200);
    expect(users[0].vehicle).toBeUndefined();
    expect(users[1]).toEqual(second);
  });

  it('limits bookmarks to the signed-in account and approved public summaries', async () => {
    const path = 'bookmarks?userId=second';
    for (const user of users) {
      const response = await getBookmarks(request(path, createSessionToken(user)));
      expect(await response.json()).toEqual({
        bookmarks: { pdfIds: [user.id], guideIds: [] },
        pdfs: [{ id: user.id }], guides: [],
      });
    }
    const token = createSessionToken(users[0]);
    const second = structuredClone(users[1]);
    const save = (id: string) => saveBookmark(request(path, token, 'POST', {
      type: 'pdf', id, bookmarked: true, userId: second.id,
    }));
    expect((await save('pending')).status).toBe(404);
    expect((await save('second')).status).toBe(200);
    expect(users[0].bookmarks?.pdfIds).toContain('second');
    expect(users[1]).toEqual(second);
  });

  it('rejects cross-site and missing origins before changing account data', async () => {
    const original = structuredClone(users);
    const token = createSessionToken(users[0]);
    const remove = request('vehicle', token, 'DELETE');
    remove.headers.delete('origin');
    expect((await clearVehicle(remove)).status).toBe(403);
    const save = request('bookmarks', token, 'POST', { type: 'pdf', id: 'second' });
    save.headers.set('origin', 'https://other.example');
    expect((await saveBookmark(save)).status).toBe(403);
    expect(users).toEqual(original);
  });
});
