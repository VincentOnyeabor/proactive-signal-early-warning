// Stand-ins for the Bubble Lab services, so tests make no network calls.
export const fake = { nasa: {} as unknown, nasaOk: true, smsSent: 0, aiCalls: 0 };

export class BubbleFlow<T> {}
export type WebhookEvent = object;

export class HttpBubble {
  constructor(private options: { method: string }) {}
  async action() {
    if (this.options.method === 'GET') {
      return { success: fake.nasaOk, data: { json: fake.nasa }, error: 'request failed' };
    }
    fake.smsSent++;
    return { success: true, data: { success: true, status: 200, json: {} }, error: '' };
  }
}

export class AIAgentBubble {
  constructor(_options: unknown) {}
  async action() {
    fake.aiCalls++;
    return { success: true, data: { response: '{}' }, error: '' };
  }
}

export class ResearchAgentTool {
  constructor(_options: unknown) {}
  async action() {
    fake.aiCalls++;
    return { success: true, data: { result: {} }, error: '' };
  }
}
