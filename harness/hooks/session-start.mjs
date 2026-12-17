import { readFileSync } from 'node:fs';

const sharedContext = ['../rules/visual.md', '../memories/project.md']
  .map((path) => readFileSync(new URL(path, import.meta.url), 'utf8').trim())
  .join('\n\n');

console.log(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'SessionStart',
    additionalContext: sharedContext,
  },
}));
