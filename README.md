<!-- Powered by https://skillbay.dev -->

<br>

<p align="center">
  <a href="https://skillbay.dev"><img src="media/logo.svg" width="128" height="128" alt="FOV Maker: a lamp over a wet street, seen through a frame bent by a wide lens"></a>
</p>

<h1 align="center">FOV Maker</h1>

<p align="center">
  <b>Walkable first-person scenes that pass for real footage.</b><br>
  An agent skill that builds a place you walk through a chest-mounted action camera:<br>
  at night, in a storm, in a whiteout or by headlamp. three.js, in the browser, from code alone.
</p>

<p align="center">
  <a href="#the-gallery">Gallery</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="#how-a-scene-is-made">How a scene is made</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="#install">Install</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="#your-first-scene">First scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="#whats-inside">Inside</a>
</p>

<p align="center">
  <img alt="three.js r186" src="https://img.shields.io/badge/three.js-r186-14110e?style=flat-square">
  <img alt="WebXR with an Xbox pad" src="https://img.shields.io/badge/WebXR-Xbox%20pad-14110e?style=flat-square">
  <img alt="Code only: no image files, no downloaded models" src="https://img.shields.io/badge/assets-code%20only-14110e?style=flat-square">
  <img alt="Node 20 or later" src="https://img.shields.io/badge/node-20%2B-14110e?style=flat-square">
  <a href="https://skillbay.dev"><img alt="Powered by skillbay.dev" src="https://img.shields.io/badge/powered%20by-skillbay.dev-f0a43a?style=flat-square"></a>
</p>

<br>

## One camera, every place

A small waterproof action camera strapped to the chest of someone walking a place: that is the whole look. The camera never changes, so the place carries all the variety. Ask an agent for *"a chest-cam walk through a fish market at 4 a.m. in sleet"* and the skill takes it from a brief to a scene a laptop draws at up to sixty frames a second.

<table>
  <tr>
    <th width="33%" align="left">The camera</th>
    <th width="33%" align="left">The light</th>
    <th width="33%" align="left">The place</th>
  </tr>
  <tr>
    <td valign="top">A bent wide lens, a chest-height bounce, exposure that lags, sensor noise, water and frost on the dome. Edges built up over frames, so nothing crawls.</td>
    <td valign="top">Lamps in candela, a baked shadow for every one, light in the air instead of glowing fog, rain lit only where a lamp reaches, wet ground that mirrors the lamps.</td>
    <td valign="top">Models that hold at one metre, nothing a visitor can walk through, sixty frames at most so the fan stays quiet, sound recorded with ElevenLabs, VR with an Xbox pad.</td>
  </tr>
</table>

<br>

## The gallery

Eight places made with this method. Each one plays in the browser: click a picture to walk it.

