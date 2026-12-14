# Flexible My Trip release notes

Saved manual trips and saved Pip drafts use the same editor. Existing plan IDs, the
three-plan limits, separate actual spending, pinned map locations, and the explicit
cloud copy flow stay in place. The editor allows open days and extended plans up
to 90 days, 60 stops on a day, and 400 stops overall. A moved stop retains its order
relative to other moved stops, its pin, and its estimate. The destination's
existing stops stay ahead of it. No new conversation is stored in a saved plan;
legacy conversations remain in device records but are not displayed or synced.

## Compatibility

The existing storage key and Firestore account document are retained. The new
reader accepts older trips, normalizes their IDs without writing on read, and
preserves unrelated device records on edits. The older app does **not** understand
a day with no stops, more than 14 days, or more than 12 stops on a day. Such a
trip can become hidden in an older build, and older write paths can discard
unrecognized local rows. A previously opened tab with the old bundle cannot be
patched by this release. Refresh My Trip on each device/tab before editing or
syncing a flexible plan.

Once users have saved flexible plans, do not roll production back to the old
reader. Use a forward fix, or a rollback build with the flexible reader and
row-preserving writes still included. Verify an open day with a long itinerary and
confirmed pins through save/reopen, portable sync, and offline export before
promoting a replacement build. Updated tabs listen for changes and edit the current
record; a conflicting open stop form does not overwrite the newer stop. This does
not make local storage an atomic concurrent database.
