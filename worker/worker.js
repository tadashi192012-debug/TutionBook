/**
 * Static asset worker for Freebuff Sites.
 * Serves the built SPA and falls back to index.html so client-side routes such
 * as /students reload correctly.
 */
export default {
  async fetch(request, env) {
    let response = await env.ASSETS.fetch(request);
    const url = new URL(request.url);

    if (response.status === 404 && (request.method === 'GET' || request.method === 'HEAD')) {
      if (!url.pathname.includes('.')) {
        const indexRequest = new Request(new URL('/index.html', url).toString(), request);
        response = await env.ASSETS.fetch(indexRequest);
      }
    }

    // Never pin the page shell or the service worker in the browser cache,
    // so a new build reaches the device on the next open.
    const noCachePaths = ['/', '/index.html', '/sw.js', '/manifest.webmanifest', '/offline.html'];
    if (noCachePaths.includes(url.pathname) || response.headers.get('content-type')?.includes('text/html')) {
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'no-cache, must-revalidate');
      return new Response(request.method === 'HEAD' ? null : response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }

    return response;
  },
};
