# Portfolio design

Direction: Living letters · picked 23 December 2026
Mood: calm, elegant, technical
Project type: standalone

The idea: Egor's name is live geometry. Each letter becomes one part of the site. **E** unfolds into
QuotePaid, **g** into Solana Journal, **o** grows to frame About, **r** flattens into the line under the
email address. A coral handle pulls a line across any screen to show how it is made.

## Parts and intensity
| Part | Who sees it | Intensity | Notes |
|---|---|---|---|
| Home page | clients, employers | Showcase | signature moment: a letter unfolding into its section |
| Same page, reduced motion, no JavaScript or a very short window | anyone | Calm | an ordinary scrolling page with the same content |

## Colour
Tokens are in `css/site.css`; `js/site.js` reads them from there.
- Accent: coral `#FF5A42`. Only on the build handle. Focus rings are ink with a ground gap, for contrast.
- Ground `#D3E5DE`, ink `#0B2622`, line on ink `#9FD0C1`.
- `#FFB5A4` marks curve handles and measurements in the build view only.
- Themes: light only. The build view is the dark side of the same page.

## Type
Self-hosted in `assets/fonts`.
- Display: Gloock. Interface: Hanken Grotesk. Build view labels: Sometype Mono.
- The big letters are Gloock's own outlines, stored as points in `js/letters.js`.

## Shape and space
Square corners, no shadows, no cards. Page margin `--m`.

## Layout
- Wide: each project window takes about 63% of the width, with its text beside it.
- Narrow (up to 900 px, or taller than wide): window on top, text underneath.

## Motion
- Scroll drives everything. The page never takes over the scroll; it only follows it, smoothed over about 70 ms.
- Load: the outlines draw in 1.15 s, then fill. The text is readable from the first frame.
- Letters bend away from the pointer on the first screen and spring back.
- Controls change colour in 120 ms.
- Reduced motion: the pinned stage is not used at all; see the Calm row above.

## Defaults this direction overrides
| Default | Here instead | Why |
|---|---|---|
| No display face | Gloock | the letters are the idea, so they need character |
| Small radius | square corners | the letters bring the curves |
| Cards | plain windows on the ground | keeps the page quiet around one idea |

## Deliberate breaks from the taste
None.

## Files
`index.html`, `css/site.css`, `js/letters.js` (outlines), `js/site.js` (stage), `assets/work` (screenshots).
