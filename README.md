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

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Security and deployment

Apply the Supabase migrations in order, including
`supabase/migrations/00000000000003_security.sql`, to a staging project first.
Verify student registration, staff assignment, resolution and notifications
before deploying to production. Provision staff and admin profiles through a
trusted administrator. Public staff registration is disabled.

Server configuration:

- `SUPABASE_SERVICE_ROLE_KEY` or `SUPABASE_SECRET_KEY` is required for privileged
  server operations. Never expose it through a public environment variable.
- `GEMINI_API_KEY` enables advisory image inspection. Without it, or if inspection
  fails, requests continue without image verification. Images are sent to the
  configured Gemini service when inspection is enabled. Obtain appropriate
  consent and review your data retention requirements before enabling it.
- `GEMINI_VISION_MODEL` optionally selects the vision model.
- `CRITICAL_ALERT_WEBHOOK_URL` accepts an HTTPS endpoint for critical alerts.
  `CRITICAL_ALERT_WEBHOOK_TOKEN` optionally supplies a bearer token. Configure
  the receiving service to route alerts to the on-call team and deduplicate
  using the Idempotency-Key header. An accepted webhook response does not
  confirm SMS or WhatsApp delivery. Check activity logs for failures and
  unconfigured alerts.

Image observations are advisory and cannot establish that a location is safe.
Critical hazards still require human review and the campus emergency procedure.

## Alert worker and monitoring

Apply migration `00000000000004_alert_outbox.sql` after the security migration.
Set `ALERT_WORKER_SECRET` on the app and the same value in the GitHub Actions
secret of that name. Set the GitHub Actions secret `ALERT_APP_URL` to the
HTTPS deployment origin. The scheduled workflow calls the protected worker
every five minutes. Failed deliveries retry with exponential backoff up to
eight attempts. Review `alert_outbox` for exhausted attempts and errors.
The receiver must deduplicate using the request ID.

The deployment monitor checks `/api/health` every 15 minutes using the same
URL. GitHub Actions schedules are best effort. Use a dedicated uptime service
and alerting for production availability guarantees.

Run `npm test`, `npm run typecheck`, `npm run lint` and `npm run build` locally.
