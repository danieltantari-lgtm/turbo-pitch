# Turbo Pitch

An original 1v1 car-soccer game for phone browsers, in a single HTML file.
Two cars, one ball, two goals — first to lead when the 2:00 clock runs out
wins; a tie goes to golden goal.

**Play:** open `index.html` in a browser (landscape on a phone). Left thumb
is a virtual stick — it steers, push up to drive, pull down to reverse —
with BOOST and JUMP buttons on the right. Six boost pads refill your boost.
The camera rides over your shoulder, chase-style, with a radar in the
top-left corner so you can keep track of the ball.

**Tech:** hand-rolled WebGL (no engine, no libraries), fixed-step physics,
a CPU opponent, and a car model built in Blender and baked into the file.
Everything runs offline from the one file.

**Files:**
- `index.html` — the current game (stage 4)
- `index-stage1.html` … `index-stage4.html` — build checkpoints
- `models/` — the Blender car script (`build_car.py`), the exported OBJ,
  and the converter that bakes it into the game
- `NOTES.md` — build notes and stage history

Built with Muse.

## Also in this repo: the Claude Code build

`claude-build/` holds a second, independent version of the same game,
built by Claude Code from the same original prompt (kept in
`claude-build/PROMPT.md`). It is a top-down 2.5D take with three CPU
difficulty levels, a choice of match length and end-of-match stats.
Play it at https://danieltantari-lgtm.github.io/turbo-pitch/claude-build/
