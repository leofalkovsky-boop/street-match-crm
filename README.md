# Street Match CRM

Leo Falkovsky's private CRM: an inbox for every lead conversation, **Ava** (the AI lead assistant), and **Street Match** (contacts who live near a new listing). The full plan is in `../CLAUDE.md`.

## Try it on your Mac

```bash
cd ~/Documents/street-match-crm/app
npm install
npm run dev
```

Open http://localhost:3000. With no settings, it runs in **test mode**: Ava uses scripted demo replies, nothing is texted or emailed, and data is saved in `.data/` on your Mac only.

1. **Contacts** → *Load sample data* (made-up Barrie people and listings).
2. **Street Match** → pick a listing and see who lives nearby.
3. **Try the assistant** → open the chat bubble and talk to Ava like a lead would, or create a test form lead.
4. **Inbox** → see every conversation, take over, reply, or hand back to Ava.

## What's built

| Part | Where |
|---|---|
| Inbox, conversation page (take over / hand back / reply) | `app/page.tsx`, `app/inbox/[id]/` |
| Ava: qualifying, scoring, handoff rules, opt-out, quiet hours, follow-ups | `lib/assistant/`, `lib/jobs.ts` |
| Website lead endpoint | `POST /api/leads` (`app/api/leads/route.ts`) |
| Website chat bubble | `public/widget.js` + `app/api/chat/route.ts` |
| Incoming texts (Twilio webhook) | `app/api/sms/inbound/route.ts` |
| Street Match matching, map, daily digest | `lib/street-match.ts`, `app/street-match/`, `lib/jobs.ts` |
| Database schema (Supabase + PostGIS) | `supabase/migrations/0001_init.sql` |
| Password sign-in | `proxy.ts`, `app/login/` |
| Contact import (.vcf from iPhone/Mac, .csv from Gmail, Outlook, CRMs), search | `lib/import/vcard.ts`, `app/contacts/`, `app/api/contacts/import/route.ts` |
| Today list, contact pages (timeline, notes, tasks), deal pipeline with document checklist | `app/page.tsx`, `app/contacts/[id]/`, `app/pipeline/`, `lib/actions.ts` |
| Home values (equity, mortgage renewals, reasons to call, client report) | `app/home-values/`, `lib/home-values.ts` |
| Drip campaigns (3 starters, pre-written steps on the Today list) | `app/campaigns/`, `lib/campaigns.ts` |
| Email designer (blocks, 8 templates, live preview, CASL footer, one-click unsubscribe, consent-checked sending) | `app/emails/`, `lib/email/`, `app/u/` |
| Reports | `app/reports/` |
| Tests (58) | `tests/` (`npm test`) |

## Going live (checklist)

1. **Supabase**: create a project in *Canada (Central)*, run `supabase/migrations/0001_init.sql` in the SQL editor, copy the URL and service-role key.
2. **Vercel**: import the GitHub repo, add the variables from `.env.example`, set a strong `CRM_PASSWORD`, and add the domain `crm.leofalkovsky.com` (one DNS record at GoDaddy).
3. **Anthropic API key**: turns Ava from demo replies into real conversations.
4. **Twilio** (texts): buy a 705 number, set its incoming-message webhook to `https://crm.leofalkovsky.com/api/sms/inbound`.
5. **Resend** (email): verify leofalkovsky.com, then set `EMAIL_FROM`.
6. **Websites**: add the chat bubble to both sites:
   `<script src="https://crm.leofalkovsky.com/widget.js" data-name="Ava" defer></script>`
   and point the forms at `https://crm.leofalkovsky.com/api/leads`. Forms need a "Yes, text me" consent tick-box for Ava to text (CASL).
7. Test with **your own phone and email**, then set `LIVE_SENDING=true`.

**Scheduler:** Vercel's free plan runs scheduled jobs once a day (`vercel.json`: digest 7:30 am, sweep 8 am Toronto). Texts held for quiet hours and 1-3-7 day follow-ups go out on that daily sweep. For sends every 15 minutes, use Vercel Pro or a Supabase cron calling `/api/cron`.

## Still to come (from the build plan)

Buyer listing alerts from the prototype; Google sign-in; Gmail sending; booking from Google Calendar; the MLS® feed adapter (PropTx / CREA DDF).
