import { mkdir, copyFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'waitlist.js', 'waitlist.css']) await copyFile(file, `dist/${file}`);
