This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deployment preparation

The deployable premium application is this `frontend-premium` Next.js project. Its API routes call Gemini and Groq server-side; the browser uses same-origin `/api/*` paths and does not need provider credentials.

Copy the names from `.env.example` into the hosting provider's environment settings. Set `GEMINI_API_KEY` and `GROQ_API_KEY` as server-only secrets (never prefix them with `NEXT_PUBLIC_`). `GEMINI_MODEL` and `GROQ_MODEL` may be left at their documented defaults or set to supported models.

Build and run with the installed project dependencies:

```bash
npm ci
npx tsc --noEmit
npm run build
npm run start
```

For Vercel, use the Next.js preset and the `frontend-premium` directory as the project root if connecting a containing monorepo. The video route declares a 300-second maximum and remains compatible with Cache Components; it does not set a route runtime override.

### Video upload hosting limit

The app validates videos up to 100 MB and uses Gemini inline video input or the Files API. Vercel Functions currently limit incoming request bodies to 4.5 MB by default. Its 20 MiB request-body option is a paid-plan public beta and is still below the app's 100 MB limit. Consequently, the current full-size video upload endpoint is **not ready for Vercel production**: larger multipart requests will be rejected before the route can forward them to Gemini. Do not solve this by reducing the application's video limit silently. Host the app on a Node service that permits the required request size and duration, or implement a separately secured direct-to-storage upload flow before choosing Vercel.

The Python/FastAPI prototype under `../backend` is not used by this premium app. It requires a separately imported Cricsheet SQLite database and is not included in the premium app Git root, so no Render service is required for the current feature set. If deploying that prototype separately, set `CORS_ORIGINS` to the exact frontend origin(s), provide its optional `OPENAI_API_KEY` and `OPENAI_MODEL` only if using its AI endpoints, import the database into persistent storage, and run `uvicorn main:app --app-dir backend --host 0.0.0.0 --port $PORT` from the repository root.

## Fan experience upgrade

The fan features are additive entries in the existing navigation: Catch Me Up, Predict Next Over, Moment of the Match, Group Watch, Glance Mode, and Language & Accessibility. Prediction history is stored in this browser's local storage and is scoped to the current simulated match. Recaps/captions use the existing server-side Groq configuration only after the user requests them. Voice commentary uses browser speech synthesis when supported.

Group Watch is an optional, unauthenticated demo leaderboard. To enable it, create a Supabase project, run `setup.sql` in its SQL editor, and set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment. Never expose the service-role key as a `NEXT_PUBLIC_` variable. Room nicknames and scores are user-entered and are not verified; do not use this feature for secure identities, prizes, or competitive rankings. If Supabase is not configured, other fan features continue to work and Group Watch reports that it is unavailable.
