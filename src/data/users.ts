import { User } from '@/types';
import { mutateJsonValue, runRedis } from '@/lib/redis';

export async function getUsers(): Promise<User[]> {
  const users = await runRedis((redis) => redis.get<User[]>('users'));
  return Array.isArray(users) ? users : [];
}

export async function mutateUsers(updater: (users: User[]) => User[]): Promise<User[]> {
  return mutateJsonValue('users', () => [], updater);
}

// Keep the live role/sessionVersion check on every request without transferring
// other accounts. Administrative mutations still use the versioned collection.
export async function findUserById(id: string): Promise<User | null> {
  return findAccount('id', id);
}

export async function findUserByEmail(email: string): Promise<User | null> {
  // Lua string.lower handles ASCII. Keep JS case folding for older international addresses.
  const normalized = email.toLowerCase();
  if (/[^\x20-\x7e]/.test(normalized)) {
    return (await getUsers()).find(item => item.email.toLowerCase() === normalized) ?? null;
  }
  return findAccount('email', normalized);
}

async function findAccount(field: 'id' | 'email', value: string): Promise<User | null> {
  const user = await runRedis(redis => redis.evalRo<string[], User | null>(`
    local users = cjson.decode(redis.call('GET', KEYS[1]) or '[]')
    for _, user in ipairs(users) do
      local key = user[ARGV[1]]
      if ARGV[1] == 'email' and type(key) == 'string' then key = string.lower(key) end
      if key == ARGV[2] then return cjson.encode(user) end
    end
    return nil
  `, ['users'], [field, value]));
  if (!user || (field === 'id' ? user.id : user.email?.toLowerCase()) !== value) return null;
  // Redis cjson re-encodes an empty array as {}.
  if (user.bookmarks) {
    if (!Array.isArray(user.bookmarks.pdfIds)) user.bookmarks.pdfIds = [];
    if (!Array.isArray(user.bookmarks.guideIds)) user.bookmarks.guideIds = [];
  }
  return user;
}

export async function findPublicProfile(username: string) {
  type Profile = Pick<User, 'id' | 'username' | 'createdAt' | 'vehicle' | 'vehiclePublic' | 'profileLinks'>;
  if (!username || username.length > 100) return null;
  return runRedis(redis => redis.evalRo<string[], Profile | null>(`
    for _, user in ipairs(cjson.decode(redis.call('GET', KEYS[1]) or '[]')) do
      if string.lower(user.username) == ARGV[1] then
        local profile = {id=user.id, username=user.username, createdAt=user.createdAt, profileLinks=user.profileLinks}
        if user.vehiclePublic == true then
          profile.vehiclePublic = true
          profile.vehicle = user.vehicle
        end
        return cjson.encode(profile)
      end
    end
    return nil
  `, ['users'], [username.toLowerCase()]));
}
