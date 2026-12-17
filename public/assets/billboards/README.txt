BILLBOARDS — YOUR LIFE PHOTOS
============================

The coaster rides past a row of billboards. By default they show stylish
placeholders. To show YOUR photos, do one of the following:

OPTION A — EASIEST (drop-in, no editing)
  1. Put your images in THIS folder.
  2. Name them with a leading number to set the order:
        01.jpg, 02.jpg, 03.png, ...
  3. Reload the page. Up to 20 are detected automatically (01..20).
     Supported types: .jpg .jpeg .png .webp
  The caption will be the file name (e.g. "01" or "summer-2015").
  For fast loading, export as WebP with the longest edge at 208 pixels.
  Apply pixel art effects before export. The game displays files as provided.

OPTION B — RICHEST (custom captions + years)
  Edit manifest.json in this folder and list your photos:
     {
       "photos": [
         { "file": "01.jpg", "year": "1998", "caption": "Where it all began" },
         { "file": "02.jpg", "year": "2010", "caption": "The big trip" }
       ]
     }
  The number of billboards along the track equals the number of photos.

NOTES
  - Files must live in this same folder.
  - In dev (npm run dev), just refresh the browser after adding files.
  - In a production build, run `npm run build` again so new files are
    copied into dist/.
