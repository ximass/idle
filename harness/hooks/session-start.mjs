import { readFileSync } from 'node:fs';

const memoryPath = new URL('../memories/project.md', import.meta.url);
const memory = readFileSync(memoryPath, 'utf8').trim();

console.log(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'SessionStart',
    additionalContext: memory,
  },
}));