<p align="center">
  <img src="media/hero.webp" width="100%" alt="Eight places walked with FOV Maker: a container port in a typhoon, a polar station in a whiteout, a mountain forest by night vision, a ruined town on a glowing river, a fortress over lava, a royal capital in fog, a wood of glowing mushrooms and a port city on Mars in a dust storm">
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/typhoon-container-terminal/"><img src="media/scenes/typhoon-container-terminal.webp" width="100%" alt="Typhoon Container Port: rain driving through floodlights between lashed container stacks"></a>
      <h3>Typhoon Container Port</h3>
      <sub>01:17&nbsp;·&nbsp;a typhoon coming ashore&nbsp;·&nbsp;floods on 35 m masts&nbsp;·&nbsp;23 lookdev rounds</sub>
      <p>A terminal shut down for the storm: lashed stacks, a crane parked with its boom raised, tractors chocked, rain in sheets and gusts that shove the camera.</p>
      <p><a href="https://skillbay.dev/demos/typhoon-container-terminal/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/typhoon-container-terminal">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/typhoon-container-terminal.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/typhoon-container-terminal.jpg">Still</a></p>
    </td>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/whiteout-polar-station/"><img src="media/scenes/whiteout-polar-station.webp" width="100%" alt="Whiteout Polar Station: a red station on legs fading in and out of blowing snow"></a>
      <h3>Whiteout Polar Station</h3>
      <sub>15:40&nbsp;·&nbsp;a daytime whiteout, 21 m/s&nbsp;·&nbsp;2,000 lux of overcast&nbsp;·&nbsp;6 lookdev rounds</sub>
      <p>A red station on legs, a tracked tractor by the hand line, fuel sleds and a flag line, 35 m of visibility, snow dug from the windward side and packed into everything.</p>
      <p><a href="https://skillbay.dev/demos/whiteout-polar-station/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/whiteout-polar-station">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/whiteout-polar-station.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/whiteout-polar-station.jpg">Still</a></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/night-vision-mountain-forest/"><img src="media/scenes/night-vision-mountain-forest.webp" width="100%" alt="Night Vision Mountain Forest: a trail through beech trees in a headlamp's beam"></a>
      <h3>Night Vision Mountain Forest</h3>
      <sub>02:00, no moon&nbsp;·&nbsp;a headlamp and a night-vision tube&nbsp;·&nbsp;11 lookdev rounds</sub>
      <p>236 m of switchbacks from a brook and its footbridge, through beech into spruce, past a hunter's high seat. Press N and the forest turns green through the tube.</p>
      <p><a href="https://skillbay.dev/demos/night-vision-mountain-forest/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/night-vision-mountain-forest">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/night-vision-mountain-forest.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/night-vision-mountain-forest.jpg">Still</a></p>
    </td>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/green-river-ruined-city/"><img src="media/scenes/green-river-ruined-city.webp" width="100%" alt="Green River Ruined City: roofless terraces above a river glowing green from within"></a>
      <h3>Green River Ruined City</h3>
      <sub>01:40&nbsp;·&nbsp;still, under a low overcast&nbsp;·&nbsp;lit by the river itself&nbsp;·&nbsp;8 lookdev rounds</sub>
      <p>A ruined walled town on a river that glows green from within, its light worked out in every stone. Roofless terraces, a bridge of three arches, a square with a dry fountain.</p>
      <p><a href="https://skillbay.dev/demos/green-river-ruined-city/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/green-river-ruined-city">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/green-river-ruined-city.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/green-river-ruined-city.jpg">Still</a></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/lava-black-fortress/"><img src="media/scenes/lava-black-fortress.webp" width="100%" alt="Lava Black Fortress: fire baskets on a stone bridge over a moat of lava"></a>
      <h3>Lava Black Fortress</h3>
      <sub>02:10&nbsp;·&nbsp;inside a live crater&nbsp;·&nbsp;lava, forges and fire baskets&nbsp;·&nbsp;10 lookdev rounds</sub>
      <p>A basalt fortress over a moat of lava broken into glowing rafts, in the colours of a black body. Fire baskets on the bridge, ash drifting down, embers rising.</p>
      <p><a href="https://skillbay.dev/demos/lava-black-fortress/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/lava-black-fortress">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/lava-black-fortress.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/lava-black-fortress.jpg">Still</a></p>
    </td>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/foggy-royal-capital/"><img src="media/scenes/foggy-royal-capital.webp" width="100%" alt="Foggy Royal Capital: oil lanterns along a street of soaked setts in river fog"></a>
      <h3>Foggy Royal Capital</h3>
      <sub>03:40&nbsp;·&nbsp;an hour after rain, in river fog&nbsp;·&nbsp;oil lanterns only</sub>
      <p>Through a twin-towered gatehouse into a walled capital, up a street of soaked setts to the market cross, lit only by lanterns that flicker at 1900 K.</p>
      <p><a href="https://skillbay.dev/demos/foggy-royal-capital/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/foggy-royal-capital">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/foggy-royal-capital.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/foggy-royal-capital.jpg">Still</a></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/glowing-mushroom-forest/"><img src="media/scenes/glowing-mushroom-forest.webp" width="100%" alt="Glowing Mushroom Forest: a roof of giant mushroom caps glowing blue over a dark wood"></a>
      <h3>Glowing Mushroom Forest</h3>
      <sub>02:40, just after rain&nbsp;·&nbsp;lit only by what glows&nbsp;·&nbsp;14 lookdev rounds</sub>
      <p>A wood with no trees: parasol mushrooms 12 m tall for a roof, about 2,600 grown from a seed, blue glowing gills over a floor that glows a faint violet, and a giant 17 m tall at the end of the trail.</p>
      <p><a href="https://skillbay.dev/demos/glowing-mushroom-forest/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/glowing-mushroom-forest">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/glowing-mushroom-forest.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/glowing-mushroom-forest.jpg">Still</a></p>
    </td>
    <td width="50%" valign="top">
      <a href="https://skillbay.dev/demos/mars-colony-city/"><img src="media/scenes/mars-colony-city.webp" width="100%" alt="Mars Colony City: a road lamp on a dusty boulevard between market vaults and habitat towers, a six-wheeled rover in the dust"></a>
      <h3>Mars Colony City</h3>
      <sub>22:40&nbsp;·&nbsp;a local dust storm&nbsp;·&nbsp;pooled road lamps and a ship's engines&nbsp;·&nbsp;15 lookdev rounds, then eight of notes</sub>
      <p>A working port city on Mars, walked in a pressure suit: market vaults, habitat towers joined by bridges, greenhouses under pink lamps. Every four minutes a ship drops out of the dust, brakes all the way down onto a tower's arms, and the dust it raises hides the town.</p>
      <p><a href="https://skillbay.dev/demos/mars-colony-city/"><b>Walk it</b></a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="https://skillbay.dev/skills/mars-colony-city">The scene</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/mars-colony-city.mp4">Video</a>&nbsp;&nbsp;·&nbsp;&nbsp;<a href="media/scenes/mars-colony-city.jpg">Still</a></p>
    </td>
  </tr>
