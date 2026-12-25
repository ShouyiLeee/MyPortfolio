# DT Le Truong: portfolio

Live at [dt-shouyilee.vercel.app](https://dt-shouyilee.vercel.app). The page is one continuous flight: scrolling moves a ship from a home world past seven other stops, one for each section and project.

## Things to play with

- Drag a planet to spin it, or click it to send out a scan wave. Dragging the black hole tips its disc.
- Click the ship for a barrel roll.
- Point at a skill group to light its band in the planet's rings.
- Use the left and right arrow keys to fly between stops.

## Run it

```bash
npm install
npm run dev     # http://localhost:3000
npm run build
npm run lint
```

Pushing to `main` deploys to Vercel.

## Where things live

| Path | What it does |
| --- | --- |
| `lib/content.ts` | Text, links and projects. Start here to edit the page. |
| `app/globals.css` | Colours, type and layout |
| `lib/scene/flight.ts` | Camera framing, sun direction and ship pose for each stop |
| `lib/scene/worlds.ts` | Planet palettes and terrain settings |
| `lib/scene/baker.ts` | Generates planet surfaces on the GPU at load |
| `lib/scene/planet.ts`, `deep-space.ts` | Planet, atmosphere, ring, star and black hole shaders |
| `lib/scene/post.ts` | Bloom, lens flare, motion blur, colour grading |
| `lib/scene/engine.ts` | Render loop and quality tiers |
| `tools/blender/build-ship.py` | Models the ship and bakes its textures |

To add a project, add an entry to `PROJECTS` and `STOPS` in `lib/content.ts` and a matching station in `lib/scene/flight.ts`. The page order and the station order must match.

## Performance

- No planet textures are downloaded. The only 3D asset is `public/models/ship.glb`.
- The 3D code loads after the text has painted.
- The quality tier is picked from the GPU, and resolution adapts to the frame rate. Visitors can override it under Graphics in the header.
- Without a usable GPU, or with Graphics set to Off, the page shows `public/still.webp`.
- With reduced motion turned on, the flight becomes cuts between stops.

Add `#debug` to the URL to get the running engine as `window.flight` in the console.

## Rebuild the ship

```bash
pip install "bpy==4.5.*" --extra-index-url https://download.blender.org/pypi/   # Python 3.11
python tools/blender/build-ship.py out 2048
npx @gltf-transform/cli optimize out/ship-raw.glb public/models/ship.glb --compress meshopt --texture-compress webp --texture-size 1024 --simplify false
```
