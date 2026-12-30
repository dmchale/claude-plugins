# Claude Code plugins by dmchale

Add this marketplace once, then install the plugins you want. Each one switches on and off by itself.

| Plugin | What it does | Works in |
|---|---|---|
| [now-playing](#now-playing) | Shows what's playing on Spotify in a row above the prompt | Terminal, desktop app |
| [tide-pool](#tide-pool) | A tide pool look, with water that follows your pointer | Desktop and mobile apps |
| [glurp-glurp](#glurp-glurp) | A *Dungeon Crawler Carl* sticker easter egg | Desktop and mobile apps |
| [shh](#shh) | Trims chatty code comments without touching the code | Anywhere |

## Install

From a shell:

```
claude plugin marketplace add dmchale/claude-plugins
claude plugin install shh@dmchale
```

Swap `shh` for any plugin above. In a terminal session, the same commands work as `/plugin marketplace add …` and `/plugin install …`.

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

![The Now Playing row above the prompt box in the Claude desktop app: the Spotify logo, If I Had $1,000,000 by Barenaked Ladies, 4:26, with Open in Spotify and a heart on the right](plugins/now-playing/docs/screenshot-desktop.png)

![The Now Playing row above the prompt in a terminal: If I Had $1,000,000 by Barenaked Ladies, 4:26, with Open in Spotify and a heart on the right](plugins/now-playing/docs/screenshot-terminal.png)

- **Needs the Spotify connector**, added and signed in: Settings → Connectors at claude.ai or in the desktop app.
- **Open in Spotify** opens the track, and **♡** saves it to your library.
- `/now-playing` hides the row or brings it back. It also hides itself when nothing is playing.
- However many sessions you have open, one asks Spotify for all of them: every 15 seconds while a song plays, less often otherwise, and not at all after you've been away for 15 minutes.
- Spotify withholds the details of some tracks from its connector. For those, the row says it can't tell you what's playing.
- Once a day at most, it checks this repository for a newer version. It sends nothing about you, and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` turns the check off.

The Spotify icon's shape comes from [Simple Icons](https://simpleicons.org/) (CC0). Spotify is a trademark of Spotify AB; this plugin is not affiliated with or endorsed by Spotify.

## tide-pool

You're looking down into a shallow tide pool: sea-glass greens by day, the same pool under the moon in dark mode.

- **Water (desktop app):** light drifts across the sand, your pointer leaves a wake, and each click sends out a ripple.
- **Still picture:** the phone, Reduce Motion, and any app that plays no shaders show the pool still.
- **Sound (desktop app):** quiet surf and soft cues, off until you press the speaker in the session's title bar.
- `/tide-pool` brings the look back if another plugin replaced it. `/tide-pool off` turns it off for the session, along with any other theme that's set.

The terminal and editors draw no themes, so there it does nothing.

## glurp-glurp

Type **dungeon crawler carl** in the prompt box and a GLURP! GLURP! sticker pops up behind the conversation, wobbles, and zooms away. So do **dcc**, **my brother in carl**, **mongo is appalled** and **goddammit donut**, however you spell that last one. `/glurp` plays it on demand.

![The GLURP! GLURP! sticker tilted over the conversation in the Claude desktop app's Code tab, showing through the message panels](plugins/glurp-glurp/docs/screenshot-desktop.png)

- In a terminal, which has no backdrop to draw on, you get a "GLURP! GLURP!" toast instead.
- **It resets the session's theme** when it finishes, so it also clears a theme set by another plugin. With tide-pool, run `/tide-pool` to get the pool back.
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

## Feedback

These are mostly tech demos. Issues are welcome; I'm not taking pull requests.

Mods have tests: `claude plugin test plugins/now-playing`, for example.

## License

MIT; see [LICENSE](LICENSE). The exception is tide-pool's color helper, `make-colors.js` and `make-colors.d.ts` in `plugins/tide-pool/hooks/`, copied unchanged from Claude Code's plugin-authoring skill.
