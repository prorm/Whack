import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase, migratePreview } from './database.mjs';
import { previewTransport } from './transport.mjs';

if (process.env.NODE_ENV === 'production') throw new Error('The standalone intelligence preview is disabled in production.');
const port = Number(process.env.CAPX_INTEL_PREVIEW_PORT ?? 4178);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Choose an unprivileged preview port.');
const origin = 'http://127.0.0.1:' + port;
const app = new URL('../../../../app/', import.meta.url);
const motion = fileURLToPath(new URL('../../../../remotion/src/motion/', import.meta.url));
const appRequire = createRequire(new URL('package.json', app));
const loadAppDependency = name => import(pathToFileURL(appRequire.resolve(name)).href);
const [{ createServer }, { default: react }] = await Promise.all([loadAppDependency('vite'), loadAppDependency('@vitejs/plugin-react')]);
const db = openDatabase(process.env.CAPX_INTEL_PREVIEW_DATABASE_URL);
let vite;
try {
  await migratePreview(db);
  const handler = await previewTransport(db, origin);
  vite = await createServer({
    root: fileURLToPath(app), configFile: false, publicDir: false,
    resolve: { alias: { '@motion': motion }, dedupe: ['react', 'react-dom', 'remotion'] },
    server: { host: '127.0.0.1', port, strictPort: true,
      fs: { allow: [fileURLToPath(app), motion, fileURLToPath(new URL('../redaction.mjs', import.meta.url))] } },
    plugins: [react(), {
      name: 'capx-standalone-preview',
      configureServer(server) {
        server.middlewares.use(handler);
        server.middlewares.use((request, response, next) => {
          if (request.url !== '/') return next();
          response.writeHead(302, { Location: '/src/capx/intelligence/preview.html' });
          response.end();
        });
      },
    }],
  });
  await vite.listen();
  console.log('CAPABLE X standalone fixture preview: ' + origin + '/');
} catch (error) {
  await vite?.close();
  await db.close();
  throw error;
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    await vite.close();
    await db.close();
  });
}
