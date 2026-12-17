import type { Response } from 'express';

export interface SseEventPayload {
  type:
    | 'connected'
    | 'queue_status'
    | 'batch_started'
    | 'batch_progress'
    | 'batch_finished'
    | 'test_send_step'
    | 'test_send_finished'
    | 'session_status';
  timestamp: string;
  data: Record<string, unknown>;
}

class SseHub {
  private clients = new Set<Response>();

  addClient(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    this.clients.add(res);

    const welcome: SseEventPayload = {
      type: 'connected',
      timestamp: new Date().toISOString(),
      data: { message: 'SSE stream connected' },
    };
    res.write(`event: ${welcome.type}\ndata: ${JSON.stringify(welcome)}\n\n`);

    const keepAlive = setInterval(() => {
      if (res.writableEnded) {
        clearInterval(keepAlive);
        this.clients.delete(res);
        return;
      }
      res.write(`: heartbeat ${Date.now()}\n\n`);
    }, 25000);

    res.on('close', () => {
      clearInterval(keepAlive);
      this.clients.delete(res);
    });
  }

  broadcast(type: SseEventPayload['type'], data: Record<string, unknown>): void {
    const payload: SseEventPayload = {
      type,
      timestamp: new Date().toISOString(),
      data,
    };
    const serialized = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.clients) {
      if (!client.writableEnded) {
        client.write(serialized);
      } else {
        this.clients.delete(client);
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }
}

export const sseHub = new SseHub();
