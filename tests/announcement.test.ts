import { describe, expect, it } from 'vitest';
import { MAX_ANNOUNCEMENT_LENGTH, normalizeAnnouncementMessage } from '@/lib/announcement';
import { renderToStaticMarkup } from 'react-dom/server';
import AnnouncementBar from '@/components/AnnouncementBar';

describe('site announcements', () => {
  it('accepts short plain text and normalizes spacing for the bar', () => {
    expect(normalizeAnnouncementMessage('  Workshop  update\nthis weekend  ')).toBe('Workshop update this weekend');
    expect(normalizeAnnouncementMessage('<strong>Update</strong>')).toBe('<strong>Update</strong>');
  });

  it('rejects empty, non-text, and oversized messages', () => {
    expect(normalizeAnnouncementMessage('   ')).toBeNull();
    expect(normalizeAnnouncementMessage({ message: 'Update' })).toBeNull();
    expect(normalizeAnnouncementMessage('x'.repeat(MAX_ANNOUNCEMENT_LENGTH + 1))).toBeNull();
    expect(normalizeAnnouncementMessage('x'.repeat(MAX_ANNOUNCEMENT_LENGTH))).not.toBeNull();
  });

  it('renders announcement markup as text', () => {
    const html = renderToStaticMarkup(AnnouncementBar({
      announcement: { message: '<script>alert(1)</script>', updatedAt: '2026-10-28T00:00:00.000Z' },
    }));
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(renderToStaticMarkup(AnnouncementBar({
      announcement: { message: 'Actualización', updatedAt: '2026-10-28T00:00:00.000Z' },
      locale: 'es-MX',
    }))).toContain('Aviso');
  });
});
