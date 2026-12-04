# Race-day admin API

You can enter results from the Admin screen, or from a script or agent using an **admin token**.

**Minting a token:** go to Admin → Race day → Create token and copy it. Only a hash of the token is stored. Revoking tokens kills all of them.

**Making calls:** every call is a Supabase RPC.
- Use the URL `https://auyrojbqhmctumiagsbd.supabase.co/rest/v1/rpc/<name>`.
- Send the publishable key in the `apikey` header and pass the token as `p_admin_token`.
- Every call is written to `admin_actions` and shows in Admin → Race day (audit log).
- Calls are refused once the event is finalised.

```bash
curl -s https://auyrojbqhmctumiagsbd.supabase.co/rest/v1/rpc/admin_mark_cleared \
  -H "apikey: $VITE_SUPABASE_ANON_KEY" -H "Content-Type: application/json" \
  -d '{"p_runner":"a6adfe41-9133-4609-a50b-f3394f666484","p_seq":2,"p_admin_token":"'"$ADMIN_TOKEN"'"}'
```

## IDs (event JNJHJY)

| | id |
|---|---|
| Event | `895c8c60-1405-4e0b-a2a1-ba48a9f7cd95` |
| Jasmine (cut-off ladder) | `a6adfe41-9133-4609-a50b-f3394f666484` |
| Aaron (time gates) | `d11a0088-fd35-439f-9f27-70b1bc21c286` |

**Checkpoint `seq` values:**

| seq | Checkpoint |
|---|---|
| 1 | West Coast Hwy U-Turn (9.46 km) |
| 2 | Marina Barrage (16.8) |
| 3 | ECP Carpark D5 (24.6) |
| 4 | Meadows Carpark (35.2) |
| 5 | Republic Ave – Nicoll Hwy (38.5) |
| 6 | Finish |

**Demo event DEMO26:**
- Event `ebc392c8-3f52-4b44-938d-b58374478358`
- Jasmine `0bf373d6-9838-40f3-b203-b23adc7b6527`
- Aaron `72909930-1fe0-496d-93e2-6dbb1fec2b97`

## Results

| RPC | Args | Effect |
|---|---|---|
| `admin_mark_cleared` | `p_runner, p_seq` | Raises last cleared checkpoint to `p_seq` (never lowers). pending → running. |
| `admin_set_last_cleared` | `p_runner, p_seq` | Sets last cleared exactly (use to correct a mistake). |
| `admin_set_finish` | `p_runner, p_finish_seconds` | Status finished, chip time in seconds (4:29:59 → 16199), all checkpoints cleared. |
| `admin_set_status` | `p_runner, p_status, p_last_cleared_seq?` | `pending, running, finished, cut, dns, medical, cancelled`. `dns` zeroes checkpoints. |
| `admin_add_split` | `p_runner, p_label, p_km, p_elapsed_seconds, p_source?` | Adds a split for the live board (`manual` or `tracking`). |
| `admin_set_runner_start` | `p_runner, p_expected_start_at` | Override expected start (timestamptz). |

**How the gates are judged:** Aaron's gates are judged on `finish_seconds`, and a gate clears only when the chip time is strictly below its target. Jasmine's ladder is judged on `last_cleared_seq`.

## Event

| RPC | Args | Effect |
|---|---|---|
| `admin_lock_pledges` | `p_event, p_readiness?` | Locks pledges now. (They also lock automatically at `flag_off_at`.) |
| `admin_unlock_pledges` | `p_event` | Reopens, if before flag-off. |
| `admin_set_flag_off` | `p_event, p_flag_off_at` | Move flag-off (e.g. delayed start). |
| `admin_finalise` | `p_event` | Freezes results; settlement becomes final. |
| `admin_unfinalise` | `p_event` | Reopen results for corrections. |

**Session-only RPCs:** `admin_create_token`, `admin_revoke_tokens` and `admin_set_passphrase` need a signed-in admin, not a token.
