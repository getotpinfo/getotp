import type { Instrumentation } from 'next';

/** Next.js calls this for every unhandled server error (route handlers, server components, actions). */
export const onRequestError: Instrumentation.onRequestError = async (err, request) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { reportError } = await import('./lib/monitoring');
  await reportError(err, { method: request.method, path: request.path });
};
