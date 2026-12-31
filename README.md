# Claude Code plugins by dmchale

[![Test plugins](https://github.com/dmchale/claude-plugins/actions/workflows/test.yml/badge.svg)](https://github.com/dmchale/claude-plugins/actions/workflows/test.yml)

Add this marketplace once, then install the plugins you want. Each one switches on and off by itself.

| Plugin | What it does | Works in |
|---|---|---|
| [now-playing](#now-playing) | Shows what's playing on Spotify in a row above the prompt | Terminal, desktop app |
| [tide-pool](#tide-pool) | A tide pool look, with water that follows your pointer | Desktop and mobile apps |
| [glurp-glurp](#glurp-glurp) | A *Dungeon Crawler Carl* sticker easter egg | Desktop and mobile apps |
| [shh](#shh) | Trims chatty code comments without touching the code | Anywhere |
| [hitbox](#hitbox) | Outlines and names every part of the app a mod can change | Terminal, desktop app |
| [hud](#hud) | A game HUD that shows how much usage and context you have left | Desktop and mobile apps |

## Install

From a shell:

```
claude plugin marketplace add dmchale/claude-plugins
claude plugin install shh@dmchale
```

Swap `shh` for any plugin above. In a terminal session, the same commands work as `/plugin marketplace add …` and `/plugin install …`.

Claude Code may warn that a plugin's hook "may approve or rewrite every tool call". [It can say that about any mod](https://github.com/anthropics/claude-code/issues/118257), even an empty one, because it doesn't check what the mod does. None of these plugins hook tool calls: `claude plugin validate plugins/<name>`, run in a clone of this repository, lists the events each one does hook.

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `dmchale/claude-plugins`, then Add plugin.

To switch one off and on again:

```
claude plugin disable shh@dmchale
claude plugin enable shh@dmchale
```

## Updating

Claude Code doesn't fetch new versions from marketplaces you add yourself unless you ask:

```
claude plugin marketplace update dmchale
claude plugin update now-playing@dmchale
```

Then restart Claude Code. To get updates automatically, run `/plugin`, open the `dmchale` marketplace, and turn on auto-update.

## now-playing

A row above the prompt that shows what's playing on Spotify.

![The Now Playing row above the message box in the Claude desktop app: the Spotify logo, Dance To It by Tut Tut Child, 1:08 of 4:10, with heart, previous, pause, next and refresh buttons on the right](plugins/now-playing/docs/screenshot-desktop.png)

![The Now Playing row above the prompt in a terminal: Dance To It by Tut Tut Child, 0:18 of 4:10, with the same buttons on the right](plugins/now-playing/docs/screenshot-terminal.png)

- **Needs the Spotify connector**, added and signed in: Settings → Connectors at claude.ai or in the desktop app.
- **Previous, play/pause and next** control Spotify on whichever device is playing. Previous starts the song over, or goes to the one before in a song's first 4 seconds. A paused song keeps its row, so you can start it again from there. Spotify may take a second or two to follow, and may refuse on some accounts or devices; a message then says why.
- **The logo and title** open the track in Spotify, **↻** checks Spotify right away instead of waiting for the next look, and the heart shows whether it's in your library: press an empty one to save it, a filled one to take it back out.
- `/now-playing` hides the row or brings it back. It also hides itself when nothing is playing.
- However many sessions you have open, one asks Spotify for all of them: every 15 seconds while a song plays, less often otherwise, and not at all after you've been away for 15 minutes.
- Spotify withholds the details of some tracks from its connector. For those, the row says it can't tell you what's playing, and the play controls still work.
- Once a day at most, it checks this repository for a newer version. It sends nothing about you, and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` turns the check off.

The Spotify icon's shape comes from [Simple Icons](https://simpleicons.org/) (CC0). Spotify is a trademark of Spotify AB; this plugin is not affiliated with or endorsed by Spotify.

## tide-pool

You're looking down into a shallow tide pool: sea-glass greens by day, the same pool under the moon in dark mode.

![A mock-up of the Claude desktop app in light mode: a conversation on frosted glass over a sunlit pool, with a starfish, an anemone and kelp](plugins/tide-pool/docs/mockup-light.png)

![The same mock-up in dark mode: the pool under the moon, in deep teal](plugins/tide-pool/docs/mockup-dark.png)

*Mock-ups with made-up content. The pool and its colors are the real ones; the moving water isn't shown.*

- **Water (desktop app):** light drifts across the sand, your pointer leaves a wake, and each click sends out a ripple.
- **Still picture:** the phone, Reduce Motion, and any app that plays no shaders show the pool still.
- **Sound (desktop app):** quiet surf and soft cues, off until you press the speaker in the session's title bar.
- `/tide-pool` turns the look off for the session, along with any other theme that's set, and on again. `/tide-pool on` and `/tide-pool off` say which; use `on` if another plugin replaced the look.

The terminal and editors draw no themes, so there it does nothing.

**For plugin authors: drawing over the pool.** From a `ui.render` hook on `Backdrop`, answer with a single `Svg` that has a `viewBox`, and tide-pool lays it over the whole pool. The water holds still while you answer with one, so stop when you're done, and call `$.ui.invalidate('ui.render')` each time you start or stop. Your drawing shares a document with the pool's, so give its classes, ids and animations names of their own.

A theme of your own can offer the same: call `next(e)` before drawing your scene, and draw any `Svg` it returns on top.

## glurp-glurp

Type **dungeon crawler carl** in the prompt box and a GLURP! GLURP! sticker appears behind the conversation, tilts, and fades away. So do **dcc**, **my brother in carl**, **mongo is appalled** and **goddammit donut**, however you spell that last one. `/glurp` plays it on demand.

![The GLURP! GLURP! sticker tilted over the conversation in the Claude desktop app's Code tab, showing through the message panels](plugins/glurp-glurp/docs/screenshot-desktop.png)

- In a terminal, which has no backdrop to draw on, you get a "GLURP! GLURP!" toast instead.
- **Your theme stays.** Over a theme with a scene, such as tide-pool, the sticker is drawn into the scene, behind that theme's own frosted glass, and moving water holds still for the few seconds it plays. A theme that loads first has to [let other plugins draw over it](#tide-pool), as tide-pool does; over one that doesn't, you get the toast. A theme with no scene is set back when the sticker finishes.
- It plays once each time a phrase appears; clear the phrase from the box to arm it again.
- The phrase check happens on your computer. What you type isn't stored or sent anywhere.

*Dungeon Crawler Carl* is a book series by Matt Dinniman. This is a fan-made nod to it, not affiliated with or endorsed by the author or his publishers.

## shh

Cuts code comments down to what you couldn't get from reading the code. It deletes the ones that add nothing, shortens the rest, and leaves the code alone.

```
/shh                    uncommitted changes, or the last commit if there are none
/shh main..HEAD         comments added or changed in a range, commit or branch
/shh src/billing        every comment in a path
/shh all --dry-run      the whole codebase, showing the cuts without making them
```

It keeps the comments that explain why, along with license headers, TODOs and anything a tool reads. Commented-out code, and comments that contradict the code, are reported rather than changed.

Works with any language that has comments. Tested mostly on JavaScript and C#, so check the diff on anything else.

If another skill already uses the name, type `/shh:shh`.

## hitbox

For people making mods. Type `/hitbox` and the parts of the app a mod can draw get a bright outline with their name on it, as in a game's hitbox view. The names are the ones you'd write in a `ui.render` hook. Type it again to turn them off.

![A mock-up of the Claude desktop app with hitboxes on: pink outlines around each message and tool call, blue ones around the rows above the message box, and a green one around a side pane that lists every part](plugins/hitbox/docs/mockup.png)

*A mock-up with made-up content. The colors, names and pane text are the real ones.*

And in a terminal:

![Claude Code in a terminal with hitboxes on: pink outlines around the logo, a message and a reply, blue ones around the row above the prompt, small name tags on the one-line parts, and a green outline around the pane that lists every part](plugins/hitbox/docs/terminal.png)

The idea comes from the mods that draw *Hollow Knight*'s hitboxes:

![A Hollow Knight screenshot with hitboxes drawn: green lines along the ground and walls, red ones around the thorns, and a small yellow box on the Knight](plugins/hitbox/docs/hollow-knight-hitboxes.webp)

*Screenshot by [u/FiniteInfinity0](https://www.reddit.com/user/FiniteInfinity0/), from [This game has some janky hitboxes](https://www.reddit.com/r/HollowKnight/comments/x3cbr0/this_game_has_some_janky_hitboxes/) on r/HollowKnight. Hollow Knight is a game by Team Cherry; this plugin is not affiliated with or endorsed by them.*

- **Colors:** pink is the conversation, blue is around the message box, and green is everywhere else.
- **A pane** opens beside the chat with the full list, for the parts that aren't on screen or can't take an outline.
- **Empty spots show too:** the row above the message box, and the gutter to its right when the window is wide enough.
- **Some need a nudge:** type `/` to see the slash menu's marks, and right-click a message to see that menu's row and the name of what you clicked.
- **Backdrop** is listed but not outlined, so your theme stays as it is.
- **In a terminal** it also covers what only a terminal draws, such as the status line, the logo and permission prompts. One-line parts get their name beside them instead of an outline, to save space.
- **The pane** lists only the parts that the app you're in can draw.

## hud

Your limits as a game HUD, drawn behind the conversation. It comes with six themes, and `/hud <theme>` picks one by name or number (`/hud neon-coast` or `/hud 2`, say):

1. **Reliquary**, the one you start with: gothic glass orbs in a candlelit chapel.
2. **Neon Coast**: a flamingo and a shark on neon-ringed orbs, by a seaside boulevard at dusk.
3. **Pale Deep**: a moth and a snail in a drowned arcade, lit by lanterns.
4. **Clear Orbit**: a repair drone and an astronaut on the observation deck of a space station.
5. **Black Chrome**: a machine hand and a machine snake in an alley between stacked towers.
6. **Save Point**: pixel art, with a dragon and a wizard frog at a forest ruin.

![The HUD in the Claude desktop app: a red orb reading 92%, 5 hour, at the bottom left, a blue orb reading 76%, context, at the bottom right under seven amber flasks and Weekly 97%, and a dim gothic chapel with candles behind the conversation](plugins/hud/docs/screenshot-desktop.webp)

All six, some with a sidebar or side panel open, where the HUD moves over to fit:

![The six themes in a grid, each named underneath: Reliquary's candlelit chapel, Neon Coast's flamingo and shark, Pale Deep's moth and snail, Clear Orbit's drone and astronaut, Black Chrome's machine hand and snake, and Save Point's pixel-art dragon and wizard frog](plugins/hud/docs/themes.webp)

- **The left orb** (red in Reliquary) is what's left of your 5-hour limit, and it changes color and warns you at 20% or less. **The right orb** is what's left of the context window, and refills when the conversation is compacted. **The seven flasks** over it are what's left of your week, and empty from left to right. Each theme has its own: Neon Coast has five stars, Save Point seven coins.
- **It counts down.** The app's own context bar shows what you've used, so the two add up to 100%. A figure Claude Code doesn't have yet shows as `--`.
- **The liquid moves** (desktop app). It rolls and bubbles slowly, and drains to each new level with a slosh. `/hud animation` (or `/hud anim`) stops it, which saves power, and starts it again. With Reduce Motion on, it always stands still.
- **It fits around the chat** (desktop app). Open a sidebar and the orbs resize to the room beside the message box, a second or two later. When they get small, the captions go and the numbers stay. While Claude is asking you something, they keep their old place until you answer.
- `/hud` turns it off and on, and `/hud bg` (or `/hud background`) hides or shows the scenery and leaves the orbs. These, `/hud animation` and your theme are remembered in new sessions. `/hud themes` lists the themes with their numbers.
- **It replaces your theme** while it's on, colors included, and it's always dark. So it and tide-pool can't both show: the last one you turn on wins.

The terminal and editors draw no backdrop, so there it does nothing.

## Feedback

These are mostly tech demos. Issues are welcome; I'm not taking pull requests.

Mods have tests: `claude plugin test plugins/now-playing`, for example. They need Claude Code 2.1.358 or newer; 2.1.326 doesn't know theme sounds, so some of tide-pool's fail there. GitHub runs them on each push to `main`, and weekly against the latest Claude Code. It also runs `node tools/check-hitbox-parts.mjs`, which fails when Claude Code adds, moves or drops a part that hitbox should list.

`bash tools/check.sh` validates and tests everything. The repository's hook runs it before each push to `main`, and also stops the push if a plugin changed without a higher version (changes to its `tests`, `evals` or `docs` don't need one). Another hook stops commits that credit Claude as an author. Turn the hooks on once per clone:

```
git config core.hooksPath .githooks
```

shh has eval cases instead, which run Claude for real and so use your account:

```
claude plugin eval plugins/shh --scaffold --allow-tools Edit Write --no-publish
```

They check that the code is untouched, line for line, and that the comments worth keeping are still there.

## License

MIT; see [LICENSE](LICENSE). The Hollow Knight screenshot isn't covered: it belongs to its owners. Another exception is the color helper that tide-pool and hud use, `make-colors.js` and `make-colors.d.ts` in `plugins/tide-pool/hooks/` and `plugins/hud/hooks/`, copied unchanged from Claude Code's plugin-authoring skill.
