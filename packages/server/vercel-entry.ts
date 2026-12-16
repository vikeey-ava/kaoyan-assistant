import { tmpdir } from 'node:os';
import { join } from 'node:path';

const scratch = join(tmpdir(), 'kaoyan');
process.env.DATABASE_PATH ||= join(scratch, 'app.db');
process.env.IMAGE_STORAGE_PATH ||= join(scratch, 'images');
process.env.LLM_PROVIDER ||= 'mock';
process.env.RECOGNITION_PROVIDER ||= 'mock';

const deploymentHost = process.env.VERCEL_ENV === 'preview'
    ? process.env.VERCEL_URL
    : process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
process.env.APP_ORIGIN ||= `https://${deploymentHost || 'kaoyan-assistant-six.vercel.app'}`;

const { startServer } = await import('./index');
startServer({ serveStatic: false });
