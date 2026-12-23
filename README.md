# Lecta

Study companion for university students: timetable, deadlines, announcements, course
materials, group chat and an AI study assistant. Built with Expo (React Native), Expo Router,
NativeWind and Supabase.

## Setup

```bash
npm install
cp .env.example .env     # then fill in your Supabase URL + publishable key
npm start
```

Environment variables (client-side, public by design):

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `..._ANON_KEY`) | Publishable/anon key |

**Never** put a secret in an `EXPO_PUBLIC_*` variable: it is bundled into the app.
The Gemini key lives only in Supabase secrets.

## Backend (Supabase)

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push                                   # apply supabase/migrations
npx supabase secrets set GEMINI_API_KEY=<key>          # server-side only
npx supabase functions deploy gemini-assistant
npx supabase functions deploy send-push-notification
npx supabase functions deploy delete-account
```

### Security model (read before changing RLS)

- Roles live in `public.profiles` (`role`, `is_verified`). They can only be changed by the
  service role / SQL editor (trigger `trg_protect_profile_roles`). The app never trusts
  `user_metadata` for authorization.
- Reps and lecturers are promoted by an admin:
  `update public.profiles set role = 'rep', is_verified = true where id = '<uuid>';`
- Class access codes grant a class (department + level) only, never a role. They are not
  readable by clients: create them in the SQL editor, never commit them to git.
  Clients use the RPCs `validate_cohort_access_code` and `apply_cohort_access_code`.
- Chat membership can only be created by the conversation creator or a group admin.
- Notifications are inserted server-side only.

## Before shipping to real users

1. **EAS environment variables** (builds have no `.env`): in EAS, create `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` for the `production` and `preview` environments, plus optionally `EXPO_PUBLIC_SENTRY_DSN`. Without the Supabase pair the app shows a "not set up correctly" screen instead of starting.
2. **Run the SQL** in `supabase/migrations/20261202_chat_reactions_reads_private_files.sql` (shared reactions, server read state, private `chat-files` bucket, report/block tables). The app works before and after: it detects missing objects and falls back.
3. **Crash reporting**: create a Sentry project, put its DSN in `EXPO_PUBLIC_SENTRY_DSN`. Source-map upload is off by default (`SENTRY_DISABLE_AUTO_UPLOAD`).
4. **Over-the-air fixes**: `eas update --channel production` ships JS fixes without a store review (needs a new native build once, because `expo-updates` was added).
5. **Chat push notifications + mute/block**: run `supabase/migrations/20261203_block_enforcement.sql`, then `supabase functions deploy notify-chat-message --no-verify-jwt`, set `supabase secrets set WEBHOOK_SECRET=<long random string>`, and in the dashboard create a Database Webhook (table `chat_messages`, event Insert, Edge Function `notify-chat-message`, HTTP header `x-webhook-secret` with the same secret). Without this, chat messages send no push notifications at all.
6. **Load test** (staging, test accounts only): `node scripts/load-test-chat.mjs --messages 50 --senders 3` (see the header of the script for the environment variables).
7. Replace the support email and have the text in `app/legal.tsx` reviewed before store submission.

## Scripts

| Command | What it does |
|---|---|
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint |
| `npm test` | Jest unit tests |

CI (`.github/workflows/ci.yml`) runs typecheck, lint and tests on every push and PR.

## Releases

Builds use EAS (`eas.json`): `development`, `preview` (internal APK) and `production`.

## License

See [LICENSE](LICENSE).
