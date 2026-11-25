# A board that shows only "now", and a coach without notation

Design, 2026-11-25. Two pieces of one aim; a third (orientation) is named at
the end and is not part of this work.

## Intent and why

The owner still finds the game confusing after two feel passes. In his words:
the AI's arrows "stay on the board afterwards, even when it's your turn, and
the dice stay on the board"; "we need to make it more clear what's going on";
the cube should "just say 1 to start with"; and "the notation that the coach
speaks in is almost worthless. It's way too confusing … and it doesn't say
why things are a good move either."

So: at any moment the board holds only what matters for the decision in
hand, and the coach talks in plain words about checkers the player can see
on the board.

## Goals

1. On the player's live turn the board carries nothing left over from the
   AI's turn.
2. It is plain at a glance whose turn it is and what to do.
3. The cube in the middle reads 1.
4. A newcomer can follow the coach's card without knowing backgammon
   notation or point numbers: every play the coach names can be seen on the
   board.
5. The coach says what a good play did, not only what a poor play missed.
6. Decimal equities are shown only to players who asked for them.

## Non-goals

- Orientation: direction of travel, where home is, point numbers that flip
  with the turn, the button row. Next round, its own design.
- Dragging checkers, the engine, grades and their thresholds, the facts
  `explain.js` already computes for faults, the saved-game text format
  (it keeps notation: it is a file format).
- A tutorial or guided first game.

## Anti-goals

- The coach must not say something untrue to sound friendly. A praise
  sentence states what the play did on the board ("That made your
  5-point"), never a claim the engine did not measure ("…which is why it is
  best").
- No new pause the player has to sit through: clearing the AI's leftovers
  must never delay the dice becoming clickable.
- Nothing may wait on a CSS transition or an animation frame
  (`CLAUDE.md`, "Testing in the preview pane"); timed things use the
  tracked timers so `settle()` waits and `?fast` skips.

## Constraints

- The project's rules in `CLAUDE.md`: page modules get hooks, keep no
  module-level state, import no other page module; the build's
  import/export forms; `npm test` and `npm run test:browser` after a change
  to `src/app.js` or `src/page/*`; append to `docs/progress.md`; update
  `CLAUDE.md` where it describes what changed (the board's `render` fields,
  the browser tests' expected wording, ruling 31 in
  `docs/morning-notes.md` about the cube showing 64).
- Work on a branch cut from `master`. A push to `master` is a release;
  nothing is pushed or merged without being asked.
- Screen-reader output stays at least as good as it is: the live region
  already speaks plays in words (`access.js` `forEar`, `stepWords`).

## Approaches (how the coach names a play)

- **A. Show it on the board (chosen by the owner).** Each play the card
  names is a chip; pointing at it, focusing it or tapping it draws that
  play on the board. No point numbers are needed to follow it.
- **B. Plain words only.** "bar/22 22/18" becomes "bar to 22, 22 to 18".
  Cheap (the wording exists for the ear), but the reader still counts
  points. Kept as the *label* of A's chips, at the owner's leave ("with B's
  wording, whatever you think is best").
- **C. Describe the move** ("you came in and ran a back checker"). Reads
  best, but cannot be made true for every play. Dropped.

## Piece 1: the board shows only "now"

How it is today: `renderBoard` in `src/app.js` draws `last` arrows for "the
play that led here, until a checker moves" (`settings.show.last`, on by
default), and `shownDice()` keeps the last play's dice up at a play node;
at the player's roll node the AI's arrows stay until the player moves a
checker, beside the faded "click to roll" dice.

### 1a. The AI's leftovers clear by themselves

- "Now" is a rule about the position, not the page's `live` flag (which is
  false after a reload or a glance back): the game stands at the **end of
  its line** and a side is waiting to roll (or to double). There the board
  never draws the previous roll's dice, and draws the previous play's
  arrows only during the moment below. So after a reload, or after
  stepping back and forward again to the end, there are no leftovers at
  all (the moment is not started again). A finished game is not "now":
  nobody is waiting, and its last play keeps its arrows and dice.
