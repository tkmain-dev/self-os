import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Load .env.local if present (for local dev secrets like ANTHROPIC_API_KEY)
const __dirname_env = path.dirname(fileURLToPath(import.meta.url));
const envLocalPath = path.join(__dirname_env, '..', '.env.local');
if (existsSync(envLocalPath)) {
  for (const line of readFileSync(envLocalPath, 'utf8').split('\n')) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match && !process.env[match[1].trim()]) {
      process.env[match[1].trim()] = match[2].trim();
    }
  }
}
import { cleanupExpiredSessions } from './routes/auth';
import { createApp } from './app';

const PORT = 3001;
const app = createApp();

// Cleanup expired sessions every hour
setInterval(cleanupExpiredSessions, 60 * 60 * 1000);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://127.0.0.1:${PORT}`);
});
