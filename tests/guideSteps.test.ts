import { describe, expect, it } from 'vitest';
import { splitGuide } from '@/app/guides/guideSteps';
import { diyGuides } from '@/data/diyGuides';
import { spanishGuideContent } from '@/data/diyGuides.es-MX';

describe('workshop guide steps', () => {
  it('turns built-in guides in each language into checkable steps', () => {
    const guides = [...diyGuides, ...Object.values(spanishGuideContent)];
    for (const guide of guides) {
      const { intro, steps } = splitGuide(guide.content, true);
      expect(intro).not.toMatch(/^# |^## (Steps|Pasos|Tools Needed|Herramientas necesarias|Difficulty:|Dificultad:)/m);
      expect(steps.length).toBeGreaterThan(0);
      expect(steps.some((step) => step.tasks.length > 0)).toBe(true);
      expect(steps.every((step) => step.title && (step.tasks.length || step.notes))).toBe(true);
    }
  });

  it('keeps introductory warnings, supplies and closing notes', () => {
    const content = [
      '# Title', 'Intro', '## Warning', 'Important', '## Tools Needed', '- One', '- Two', '',
      '## Steps', '', '### 1. Start', '1. A', '2. B', '### 2. Finish', 'Done.', '## Notes', 'Keep this.',
    ].join('\r\n');
    expect(splitGuide(content, true)).toEqual({
      intro: 'Intro\n## Warning\nImportant',
      tools: ['One', 'Two'],
      steps: [
        { title: 'Start', tasks: ['A', 'B'], notes: '' },
        { title: 'Finish', tasks: [], notes: 'Done.\n## Notes\nKeep this.' },
      ],
    });
  });

  it('supports the submission template and plain numbered lists', () => {
    const guide = splitGuide('# Introduction\nOverview\n## Steps\n### Step 1\n1. A\n### Step 2\n1. B', false);
    expect(guide.intro).toBe('# Introduction\nOverview');
    expect(guide.steps.map((step) => step.tasks)).toEqual([['A'], ['B']]);
    expect(splitGuide('1. A\n2. B', false).steps[0].tasks).toEqual(['A', 'B']);
  });

  it('preserves unstructured Markdown and fenced examples intact', () => {
    for (const content of ['A free-form **guide**.', '```\n### 1. Example\n1. Sample\n```']) {
      expect(splitGuide(content, false).steps).toEqual([{ title: '', tasks: [], notes: content }]);
    }
  });
});
