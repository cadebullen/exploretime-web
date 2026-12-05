This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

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

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Tests

```
npm test
```

Runs the tests in `tests/` with Node's built-in test runner (no extra
packages). They cover the app's logic: dates and date ranges, opening hours,
the day timeline, plan ordering and shortest routes, calendar and Google Maps
export, trip storage and addresses, trip style answers, budget math, trip
files, and the currency API (with the rates service mocked).

## Running it fast

`npm run dev` compiles each page the first time you open it, so first visits
can take several seconds. To use the app at full speed, build it once and run
the built version:

```
npm run preview
```

That runs `next build` and then `next start` on http://localhost:3000. Run it
again after pulling new code.

API answers are cached in two places so repeat visits don't wait on Google
again: on the server in memory (place searches, coordinates and route legs,
for a few hours) and in the browser tab (weather, ideas, routes, rates).
