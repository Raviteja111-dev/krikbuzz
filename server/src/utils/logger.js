const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const SENSITIVE_KEY =
  /(password|passwd|secret|token|api[_-]?key|authorization|cookie|database_url|credential)|(^|[_-])key$/i;

function serializeError(error) {
  if (!(error instanceof Error)) return error;
  return {
    name: error.name,
    message: error.message,
    ...(process.env.NODE_ENV === 'development' && error.stack ? { stack: error.stack } : {}),
  };
}

function sanitize(value, depth = 0) {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return serializeError(value);
  if (depth > 3) return '[truncated]';
  if (Array.isArray(value)) return value.map((item) => sanitize(item, depth + 1));

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[redacted]' : sanitize(item, depth + 1),
    ]),
  );
}

export function createLogger({ level = process.env.LOG_LEVEL || 'info', silent = false } = {}) {
  const threshold = LEVELS[level] ?? LEVELS.info;

  const write = (levelName, message, meta) => {
    if (silent || LEVELS[levelName] < threshold) return;

    const entry = {
      time: new Date().toISOString(),
      level: levelName,
      msg: message,
      ...(meta ? sanitize(meta) : {}),
    };
    const line = JSON.stringify(entry);

    if (levelName === 'error') console.error(line);
    else if (levelName === 'warn') console.warn(line);
    else console.log(line);
  };

  return {
    debug: (message, meta) => write('debug', message, meta),
    info: (message, meta) => write('info', message, meta),
    warn: (message, meta) => write('warn', message, meta),
    error: (message, meta) => write('error', message, meta),
  };
}

export const logger = createLogger();
