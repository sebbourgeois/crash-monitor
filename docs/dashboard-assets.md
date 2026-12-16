# Dashboard assets

Both dashboards load their assets from `public/assets/`. The live page uses inline SVG for its trend lines. The analytics page loads Chart.js for the time series.

| File | Source |
| --- | --- |
| `inter-latin.woff2` | `files/inter-latin-wght-normal.woff2` from `@fontsource-variable/inter@5.3.2`, distributed under the [SIL Open Font License](../public/assets/inter-LICENSE.txt) |
| `chart.umd.js` | `dist/chart.umd.js` from `chart.js@4.4.1`, with the source map reference removed, distributed under the [MIT License](../public/assets/chart-LICENSE.md) |
| `icons.svg`, `mark.svg` | Dashboard symbols and the Crash Monitor logo |
| `flight.webp` | Original background illustration generated with the built-in image generation tool and encoded as WebP at quality 91 |

## Illustration prompt

The left side of the illustration sits under the multiplier and the right side holds the rocket. Keep this composition when replacing the image.

```text
Create a single ultra-wide panoramic 2.5:1 digital illustration of a space rocket soaring over a moonlit alien mountain range. This is a polished, full-bleed atmospheric background for a dark dashboard. Only illustration, absolutely NO words, numbers, UI or borders.
Composition matters: leave the entire LEFT 45% of the image a very dark midnight-indigo, nearly empty sky with a few pinprick stars and very faint distant ridges along the bottom edge. All action is on the RIGHT. Center one iconic sleek retro-futuristic space rocket at 74% across, 40% down the image. Its whole body is visible, about 38% of the image HEIGHT long, pointed diagonally UP and RIGHT at 45 degrees. Sleek smooth silver-white hull with a brilliant violet conical nose, three curved purple fins, round deep navy glass porthole with lavender rim, beautiful violet and orange reflected rim lighting. A bright hot white and golden peach engine flame tapers into a long thin, gracefully sweeping curved luminous lilac and warm orange trail arcing away behind it towards lower center of the image. A dusting of sparks. Behind it in the distance a small dusky purple ringed planet in the upper middle of the sky at 52% across. Below in the lower quarter, several layers of jagged purple mountain silhouettes in deep shadow, receding into a thin glowing lavender horizon haze, with foreground dark violet cliffs framing the far right. Starry night sky with a few wispy purple nebula clouds and delicate star streaks.
Style: high-end stylized game environment concept illustration, graphic crisp silhouettes with dimensional shading, painterly atmospheric depth and very refined light, a restrained palette of midnight blue-black, rich violet and ultraviolet lavender with warm accents just in the rocket's flame. Dark, dreamy and dynamic. No typography or logo, no busy details on the left, no humans.
```
