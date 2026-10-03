<img src="icon-512.png" alt="" width="128" height="128">

# Backgammonics

Learn backgammon by playing. Pick an opponent that suits you, from someone who
has just learned the rules to a world-class player, while a coach watches every
move you make and tells you, in plain words, what was good and what was better.

![A game in progress: the board, and the coach's card on the right grading a move as a blunder, naming the better play and saying why](docs/screenshot.png)

## [Play it in your browser](#)

Not published yet, so the link goes nowhere for now. It will run in any
current browser, on a computer or a phone, with nothing to install.

## What you get

- **An opponent at your level.** Nine levels, from Pebble to Phoenix. Win and
  the next game can step up a level; lose and it can step down.
- **A coach for every move.** Each move is graded, from Best to Blunder, with
  a short reason: a hit you missed, a shot you left, a point you could have
  made. It also tells you when you were simply lucky or unlucky with the dice,
  so you can tell a bad move from a bad roll.
- **The doubling cube**, if you want it. The coach grades your doubles, takes
  and passes too. Or switch the cube off and just play.
- **Learn by trying.** Take back a move and play it again with the same dice.
  Try the coach's move instead and see how it goes. Ask for a hint. Or turn on
  Find better moves yourself, and after a mistake the coach waits for you to
  find the better move before showing it.
- **A look back at each game.** A graph of how the game swung, and the few
  moments most worth a second look.
- **Your games are kept.** The game in progress and your score carry over to
  your next visit, and you can save a game to a file.
- **The rules and a short guide to strategy**, in the game itself.
- **Keyboard and screen reader** play, with every roll, move and comment
  spoken.

## How strong is it?

The opponent and the coach both think with the neural network of
[GNU Backgammon](https://www.gnu.org/software/gnubg/), one of the strongest
backgammon programs there is, rebuilt to run in your browser. It was checked
against GNU Backgammon itself: on 300 test positions they choose the same move
in all but one, and they make the same doubling decisions in every case tried.

**At the top, it is as strong as the best human players.** Dragon plays like
GNU Backgammon on its "World Class" setting, which its makers describe as
playing close to the best human players in the world. Phoenix looks at more
moves and plays a little better still. The one program generally rated stronger is
[eXtreme Gammon](https://www.extremegammon.com/), a paid program that came out
on top in published comparisons of backgammon programs.

**The lower levels are held back on purpose**, so there is always one you can
beat and one just above it. As a rough guide (the levels have been measured
against each other, not against people):

| Level | Plays like |
|---|---|
| Pebble | someone who has just learned the rules |
| Seedling | a beginner: sensible-looking moves, many mistakes |
| Sprout | a casual player who knows the basics |
| Reed | a regular social player |
| Stream | a decent club player |
| River | a strong club player: never careless, but doesn't look ahead (GNU Backgammon's "Expert" setting) |
| Mountain | a strong tournament player: looks one move ahead |
| Dragon | a world-class player: looks two moves ahead (GNU Backgammon's "World Class") |
| Phoenix | a little stronger again (GNU Backgammon's "Supremo") |

In head-to-head games each of the lower levels beats the one below it about
seven games in ten. Dice are dice, though: the weaker side still wins about
three in ten. At the top the steps are smaller and less well measured.

The top levels have a time limit on each move, so on a slow phone, in a very
complicated position, they may settle for a slightly less thorough look.

## Not in this version

Match play (it plays single games for points, called money play), puzzles,
online play against people, and importing games from other programs.

## For developers

No packages to install; Node 22 is needed for the tests and the build.

    node serve.js 8135    play it locally at http://localhost:8135/
    npm test              run the tests
    npm run build         build the site into dist/

## Credits and licence

© 2026 Frank Force. Free software under the [GPL-3.0](LICENSE).

The AI and the coach use the neural network of
[GNU Backgammon](https://www.gnu.org/software/gnubg/), and the evaluation code
is ported from its source. See [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
