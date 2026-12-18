/**
 * Static asset worker for Freebuff Sites.
 * Serves the built SPA and falls back to index.html so client-side routes such
 * as /students reload correctly.
 */
export default {
  async fetch(request, env) {
    const response = await env.ASSETS.fetch(request);

    if (response.status === 404 && (request.method === 'GET' || request.method === 'HEAD')) {
      const url = new URL(request.url);
      if (!url.pathname.includes('.')) {
        const indexRequest = new Request(new URL('/index.html', url).toString(), request);
        return env.ASSETS.fetch(indexRequest);
      }
    }

    return response;
  },
};
