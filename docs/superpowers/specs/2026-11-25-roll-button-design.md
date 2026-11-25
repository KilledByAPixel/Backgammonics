# A roll button, and the status line says what is unusual

Short design, 2026-11-25. Approved by the owner in conversation.

## Intent and why

The faded dice drawn where the player clicks to roll read as the previous
turn's dice ("people might not remember that"). They are in fact a fixed
decoration (`ROLL_FACES` in `src/view.js`), which nobody can tell. The owner
wants "a button that's just with larger text that says click to roll"; on a
click the button goes away and the dice appear.

Beginners also miss the two rules that change what a turn asks of them: a
hit checker must come back in from the bar first, and once every checker is
home they may bear off.

## Goals

1. Where the dice to click were, the board draws one large rounded button
   reading "Click to roll", with no dice in it. Clicking it, or Enter or
   Space on it, rolls as today; the button hides and the real dice roll.
   The opening roll uses the same button.
2. The status line and the coach's opening tip say "Click to roll" in place
   of "Click the dice to roll" / "Click the dice to see who starts"; the
   Learn text in `index.html` matches.
3. On the player's live turn, the status line says the unusual thing before
   the dice: with a checker of theirs on the bar (in the position as it
   stands, steps made so far included), "One of your checkers was hit.
   Bring it back in first: move 4 and 3."; with every checker home and none
   borne off yet, "All your checkers are home. You can bear them off now:
   move 4 and 3." The bold "Your turn." lead stays.

## Non-goals

3D dice (held for later), the cube, the AI's turn, study-mode wording
beyond what falls out of the same code, earlier positions (they keep their
still forms).

## Approaches

- Chosen: the existing SVG button (`rollBtn`, kept so focus survives a
  redraw) loses its two dice and gets a pill-shaped rect with the label
  inside it. Screen readers keep "Roll the dice".
- Not chosen: an HTML button over the board (a second focus order and
  layout to keep in step with the SVG); keeping the dice but labelling them
  (still reads as leftovers).

## Left to the builder

Exact pill size and colours (it must read as a button and fit the half
board at 360 px wide); exact status strings within the voice above; the
forced and no-move lines keep priority over the unusual ones.

## Addendum, same day (the owner, after trying it)

4. The AI's arrows stay at the player's roll until the roll starts (no more
   1.2 s linger); its dice stay hidden. After a roll "Roll for me" made, they
   stay until the first checker moves.
5. The roll button lights under the mouse as it does under focus: a blue
   ring and a whiter fill.
6. "Tap to roll" where the screen is worked by a finger.
7. "Roll for me" rolls whether or not the player may double (option A: it is
   for players who leave the cube aside).
8. "Roll for me" counts down before it rolls: the button "Rolling in 3", 2,
   1 (the full "Rolling for you in 3" does not fit the pill), the status line
   "Rolling for you in 3, or double first."; the player may double in it, or
   click the button to roll at once.
