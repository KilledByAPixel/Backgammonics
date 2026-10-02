# Backgammon

Learn backgammon by playing. Take on an opponent from nine levels while a coach
grades every move and says why.

"Backgammon" is a working name. The public name is not chosen yet.

## [Play it in your browser](#)

Not published yet, so the link goes nowhere. To play now, run it locally (see
Developers below).

## What you get

- **Play at your level.** Nine levels, Pebble to Phoenix. All are played by
  GNU Backgammon's neural network. The lower levels are held back: they look
  less far ahead and choose more loosely. The top two read ahead two plies.
  Win and your next game can step up a level; lose and it can step down.
- **A coach for every move.** It grades every checker play and every cube
  decision by the equity lost, from Best move to Blunder. It gives reasons
  only when the numbers bear them out: a hit missed, a shot left, a point made
  or missed, a wall of points, the race, gammon chances, bearing off. It
  reports luck separately from skill, so you can tell a bad play from a bad
  roll.
- **The doubling cube.** Money play: no match length, a running score against
  the AI that is saved between visits. The cube can be switched off. There is
  no Jacoby rule, no beavers and no automatic doubles, and the cube stops at 64.
  The coach grades doubles, takes, passes and missed doubles.
- **Learn by trying.** Take back a move and play it again with the same dice.
  Try the coach's play instead and come back to your own with Back to my move.
  Turn on Find better moves yourself and, after a mistake, the coach does not
  name its play until you ask. Hint shows the best plays. Their idea shows what
  the other side hopes to roll.
- **See what the coach sees.** Overlays for pip counts, shots, points to make,
  destinations, the last play, the best play, grades and point numbers.
- **Review.** A graph of the game with mistakes and big swings of luck marked,
  and after each game, Key moments: the few decisions most worth a look.
- **Keep your games.** Save and load a game as text. The game in progress and
  your settings are saved automatically.
- **Keyboard and screen reader.** Every move can be made from the keyboard,
  with spoken announcements of rolls, plays and coach comments. Checkers are
  moved by click or tap; there is no dragging.

The rules and a short guide to strategy are in the game itself.

## How strong is it?

Every level uses GNU Backgammon's network, with the weights converted from
GNU Backgammon. Its evaluation was checked against GNU Backgammon 1.08.003 on
300 reference positions. The outputs agree to about 1 part in 10,000, which is
the limit of GNU Backgammon's own arithmetic. The play it reads deepest agrees
with GNU Backgammon's in 299 of 300 positions, and cube decisions agree in 600
of 600 reference cases.

The levels were played against each other without the cube, 400 games per pair
(fewer for the top levels, as marked). The stronger level of each pair won:

| Pair | Stronger level wins |
|---|---|
| Seedling over Pebble | 68% |
| Sprout over Seedling | 71% |
| Reed over Sprout | 69% |
| Stream over Reed | 70% |
| River over Stream | 72% |
| Mountain over River | 58% (100 games) |
| Dragon over Mountain | 56% (36 games) |

The top of the ladder is not settled by these numbers. Mountain, Dragon and
Phoenix all play the move they judge best and differ only in how far they read
ahead, and games at that depth are slow to play out: 36 games cannot tell 56%
from an even match, and Phoenix against Dragon has not been measured at all.
To measure a pair over more games (level numbers count from 0, so 7 is Dragon
and 8 is Phoenix; a few hundred games at this depth take hours):

    node tools/levels.js 7 8 200

The dice make the steps smaller than in Go or Reversi. A weaker player wins a
fair share of single games, and a clear step up in play still loses often.
Over many games the better level comes out ahead.

## Not in this version

Match play, puzzles, named openings, online play, and other programs' file
formats.

## Developers

    npm test            run the tests
    node serve.js 8135  serve the page locally
    npm run build       build to dist/

No packages to install. Node 22 is needed for the tests and the build.

`.github/workflows/pages.yml` is carried over from the sibling apps and would
publish on a push to `main`. Publishing is not set up for this project: its
branches are `master` and `build`, and nothing is published.

To do before it is published: choose a name, make an icon and a share image
(there is no share image yet, so the page has no image in its share tags), and
set the canonical address.

## Credits and licence

© 2026 Frank Force. Free software under the [GPL-3.0](LICENSE).

The AI and the coach use the neural network of
[GNU Backgammon](https://www.gnu.org/software/gnubg/), and the evaluation code
is ported from its source. See [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
