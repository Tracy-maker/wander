export const apiVersion = '1';

export function versionHeaders(response: {setHeader(name: string, value: string): unknown}, cache = 'private, no-store') {
  response.setHeader('Cache-Control', cache);
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Wander-API-Version', apiVersion);
}
