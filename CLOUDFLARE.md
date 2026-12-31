# Deploying KidneyCare+ to Cloudflare Workers

This branch adds the OpenNext Cloudflare adapter so the app (pages and API routes) runs on Cloudflare Workers instead of Vercel.

## Secrets to set on the Worker
- ANTHROPIC_API_KEY
- VAPID_PRIVATE_KEY
- NEXT_PUBLIC_VAPID_PUBLIC_KEY (also needed at build time)

## Commands
npm run preview   # build and run locally in the Workers runtime
npm run deploy    # build and deploy to Cloudflare (needs wrangler login or CLOUDFLARE_API_TOKEN)

## Cutover
1. Deploy, test on kidneycare.<account>.workers.dev.
2. Move kidneycare.app DNS to Cloudflare and add it as a custom domain on the Worker.
3. The iOS app loads https://kidneycare.app (capacitor.config.ts), so it switches over with no app update.
4. Only then remove the project from Vercel.
