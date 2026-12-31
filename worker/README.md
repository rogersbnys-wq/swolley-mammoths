# Coach relay

A tiny Cloudflare Worker that holds the Anthropic key, so the key is never on the phone
or in this public repo. The app sends it a question plus a passcode. It adds the key,
passes the question on, and stores nothing.

## Set it up once

1. Make an Anthropic API key at platform.claude.com. Add a small amount of credit and set a
   monthly spend limit. This is billed separately from a Claude subscription.
2. Make a free Cloudflare account.
3. On a computer, from this folder:

```bash
npx wrangler login
npx wrangler deploy
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put COACH_PASSCODE
```

Use a long, random passcode. Anyone who has it can spend your credit. Never put the key or
the passcode in a file here.

4. `deploy` prints an address ending in `workers.dev`. In the app, open **Coach → Connect
   your coach** and enter that address and the passcode.

## Good to know

- To cut someone off, run `npx wrangler secret put COACH_PASSCODE` again with a new one.
- The model, answer length and requests per minute are set in `index.js` and `wrangler.toml`.
- Only the sites in `ALLOWED_ORIGINS` can use it from a browser.
