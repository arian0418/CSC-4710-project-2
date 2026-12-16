import http from 'node:http';
import { readFile } from 'node:fs/promises';

const HOST = 'localhost';
const PORT = 5173;
const ORIGIN = `http://${HOST}:${PORT}`;
const files = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/style.css': 'style.css',
  '/app.js': 'app.js',
  '/api.js': 'api.js',
  '/markup.js': 'markup.js',
  '/project-detail.js': 'project-detail.js',
};
const contentTypes = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
};

http.createServer(serveFile).listen(PORT, HOST, () => {
  console.log(`Website: ${ORIGIN}`);
});

async function serveFile(request, response) {
  const { pathname } = new URL(request.url, ORIGIN);
  if (!Object.hasOwn(files, pathname)) {
    response.writeHead(404).end('Not found');
    return;
  }

  const name = files[pathname];
  try {
    const data = await readFile(new URL(name, import.meta.url));
    response.writeHead(200, assetHeaders(name)).end(data);
  } catch {
    response.writeHead(500).end('Unable to read file');
  }
}

function assetHeaders(name) {
  const extension = name.split('.').pop();
  return {
    'Content-Type': `${contentTypes[extension]}; charset=utf-8`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  };
}
