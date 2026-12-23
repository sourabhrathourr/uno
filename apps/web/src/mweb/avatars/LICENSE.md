# Avatar artwork

The 30 faces in `./faces` (`m01`–`m15` young men, `f01`–`f15` young women,
256px WebP) are **original artwork made for this project**.
They are our own assets: no third-party artwork, emoji set or avatar library
is used, and no attribution is required.

`generate-avatars.mjs` in this folder builds the WebP files from the 1024px
transparent source PNGs: it crops every head with the same square window,
centred on the neck so the chin and neck sit on one baseline, adds a short
fade over the neck cut, and exports 256px WebP. The app never calls any
third-party service for avatars at runtime.

Earlier sets (Avataaars, then Microsoft Fluent Emoji) have been removed
entirely, along with their ids `m16`–`m25` / `f16`–`f25`.
