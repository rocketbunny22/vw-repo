import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MarkdownContent from '@/components/MarkdownContent';

describe('author guide preview', () => {
  it('renders incomplete headings as text and continues through the rest of the guide', () => {
    const content = '## \n\n## Observations\nBody';
    const html = renderToStaticMarkup(createElement(MarkdownContent, { content }));
    expect(html).toContain('<p>##</p>');
    expect(html).toContain('<h2>Observations</h2>');
    expect(html).toContain('<p>Body</p>');
  });

  it('escapes markup, ignores active links and preserves source links', () => {
    const content = '<script>Test</script> [unsafe](javascript:noop) [source](https://example.org/manual)';
    const html = renderToStaticMarkup(createElement(MarkdownContent, { content }));
    expect(html).not.toMatch(/<script>|href="javascript:/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('href="https://example.org/manual"');
  });
});
