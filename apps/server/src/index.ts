import { buildServer } from './app.js';
import { loadConfig } from './config.js';

async function main() {
  const config = loadConfig();
  const { app } = await buildServer({
    dbPath: config.dbPath,
    assetsDir: config.assetsDir,
    webDistDir: config.webDistDir,
    logger: true,
  });

  await app.listen({ port: config.port, host: config.host });
  console.log(`House Plan server listening on http://${config.host}:${config.port}`);
}

main().catch((err) => {
  console.error('Failed to start House Plan server:', err);
  process.exit(1);
});
