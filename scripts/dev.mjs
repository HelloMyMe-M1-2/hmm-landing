import http from 'node:http';
import { readFile } from 'node:fs/promises';
import signup from '../api/signup.js';
import events from '../api/events.js';
const files = { '/meta-pixel.js': ['meta-pixel.js', 'text/javascript'], '/': ['index.html', 'text/html'], '/waitlist.js': ['waitlist.js', 'text/javascript'], '/waitlist.css': ['waitlist.css', 'text/css'] };
http.createServer(async (req, res) => {
  if (['/api/signup', '/api/events'].includes(req.url)) {
    let data = ''; for await (const chunk of req) { data += chunk; if (data.length > 4096) { res.writeHead(413).end(); return; } }
    req.body = data;
    res.status = code => { res.statusCode = code; return res; };
    res.json = data => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    return (req.url === '/api/signup' ? signup : events)(req, res);
  }
  const file = files[req.url.split('?')[0]];
  if (!file) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', `${file[1]}; charset=utf-8`); res.end(await readFile(file[0]));
}).listen(4173, '127.0.0.1', () => console.log('http://localhost:4173'));
