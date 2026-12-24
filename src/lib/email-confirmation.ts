// A mail preview or a link scanner must never consume a link. The form posts
// to this same URL without embedding the token or loading any other resources.
export function emailConfirmation(action: 'signin' | 'restore') {
  const signin = action === 'signin';
  const title = signin ? 'Sign in to Off Paper' : 'Restore your sprint?';
  const body = signin
    ? 'Continue only if you requested this email. This link works once and signs you in on this device.'
    : 'Your existing schedule will resume and the public Wall entry will be removed.';
  return new Response(
    `<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title}</title>
    <style>body{font:1rem/1.6 system-ui;margin:0;background:#fbfaf8;color:#211f1c}
    main{max-width:28rem;margin:10vh auto;padding:1.5rem}
    h1{font:2.1rem/1.12 Georgia,serif}button{font:inherit;background:#385d55;color:white;border:0;
    padding:.8rem 1.5rem;border-radius:.75rem;cursor:pointer}button:focus-visible{outline:3px solid;outline-color:#385d55;outline-offset:4px}</style>
    </head><body><main><h1>${title}</h1><p>${body}</p>
    <form method="post"><button>${signin ? 'Continue and sign in' : 'Restore sprint'}</button></form>
    </main></body></html>`,
    {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
      },
    },
  );
}
