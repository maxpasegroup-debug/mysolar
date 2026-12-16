// Keep the OAuth response out of workspace navigation, analytics and storage.
export function GET() {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <title>Google sign-in · MY SOLAR</title>
    <p>Return to MY SOLAR to finish signing in.</p>
    <script src="/google-return.js"></script></html>`, {
    headers: {
      'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'no-store',
      'Referrer-Policy':'no-referrer', 'Content-Security-Policy':"default-src 'none'; script-src 'self'; frame-ancestors 'none'"
    }
  });
}
