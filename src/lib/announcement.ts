export const MAX_ANNOUNCEMENT_LENGTH = 280;

export function normalizeAnnouncementMessage(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const message = value.replace(/\s+/g, ' ').trim();
  return message && message.length <= MAX_ANNOUNCEMENT_LENGTH ? message : null;
}