</table>

**How it was made.** The mushroom wood is the worked example below, step by step: the questions at the brief, the drawing in lines and the walk in lines that were agreed before anything was lit, fourteen lookdev rounds, and the checks. See [Your first scene](#your-first-scene). The Mars city was the first made by someone who installed the skill from this repository, and what it lacked went back into the kit.

<br>

## How a scene is made

Nothing costly is done before the place is agreed, and nothing agreed moves afterwards.

<table>
  <tr>
    <td width="42%" valign="top">
      <h3>1. A brief, and five questions</h3>
      <p>Where, what hour, what weather, what stands there at real sizes, what lights it. Then five questions, asked now and answered before anything is built: timed on a real machine? a headset? sound recorded with ElevenLabs, made in code, or none? how many rounds of lookdev? the plan in 2D first, or straight to the 3D line sketch?</p>
      <h3>2. Drawn in lines, walked in lines</h3>
      <p>Every model of the place is built at its true size and drawn in lines through the camera's own lens: a plan, six frames, the walk. Once that is agreed, the same lines become a place to walk in. Two yeses, both before a single lamp is lit.</p>
    </td>
    <td width="58%" valign="top">
      <img src="media/method/lines-walk.webp" width="100%" alt="The walled capital walked in lines: the gatehouse drawn from the scene's own models, the walk's route dashed in red">
      <p align="center"><sub>The capital, walked in lines before anything was lit.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="42%" valign="top">
      <h3>3. Built to the millimetre</h3>
      <p>Modelling only adds detail: bolts, hinges, lettering, cables. Every piece that was drawn stays where it was to the millimetre, and the scene check fails until any other change is drawn and agreed again.</p>
    </td>
    <td width="58%" valign="top">
      <img src="media/method/lines-over-lit.jpg" width="100%" alt="Six lit frames of the capital with the agreed line drawing laid over them">
      <p align="center"><sub>The finished frames, with the agreed lines laid over them.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="42%" valign="top">
      <h3>4. Light, materials, air, weather</h3>
      <p>Light first, then what things are made of, what glows, the air and the weather, then the camera. Each round renders six fixed frames for a blind critic that has seen nothing else; the worst one or two faults are fixed at their physical cause.</p>
      <h3>5. Checked, timed and heard</h3>
      <p>Walked into every object, timed by hand on a real laptop, walked in an emulated headset with an Xbox pad, and recorded offline so the footsteps can be counted against the camera's bounce.</p>
    </td>
    <td width="58%" valign="top">
      <img src="media/method/rounds-shot-1.webp" width="100%" alt="One frame of the container port from the first lookdev round to the last, with the blind critic's score on each">
      <p align="center"><sub>One frame of the container port, round 1 to round 23. Every big jump came from light.</sub></p>
    </td>
  </tr>
</table>

<br>

## Install

A new project, ready to run a scene the moment it is installed:

```bash
npx fov-maker init my-scenes        # the host, the skill and a package.json
cd my-scenes
npm install                         # three.js, the fonts, Playwright and sharp, copied into public/vendor/
npx playwright install chromium     # the browser the scripts draw and check with
node .claude/skills/fov-maker-v2/scripts/new-scene.mjs my-first-place
npx fov-maker serve                 # http://127.0.0.1:5180/demos/my-first-place/
```

`init` writes a small host: the stage and headset runtime every scene loads (`public/demos/_shared/`), a static server with the headers a scene expects, and the skill itself in `.claude/skills/fov-maker-v2`, where Claude Code finds it (`init --for codex` or `--for gemini` puts it in `.agents/skills/fov-maker-v2` instead, for Codex and Gemini CLI). `npm install` runs `fov-maker vendor` after it, which copies three.js r186 and the four typefaces the pages use into `public/vendor/`. Nothing is fetched from a CDN when a scene runs.

Before it is on npm, or to work on the skill itself, run it from a clone; `init` then makes the project depend on that folder:

```bash
git clone <this repository> fov-maker
node fov-maker/bin/fov-maker.mjs init my-scenes
```

### Into your agent

The skill is one folder, `fov-maker-v2`, with `SKILL.md` at its top: the [Agent Skills](https://agentskills.io) format, which each agent reads from a folder of its own. `npx fov-maker install` copies it there, for the project you are in or for every project on this machine (`--global`). Already have a site with its own `public/demos/`? This is all it needs.

| Agent | This project | Every project on this machine | To see it there |
|---|---|---|---|
| Claude Code | `npx fov-maker install` | `npx fov-maker install --global` | `/skills` |
| Codex (CLI, IDE extension, app) | `npx fov-maker install --for codex` | `npx fov-maker install --for codex --global` | `/skills`, or type `$` |
| Gemini CLI | `npx fov-maker install --for gemini` | `npx fov-maker install --for gemini --global` | `/skills list` |
| Claude app (web and desktop) | a ZIP, uploaded: [the Claude app](#the-claude-app) | the same upload | Customize > Skills |
| Any other agent that reads skills from a folder | `npx fov-maker install --dir <that folder>` | | |

Where it lands: Claude Code reads `.claude/skills/` in the project and `~/.claude/skills/` in your home folder. Codex and Gemini CLI both read `.agents/skills/` and `~/.agents/skills/`, so `--for codex` and `--for gemini` write to the same place and one copy serves both (the same as `--dir .agents/skills`, or `--dir ~/.agents/skills` for every project).

Claude Code and Codex notice a new skill without a restart; if it does not show, run `/reload-skills` in Claude Code, or restart Codex. Gemini CLI looks when a session starts; in one already open, run `/skills reload`. Then ask for a place in a line, "a chest-cam walk through a harbour at 3 a.m. in the rain", or call the skill by name: `/fov-maker-v2` in Claude Code, `$fov-maker-v2` in Codex.

A copy installed for every project has no project around it, so its scripts take the project from the folder they are run in: run them from the one `init` made, or name it with `FOV_APP=<folder>`.

#### The Claude app

The Claude app, on the web and on the desktop, takes a skill as a ZIP with the skill's folder at its top. Make one:

```bash
npx fov-maker install --dir .                                          # writes ./fov-maker-v2
zip -r fov-maker-v2.zip fov-maker-v2                                   # macOS, Linux
Compress-Archive -Path fov-maker-v2 -DestinationPath fov-maker-v2.zip  # Windows PowerShell
```

Turn on code execution first: "Create and edit files" in Settings > Capabilities (on a Team or Enterprise plan it is turned on for everyone under Organization settings > Plugins & skills). Then upload the ZIP under Customize > Skills: **+**, then **Create skill**, then **Upload a skill**. A skill turned on there also loads in Claude Code signed in with the same Claude account. In the app, Claude follows the skill in its own sandbox; the scripts that draw, check and time a scene want Node 20, Playwright's Chromium and the project `init` makes, so for the whole loop use an agent that runs on your own machine.

**Updating.** A newer version replaces the skill's copy; nothing else changes. Give `install` the same `--for` and `--global` it was installed with, and upload a new ZIP to the Claude app:

```bash
npm install fov-maker@latest && npx fov-maker install --force    # from npm
git -C fov-maker pull && node fov-maker/bin/fov-maker.mjs install --force    # from a clone
```

A scene keeps the kit it was started from: `new-scene.mjs` copied the kit into its folder, and that copy belongs to the scene. To give a scene a newer kit, compare each file the kit's table marks "leaves alone" ([references/kit.md](references/kit.md#the-files)) with the new `kit/` and copy over the ones the scene never changed; `config.js` and `scene.js` stay the scene's own.

**What the scripts need.** Node 20 or later. The scripts find the host by themselves (or by `FOV_APP=<folder>`) and take Playwright's Chromium and `sharp` from it. `ffmpeg` on the PATH makes the walk's line animatic and runs the sound checks. Recorded sound is made by `scripts/make-sounds.mjs`, which asks ElevenLabs for each take and needs `ELEVENLABS_API_KEY` in the environment; a scene whose sound is made in code needs no key.

<br>

## Your first scene

Ask your agent for a place in a line. It follows `SKILL.md`, and the steps below are what it runs. This is how the [Glowing Mushroom Forest](https://skillbay.dev/skills/glowing-mushroom-forest) was made, with what was shown at each step.

**1. The brief, and four questions before anything is built.** The ask was a magical place, a forest of glowing mushrooms. The four questions: time it on a real machine (yes, the laptop it is shown on); a headset (yes); sound recorded with ElevenLabs, made in code, or none (recorded); how many lookdev rounds (about ten). The answers go into `config.js` as `ASKED`.

```bash
node <skill>/scripts/new-scene.mjs glowing-mushroom-forest
```

**2. The place in lines.** Every mushroom the scene builds, drawn from its own geometry: the plan, the six frames through the camera's own lens, the walk and the lamps with the light they put on the ground. The second round still had trees; the answer was "only mushrooms", and round 3 was the yes. Rounds 5 and 6 moved a fallen cap off the walk and stepped the walk round a leaning stem: each change drawn and shown again.

<p align="center">
  <img src="media/first-scene/lines-sheet.jpg" width="100%" alt="The mushroom wood in lines: the plan with the trail, the ring and the pool, and the six frames through the bent lens">
</p>

```bash
node <skill>/scripts/sketch.mjs glowing-mushroom-forest --walk
node <skill>/scripts/sketch.mjs glowing-mushroom-forest --approve "yes, go on"
```

**3. Walk it in lines.** The same lines drawn live in the browser, walked with the scene's own body and collisions, before a single light exists. The second yes.

<p align="center">
  <img src="media/first-scene/lines-walk.webp" width="80%" alt="Walking the mushroom wood in lines, the walk's route dashed in red">
</p>

```bash
node <skill>/scripts/sketch.mjs glowing-mushroom-forest --live ./lines
node <skill>/scripts/sketch.mjs glowing-mushroom-forest --approve-walk "walked it, build it"
```

**4. Light it, and judge it cold.** Each round renders the same six frames, and a critic who knows only what the place should be names the five worst giveaways and a score. The round then fixes one or two of them at their physical cause. After round 8 the look itself was changed: blue glows over a faintly violet floor, a wood meant to enchant, not frighten. Rounds 11 to 14 went past the ten agreed, on those words.

<p align="center">
  <img src="media/first-scene/rounds-shot-3.webp" width="80%" alt="One frame of the mushroom wood from lookdev round 1 to round 14, green glows turning blue from round 9">
</p>

```bash
node <skill>/scripts/lookdev.mjs glowing-mushroom-forest --brief "a chest-mounted action camera, walking a game trail at 02:40 just after rain, through a wood where mushrooms stand as tall as trees"
```

**5. Solid, sharp, fast, and held to its drawing.** The agreed lines fall on the lit frames' edges, because both come from the same geometry; the scene check fails if any piece moved by a millimetre. Nothing can be walked through, the headset check walks into a solid with an Xbox pad, and the frame is timed on the laptop it is shown on: 18 to 23 ms on its top two rungs.

<p align="center">
  <img src="media/first-scene/lines-over-lit.jpg" width="100%" alt="The six lit frames of the last round with the agreed lines laid over them">
</p>

```bash
node <skill>/scripts/check-scene.mjs glowing-mushroom-forest
node <skill>/scripts/check-vr.mjs glowing-mushroom-forest
```

What a place can have, and how to ask for it:

| A place with | Use |
| --- | --- |
| Lamps at night, rain, wet ground | the kit as it is |
| An overcast day, snow, a whiteout | `DAY` in `config.js` |
| A clear day's sun | `DAY.sun` |
| No lamps at all: a headlamp, night vision, a hillside | `BODY.headlamp`, `BODY.nvg`, `WORLD.terrain` |
| A river or lava that glows from within, open fire | `WORLD.river`, `buildFlames`, `buildCinders` |
| People walking and standing about | `--with people` |
| Deer, foxes, owls, pigeons and seven more | `--with animals` |
| Steps, platforms and ramps | `--with floors` |
| Lamps on a slope | `--with slopes` |

<br>

## What's inside

```
SKILL.md        the procedure the agent follows: the brief, the lines, the build, the checks, the release
kit/            a runnable scene: the camera body, lamps, shadows, air, rain, ground, river, sky,
                the walker, quality tiers, sound and the headset. A new scene rewrites two files.
modules/        animals, people, floors and slopes, copied in only where a place needs them
scripts/        new-scene, sketch, lookdev, make-sounds, check-scene, check-vr, record-sound
references/     the why behind every part, and what a new place can break
bin/            npx fov-maker: init, vendor, serve and install
host/           what init writes: the stage and headset runtime, a static server, the page icon
test/           the skill's own quick tests, a few seconds without a browser: npm test
```

<br>

## Colour and materials

[Choose how each surface catches the light](references/materials.md). The kit includes lime plaster, glazed tiles, brass and bone. Place a streak beneath a bracket or a puddle beneath a roof leak. A flat floor can carry stone chips and a metal inlay. All of these are drawn in code.

Keep the same camera and lights across two rounds. Pass `--swatches regions.json` to `scripts/lookdev.mjs` to compare colour, luma and clipping on the same named patches in both frames.

From a source checkout, `FOV_APP=/path/to/project node --test test/surfaces.mjs` renders small panels in Chromium. It checks that changing tile dimensions affects the image and that runoff stays on the correct side of a wall. Use a project with the browser and vendor files installed.

## By the numbers

| Scene | Lookdev rounds | Frame time, hand-timed on an Apple-silicon laptop |
| --- | --- | --- |
| Typhoon Container Port | 23, blind critic | 14 to 16 ms at 1920 × 1080 |
| Whiteout Polar Station | 6, then more with each version | about 10 ms at 1920 × 1080 |
| Night Vision Mountain Forest | 11 | 13 to 15.5 ms on the levels the page settles on |
| Green River Ruined City | 8 | 12.7 to 14.0 ms at 2387 × 1550 |
| Lava Black Fortress | 10 | not timed |
| Foggy Royal Capital | 3 after a blockout | 14.6 to 18.3 ms at its top level, 2387 × 1550 |
| Glowing Mushroom Forest | 14, blind critic | 21 to 23 ms at its top level, 2387 × 1550; 18 to 20 ms on the level below |
| Mars Colony City | 15, blind critic, then eight rounds of notes from walking it | 9 to 14 ms at 1516 × 1074, 12.5 to 14 in the thick of the dust |

Every number has its source in [`references/scenes.md`](references/scenes.md), with what each place taught the kit.

<br>

## License

FOV Maker is free software under the [GNU Affero General Public License, version 3](LICENSE) (`AGPL-3.0-only`). Copyright © 2026 skillbay.dev.

A scene made with it holds the kit's files, so it is a work based on FOV Maker: it goes out under the same licence, and whoever walks it on the web is given a way to its source.

Three files under `host/public/demos/_shared/` (`stage.js`, `xr.js` and `xr-runtime.js`) are the demo stage and the VR runtime from skillbay.dev, and stay under the MIT License, as their first lines say. three.js and the fonts that `npm install` puts in `public/vendor/` keep their own licences, copied beside them.

<br>

<p align="center">
  <a href="https://skillbay.dev"><img alt="Powered by skillbay.dev" src="https://img.shields.io/badge/powered%20by-skillbay.dev-f0a43a?style=for-the-badge"></a>
  <br><br>
  <sub>FOV Maker is one of the agent skills at <a href="https://skillbay.dev">skillbay.dev</a>.</sub>
</p>
