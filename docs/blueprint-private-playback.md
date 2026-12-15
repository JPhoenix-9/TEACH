# Blueprint private Bunny playback

This branch does not change lesson records, migrate videos, or switch existing delivery. It is inert until both server-only variables are set.

- `TEACH_BLUEPRINT_BUNNY_TOKEN_KEY`: Bunny Embed View token authentication signing key for library 841710, not its API/access key. Store it as a Vercel secret; never use a NEXT_PUBLIC prefix.
- `TEACH_BLUEPRINT_BUNNY_VIDEO_MAP`: JSON object mapping each published Blueprint source_step_id UUID to its corresponding Bunny video UUID in 841710. Leave both variables unset in Production until QA is complete.

For first QA, set the variables only on this Preview branch. Map one published lesson accessible to the synthetic Blueprint identity to the harmless test video 7f79cbb7-2ebb-43f8-ac35-3746ed80b8c9. Do not enable this mapping in production, change entitlements for real customers, or make a purchase. Confirm the authorized synthetic identity can play the clip, a different-module/no-access identity and signed-out request receive no signed link, unsigned embed/CDN requests still fail, and an unmapped lesson retains Wix playback. After training-video migration, use the full verified map. Keep Wix sources intact until paid playback is verified. Rollback: remove the preview mapping, or restore the previous verified deployment if the production feature has later been enabled.

The signer uses the caller's verified Supabase access token and the existing lesson RLS before creating a one-hour Bunny embed link. Both security toggles stay on and direct play remains off. Expiring links are bearer links until expiry. This does not implement DRM or revoke a copied link before it expires.
