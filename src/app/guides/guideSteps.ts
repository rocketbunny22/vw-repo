export interface GuideStep {
  title: string;
  tasks: string[];
  notes: string;
}

// The built-in guides include the heading and metadata again in Markdown.
// Community guides are free-form, so retain their introductory text.
export function splitGuide(content: string, builtIn: boolean) {
  let source = content.replace(/\r\n/g, '\n').trim();
  const tools: string[] = [];
  if (builtIn) {
    source = source
      .replace(/^# .+\n/, '')
      .replace(/^## (?:Difficulty|Dificultad):.+\n- (?:Time Estimate|Tiempo estimado):.+$/mi, '')
      .replace(/^## (?:Tools Needed|Herramientas necesarias)\n((?:- .+\n)+)/mi, (_, list: string) => {
        tools.push(...list.trim().split('\n').map((line) => line.slice(2)));
        return '';
      });
  }

  // Leave fenced examples intact even if they contain Markdown-like steps.
  const headings = source.includes('```') ? [] : [...source.matchAll(
    /^#{2,3} (?:\d+\. )?(.+)(?=\n)/gm
  )].filter((heading) => (
    /^#{2,3} (?:\d+\. |(?:step|paso) \d+)/i.test(heading[0])
    || /^\s*\d+\. /.test(source.slice(heading.index + heading[0].length))
  ));

  if (!headings.length) {
    const lines = source.split('\n');
    if (lines.every((line) => /^\d+\. +/.test(line))) {
      return { intro: '', tools, steps: [{ title: '', tasks: lines.map((line) => line.replace(/^\d+\. +/, '')), notes: '' }] };
    }
    return { intro: '', tools, steps: [{ title: '', tasks: [], notes: source }] };
  }

  const intro = source.slice(0, headings[0].index).trim().replace(/(^|\n)## (?:Steps|Pasos)$/i, '').trim();
  const steps: GuideStep[] = headings.map((heading, index) => {
    const body = source.slice(heading.index + heading[0].length, headings[index + 1]?.index).trim();
    const lines = body.split('\n');
    let count = 0;
    while (count < lines.length && /^(?:\d+\.|[-*]) +/.test(lines[count])) count++;
    return {
      title: heading[1].trim(),
      tasks: lines.slice(0, count).map((line) => line.replace(/^(?:\d+\.|[-*]) +/, '')),
      notes: lines.slice(count).join('\n').trim(),
    };
  });
  return { intro, tools, steps };
}