- At such a position the board shows the previous play's arrows and dice only for a
  short moment after that play landed (about 1.2 s; one new number beside
  `PACE`, the builder's to tune), then they clear. The moment runs on the
  tracked timers: `settle()` waits for it, `?fast` and reduced motion make
  it zero.
- The dice to click appear at once, as now; rolling (or doubling, or any
  input that acts) ends the moment immediately. The moment never blocks
  input.
- Whether the old dice and the "click to roll" dice may be on the board
  together during the moment: no. During the moment the previous roll's
  dice are not drawn at the roll node; only the arrows linger. (The AI's
  dice were visible throughout its own turn.) So there is never more than
  one pair of dice on the board.
- Stepping through earlier positions (not live) is unchanged: the play that
  led there is drawn with its arrows, as review. The "Last play" toggle (L)
  still turns arrows off altogether.
- Study mode (both sides by hand) follows the same rule.

### 1b. Seeing a play again

Every play named in the coach's card is a chip (piece 2). Pointing at,
focusing or tapping the chip of the AI's last play draws it again: the
position before it, its arrows and where its checkers ended. This is the
answer to "what did the AI just do?" once the arrows have cleared.

### 1c. The cube reads 1

`drawCube` in `src/view.js` prints 64 for a centred cube worth 1. It prints
1. The cube's label and tooltip, the Learn text in `index.html` and ruling
31 in the morning notes are brought into line.

### 1d. Whose turn

The status line under the board (`renderStatus`) leads with who, then what
to do, in a few words, and the standing "Take back (U) if you want to play
your move differently" tail goes (the opening tip in the coach's card
already says it). The "who" part is set in bold. Examples of the intended
voice; exact strings are the builder's:

- "**Your turn.** Click the dice to roll." (with the cube in reach: "…or
  double first.")
- "**Your turn.** Move 4 and 3."
- "**AI's turn.** Rolling…" / "**AI's turn.** Moving…"
- "**Your turn.** Only one move possible; it is made for you."

No notation in the status line at any level ("Only one play: 24/19 19/13"
goes; the checkers are seen moving).

## Piece 2: a coach without notation

How it is today (`src/page/coach-card.js`, `src/wording.js`): an entry
reads "You rolled 4-3 and played **bar/22 22/18**", then "Blunder: bar/22
22/18 — better was bar/22 6/2. (−0.319)", a button "Try bar/22 6/2
instead", and up to two reasons, given only for faults. Above it,
"Expected result: AI +0.71 of 1".

### 2a. Play chips

- A play named anywhere in the coach's card (an entry's head, the verdict,
  the hint list, Their idea, Back to my move) is a **chip**: a small
  button whose label is the play in plain words in the mover's numbering,
  from the highest point down, as `access.js` `stepWords` already words it
  for the ear: "bar to 22, 22 to 18"; "13 to 8, 6 to 5"; "6 off, twice".
  At "Coach explains for: Strong" the label is the notation as today.
- Pointing at a chip, focusing it, or tapping it shows that play on the
  board: the position **before** the play, arrows along the way and
  translucent checkers where they end (the existing `peek` drawing, used
  today by the Try button). Leaving, blurring, or tapping again (or
  anywhere else) puts the board back. On touch the show stays until the
  next tap. Showing a play never changes the game.
- Colours: the play that was made is drawn in its grade's colour (ungraded
  or the AI's: the neutral arrow colour used today); the coach's better
  play in the "best" green. The view's `last` and `ghost` entries take an
  optional colour for this.
- While a play is being shown, the dice drawn are that play's roll.
- "Find better moves yourself" still holds: while the answer is kept back,
  there is no chip for the better play.

### 2b. The entry, reworded

Sketch of a flagged play at Beginner or Club:

    [Blunder]  You rolled 4 and 3.
    You played  ( bar to 22, 22 to 18 )
    Better was  ( bar to 22, 6 to 2 )      gave up about 12 games in 100
    [ Try the better move ]
     › You could have made your 2-point, in your home board.
     › That loses a double game more often than the better play.

And a good one:

    [Best move]  You rolled 6 and 1.   ( 13 to 7, 8 to 7 )
     › That made your bar-point, next to your home board.

