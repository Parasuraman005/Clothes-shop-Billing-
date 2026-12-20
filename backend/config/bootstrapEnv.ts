import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_DIR = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(BACKEND_DIR, '..');

const explicitStandalone = process.env.STANDALONE_BACKEND;
const explicitNodeEnv = process.env.NODE_ENV;

const rootEnvPath = path.resolve(PROJECT_ROOT, '.env');
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const backendEnvPath = path.resolve(BACKEND_DIR, '.env');
if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath, override: true });
}

if (explicitStandalone !== undefined) {
  process.env.STANDALONE_BACKEND = explicitStandalone;
}
if (explicitNodeEnv !== undefined) {
  process.env.NODE_ENV = explicitNodeEnv;
}
