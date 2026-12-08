// Wolkie terminates TLS and passes the public host in X-Forwarded-Host, so the
// server rebuilds the URL the visitor asked for before the site sees it. A
// request without that header (the prerender, a local run) keeps its URL.
export function publicRequest(request: Request) {
  const host = request.headers.get("X-Forwarded-Host")?.split(",")[0]?.trim();
  if (!host) return request;
  const { pathname, search } = new URL(request.url);
  let url: URL;
  try {
    url = new URL(`${pathname}${search}`, `https://${host}`);
  } catch {
    return request;
  }
  return url.host === host.toLowerCase() ? new Request(url, request) : request;
}
