import readline from 'node:readline';

const supportedMethods = new Set(['tool.invoke', 'hook.invoke', 'ui.invoke']);
const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
let sequence = 0;
let started = false;

function send(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

export function hostCall(method: string, params: unknown = {}): Promise<unknown> {
  const id = `host-${++sequence}`;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    send({ jsonrpc: '2.0', id, method, params });
  });
}

function errorCode(error: unknown): string {
  return typeof error === 'object' && error && 'code' in error && typeof error.code === 'string' ? error.code : 'PLUGIN_ERROR';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function definePlugin(definition: { handlers: Record<string, (args: unknown) => unknown> }): void {
  if (started) throw new Error('definePlugin 只能调用一次');
  started = true;
  readline.createInterface({ input: process.stdin }).on('line', (line) => {
    if (!line.trim()) return;
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(line) as Record<string, unknown>;
    } catch {
      return;
    }
    const id = message.id;
    const method = message.method;
    if (typeof method === 'string' && id !== undefined) {
      if (!supportedMethods.has(method)) {
        send({ jsonrpc: '2.0', id, error: { code: 'METHOD_UNKNOWN', message: method } });
        return;
      }
      const params = message.params && typeof message.params === 'object' ? message.params as Record<string, unknown> : {};
      const name = typeof params.handler === 'string' ? params.handler : '';
      const handler = definition.handlers[name];
      if (typeof handler !== 'function') {
        send({ jsonrpc: '2.0', id, error: { code: 'HANDLER_NOT_FOUND', message: name } });
        return;
      }
      Promise.resolve()
        .then(() => handler(params.args ?? {}))
        .then((result) => send({ jsonrpc: '2.0', id, result: result === undefined ? null : result }))
        .catch((error) => send({ jsonrpc: '2.0', id, error: { code: errorCode(error), message: errorMessage(error) } }));
      return;
    }
    if (id === undefined) return;
    const waiter = pending.get(String(id));
    if (!waiter) return;
    pending.delete(String(id));
    if (message.error && typeof message.error === 'object') {
      const payload = message.error as Record<string, unknown>;
      const error = new Error(typeof payload.message === 'string' ? payload.message : '宿主调用失败');
      Object.assign(error, { code: typeof payload.code === 'string' ? payload.code : 'HOST_ERROR' });
      waiter.reject(error);
    } else {
      waiter.resolve(message.result ?? null);
    }
  });
}
