# Your WanderWhiz data

## Plan without an account

Your trips, favorites and expense records stay in this browser by default. Clearing this site's browser data also clears its local copies; only do this after saving any itinerary you want to keep. That does not remove synced copies or downloaded files. Signing out of sync does not clear local trip copies from a shared device.

## Copy an individual trip (where available)

My Trip offers optional email sign-in. After verifying your email, select a trip and confirm **Sync this trip**. Signing in by itself does not upload your plans. The selected itinerary snapshot can include its trip name, destination, dates, stops, notes and planned budget. It does not include your favorites collection, spending ledger or Pip messages.

On another device, sign in with the same verified email and choose **Copy to this device**. This is a manual copy, not automatic two-way syncing. It can replace the local copy of that trip after confirmation. An earlier copy stays on any other device until you remove it there.

## Keep or remove a copy

- **Read offline:** Download an itinerary from the trip page. The file can contain your dates, stops and notes; share it only with people you intend to have those details. It is a read-only copy, not an importable backup for expenses or favorites.
- **Remove a synced copy:** In My Trip, sign in to trip sync if you are signed out, find the trip in **In your account**, and choose **Remove cloud copy**. This does not delete local or downloaded copies.
- **Remove a device copy:** Open that trip under My Trip and choose **Delete plan** in its settings, or remove the relevant expense or favorite in its own view. Downloaded files can be deleted where you saved them.
- **Current limits:** Removing a trip copy or a device backup does not close your sign-in account. Where the private travel workspace is enabled, Manage account data allows account and cloud-copy deletion after password confirmation. It does not remove travel data saved on other devices.

## Back up this device

A verified email account can optionally back up WanderWhiz trips, favorites, expenses, budgets and itinerary activity. On **My Account / Sync**, the page shows what can be copied next. Choose **Confirm sync** to add missing plans to your account or to this device. This action leaves existing copies and other records, including favorites and expenses, alone. The separate **Send a full device copy** tool can replace the previous cloud snapshot, after review. On another device, open the same WanderWhiz address and use the same verified email. If versions differ, you can keep your existing trips, add missing trips only, or review before replacing matching trip plans. This is a manual snapshot, not continuous sync. Pip chats, sign-in data, device-only preferences, current location and unrelated browser storage are excluded. A backup is private to its verified account. It uses the existing Firestore database and replaces the previous device snapshot for that account; it does not delete existing local data or individually synced trips. Limits or failures leave the device data in place.

Restoring may replace matching data on your current device, and keeps keys missing from the backup. Download an importable copy of this device before replacing differing local data, and store this file privately. You can also delete the cloud copy without deleting device data. Neither method enables Firebase's paid database backup, point-in-time recovery, or managed restore.

## Sync the private travel workspace

Where the optional private travel workspace is enabled, first review what's on this device and in your account, then confirm. You may opt in to syncing new records and conflict-free one-sided edits while WanderWhiz is open, including after leaving the workspace panel. Plans, favorites, budgets, expenses, and progress are separate records. A plan changed on both sides is reviewed as a whole; this does not merge two edits to different days of that plan. Automatic sync never deletes a record or chooses a winner between competing changes. Review explicitly before replacing or removing a record. Automatic sync pauses offline and resumes when the connection returns, subject to account and conflict checks. Signing out stops account sync; a different account requires its own review and consent. Local travel copies remain on this device.

## When you use connected tools

Explore, maps, weather, events, exchange rates and Pip need network services. For example, destination or place searches may be sent to providers to look them up, and what you send to Pip may be processed by the assistant's configured provider. Some free model providers may retain chat content or use it to improve their models; consult [OpenRouter's provider policies](https://openrouter.ai/docs/guides/routing/provider-selection) and [privacy policy](https://openrouter.ai/privacy). These policies depend on the routed endpoint and account settings; WanderWhiz does not promise zero retention or anonymity. Saved notes and spending-ledger contents are not sent directly to Pip. The app screens obvious identifiers before provider calls, but no filter can identify all sensitive information. Do not enter passwords, payment details, personal identifiers or private booking references. Sharing browser location is optional; use the manual city search when you prefer.

### Route calculations

When a route needs an external provider, WanderWhiz sends the coordinates of the stops and the requested travel mode to calculate it. Geoapify is used as a backup when our own walking or driving routes are unavailable.

### Optional Pip backup provider

OpenRouter remains the primary free route. The server-only Cloudflare Workers AI backup is disabled by default. Enable it only after verifying the account is on Workers Free, the selected model is eligible, the environment has approved scoped credentials, and the live protected preview passes a synthetic check. Do not add paid AI Gateway credits or upgrade the Workers plan. Backup is eligible for text/chat and itinerary requests on transient failure only; it does not receive device coordinates, tool results or messages matching the sensitive-detail filter. This filter is an extra precaution, not a reason to enter private information in chat. The backup cannot save, modify or delete any user record.
