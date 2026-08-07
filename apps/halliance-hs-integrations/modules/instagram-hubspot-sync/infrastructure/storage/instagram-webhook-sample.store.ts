import { appendFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

type InstagramWebhookSample = {
  capturedAt: string;
  businessKey: string;
  sourceObject?: string;
  eventTypes: string[];
  payload: unknown;
};

export class InstagramWebhookSampleStore {
  private readonly filePath: string;

  constructor(filePath = process.env.META_INSTAGRAM_WEBHOOK_SAMPLES_FILE || 'logs/instagram-webhook-samples.jsonl') {
    this.filePath = path.resolve(process.cwd(), filePath);
  }

  getPath(): string {
    return this.filePath;
  }

  async append(sample: InstagramWebhookSample): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    await appendFile(this.filePath, `${JSON.stringify(sample)}\n`, 'utf8');
  }

  async list(): Promise<InstagramWebhookSample[]> {
    try {
      const content = await readFile(this.filePath, 'utf8');
      return content
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => JSON.parse(line) as InstagramWebhookSample)
        .reverse();
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
      if (code === 'ENOENT') {
        return [];
      }

      throw error;
    }
  }
}
