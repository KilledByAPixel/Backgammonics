# 3D dice (short design)

Approved in conversation, 2026-12-02. Supersedes the roll-in plan in
`docs/morning-notes.md` ("The earlier plan").

**Intent.** The dice feel like dice: thrown, tumbling, landing on the roll.
On trial: the owner will judge the feel and may keep it or not.

**What the player sees.**
- The dice sit exactly where the flat ones were, but are cubes. At rest
  they face straight up, as the flat dice did (a slight tilt was tried and
  dropped by the owner).
- On a roll (the player's or the AI's) the two cubes spin in place at
  random and come to rest on the roll, lined up, in about 0.7 s (was 0.5 s).
- A double is two dice in the air and four once landed, as now. Used dice
  dim, as now. Nothing else changes.

**Approaches considered.**
- *Roll-in with bounces and collisions, about 1 s* (the earlier plan): more
  motion, but it needs a hand-over to the resting dice and tuning; the owner
  dropped it.
- *A 3D library (LittleJS, WebGL)*: a canvas over the SVG board for two
  cubes is more weight than the job needs.
- *Chosen: hand-made orthographic cubes in SVG.* Each visible face is the
  flat face (rect and pips) mapped by an affine `matrix()`, shaded by its
  normal, over the cube's outline. The spin is a random axis per die, 1.5 to
  3 turns, eased out, played backwards from the resting pose, so it always
  lands exactly.

**Constraints kept.**
- The roll still ends on the tracked timer (`later(ROLL.ms)`); frames are
  drawn on tracked timers too (every 16 ms), so `settle()`, `step()`,
  `?fast` and reduced motion work as before.
- The spins use `Math.random`, never the game's seeded generator.
- Each die keeps `data-value` (the face in front) and its classes.

**Left to the builder.** Tilt angles, light direction, shading strength,
die size (half side 30, about as wide as the flat dice once tilted).
