export function createErrorHandler(logger) {
  return function errorHandler(error, req, res, next) {
    if (res.headersSent) {
      next(error);
      return;
    }

    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON body' });
      return;
    }

    if (error?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Payload too large' });
      return;
    }

    const status =
      Number.isInteger(error?.status) && error.status >= 400 && error.status < 600
        ? error.status
        : Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 600
          ? error.statusCode
          : 500;

    if (status >= 500) {
      logger.error('Unhandled request error', {
        error,
        method: req.method,
        path: req.originalUrl,
      });
      res.status(status).json({ error: 'Internal server error' });
      return;
    }

    logger.warn('Request error', {
      message: error?.message,
      method: req.method,
      path: req.originalUrl,
    });
    res.status(status).json({ error: error?.expose && error.message ? error.message : 'Request failed' });
  };
}
