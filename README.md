# Krill or Be Krilled

A trivia game that ends in a fight, inspired by [Krillion](https://krillion.io).

1. Everyone gets the same question and 25 seconds to type one answer. If you make a typo, the game shows what it thinks you meant and asks before locking it in.
2. The rarer your answer, the stronger the gear you choose from, and the more of it you see. The question's category decides which family most of the gear comes from: animals drop Venom gear, places drop Riptide gear, and so on.
3. After five questions (the host can pick 3, 5, 7 or 10), everyone fights a best of three with what they picked, in a different arena each time. Two round wins take the match. If three krill win one each, knockouts decide. When you're knocked out, a card shows what hurt you and by how much.

Each piece of gear belongs to one of five families. Two different pieces of a family give a bonus, and three give a big one. The practice tank on the title screen lets you try everything first.

Play alone against bots, or host a room and send friends the four-letter code. Up to eight krill fit in a match.

This is a fan-made game with its own questions, art and code. It isn't affiliated with Krillion.

## Controls

| | Keyboard and mouse | Touch |
|---|---|---|
| Swim | WASD or arrow keys | Left thumb |
| Aim and attack | Mouse, hold to attack | Right thumb |
| Dash | Space or right-click | Dash button |
| Abilities | Q and E | Ability buttons |
| Shift lock | Shift | Shift lock button |

Shift lock puts the camera behind your krill. The mouse turns you, and forward is wherever you face. Press Shift again or Escape to get the mouse back.

Every key and mouse button can be changed on the **Controls** screen, which opens from the title screen, the keyboard button at the top right, or Escape during a fight.

## Put it online

It is a plain static site with no build step and no server. On GitHub, open **Settings > Pages**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.

To run it on your own computer, run `python3 -m http.server` in this folder and open <http://localhost:8000>.

## How rooms work

The host's browser runs the match and friends connect straight to it over WebRTC, so if the host closes the tab, the room ends. The free public [PeerJS](https://peerjs.com) server introduces the browsers to each other. Some school and work networks block these connections.

The host's browser also decides the results, so a determined host could cheat. Play with people you trust.

## Changing things

| File | What's in it |
|---|---|
| `js/questions.js` | Hand-written questions and answers, sorted into six rarity tiers |
| `js/bank.js` | Generated: 23 more questions, and tens of thousands of extra accepted answers. Made by `tools/build_bank.py`, so don't edit it by hand |
| `js/maps.js` | The five arenas and their hazards |
| `js/gear.js` | Every item, its numbers, and how many choices each tier gets |
| `js/sim.js` | Arena rules |
| `js/bots.js` | How bots answer, choose and fight |
| `js/host.js` | The order of a match, and the timers |
| `js/net.js` | Rooms |
| `js/models.js`, `js/scene3d.js` | The 3D krill, gear, arenas and effects |
| `js/art.js`, `js/scene.js` | Small icons, and a flat version for browsers without WebGL (add `?flat` to the address to see it) |
| `js/controls.js` | Key settings |
| `js/main.js`, `css/style.css` | Screens and input |

To add a question, copy a line in `js/questions.js`. An answer that isn't listed is rejected, so include every right answer you can think of. Rarity is a judgement about how well known each answer is, not a count of what players typed.

Run the tests with `npm test`. They need Node 20 or newer and nothing else.

## Licences for bundled files

PeerJS and three.js are MIT licensed (`vendor/peerjs-LICENSE.txt`, `vendor/three.LICENSE`). The Bowlby One and Atkinson Hyperlegible fonts use the SIL Open Font License (`fonts/OFL-LICENSES.txt`).

## Where the extra answers come from

City names are from [GeoNames](https://www.geonames.org) (CC BY 4.0), through the `all-the-cities` package. Other lists draw on [WordNet](https://wordnet.princeton.edu) (© Princeton University), [dariusk/corpora](https://github.com/dariusk/corpora) (CC0), and the `world-countries`, `pokemon` and `an-array-of-english-words` packages. The `wordfreq` library helped rank how common words are.