- Dice in words ("4 and 3", "double 5"), not "4-3".
- The Try button says "Try the better move" (armed on touch: "Play it");
  Back to my move loses the notation in brackets and gets a chip beside it
  only if needed to tell two lines apart (builder's call).
- The live region and speech say the same sentences, plays in words (they
  already are).

### 2c. Reasons for good plays

Today `holds()` returns nothing unless the shown grade is a fault. New: for
a play whose **shown** grade is Best or Good, the card gives up to two
sentences on what the play did, from the position before and after the
play alone (a new pure function beside `playFacts` in `src/explain.js`,
worded in `src/wording.js`; names are the builder's). Candidates, in this
order of preference, each only when true and each using the vocabulary the
fault sentences already use:

1. it hit a checker (how far it was sent back, when 4 pips or more);
2. it made a point that blocks a checker still behind it (named and placed
   as the fault sentences do: "your 5-point, a strong point in your home
   board");
3. it built or lengthened a wall of four or more points in a row;
4. it left no checker alone where the other side could hit, when the
   position before had contact and at least one legal play would have left
   one (so "safe" is said only when it was a choice);
5. it ended the contact: now it is a race (with who is ahead);
6. bearing off: it took checkers off (how many).

When none applies nothing is said; "Best move" alone is fine. A roll with
one legal play keeps "The only legal move." and gets no praise. For a Good
(not Best) play the line "A little better was (chip)" stays, with the
praise under it. Praise is given for the player's plays, and for the AI's
when "Grade the AI's plays too" is on, as grades are today.

### 2d. Numbers

- **Who is "Strong".** Only a player who chose "Strong player" under
  "Coach explains for". Today the default, Auto, turns into Strong against
  Mountain and above (`resolveLevel` in `src/wording.js`); Auto now stops
  at Club, so nobody gets notation and decimals without asking. Everything
  in this design that says "at Strong" is then one test of the resolved
  level, with no second flag. (The author's call, not the owner's words:
  it also means Auto against the top levels gets Club's grade labels and
  fault sentences.)
- The after-game panel's totals ("Your mistakes cost 0.42; the dice gave
  you +0.31") stay in points, since that is what a game is scored in, but
  below Strong they are rounded to one decimal and say the unit: "Your
  mistakes cost you about 0.4 points; the dice gave you about 0.3." Strong
  is unchanged. (The author's call.)
- Decimal equities ("−0.319") show only at Strong. Club gets the
  beginner's "gave up about N games in 100" form (it still gets the
  percentages in brackets on gammon sentences, as now).
- "Expected result: AI +0.71 of 1" shows only at Strong. The win bar above
  it stays for everyone.
- The hint list: each hint is a chip (plain words), with "wins N%" for
  Beginner and Club; pointing at any hint shows that one on the board (the
  best is still the one drawn by default).

### 2e. Elsewhere on the page

- The line under the controls ("Turn 6 · AI 5-1: 13/8 6/5") becomes
  "Turn 6 · AI rolled 5 and 1" below Strong; Strong keeps the notation.
- Key moments, the after-game panel and the Learn section: any play in
  notation there follows the same rule (words below Strong). The Learn
  section may keep one short paragraph explaining notation for the curious.

## Left to the builder

- Exact strings, within the voice shown; the length of the linger moment;
  chip styling (it must read as something to point at, and fit a 360 px
  wide phone without sideways scroll).
- Whether chips reuse `page.peek` from `coach-actions.js` as it is or a
  widened form of it; how the view takes arrow and ghost colours.
- How the linger moment is held (a flag in the AI's turn module, or in
  `app.js`), within the module rules.
- Tests: node tests for the new facts, their sentences and the chip
  labels; browser tests for the leftovers clearing (with pacing on and
  with `?fast`), a chip showing a play and putting the board back, the
  cube reading 1, and Strong keeping notation and numbers. Existing tests
  that pin the old strings (the coach's announcements in
  `test/browser/coach.test.mjs`, `test/wording*.test.js`, the status line)
  are updated to the new ones, not loosened.

## Later: orientation (not this work)

Direction of travel and home shown on the board; point numbers that do not
flip with the turn (or none by default, now that the coach does not need
them); a calmer button row.
