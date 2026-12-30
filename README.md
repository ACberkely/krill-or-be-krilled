# Krill or Be Krilled

A trivia game that ends in a fight, inspired by [Krillion](https://krillion.io).

1. Everyone gets the same question and 25 seconds to type one answer.
2. The rarer your answer, the stronger the gear you choose from, and the more of it you see.
3. After ten rounds, everyone drops into the arena with what they picked. Three lives each, and the last krill swimming wins.

Play alone against bots, or host a room and send friends the four-letter code. Up to eight krill fit in a match.

This is a fan-made game with its own questions, art and code. It isn't affiliated with Krillion.

## Controls

| | Keyboard and mouse | Touch |
|---|---|---|
| Swim | WASD or arrow keys | Left thumb |
| Aim and attack | Mouse, hold to attack | Right thumb |
| Dash | Space, Shift or right-click | Dash button |
| Abilities | Q and E | Ability buttons |

## Put it online

It is a plain static site with no build step and no server. On GitHub, open **Settings > Pages**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.

To run it on your own computer, run `python3 -m http.server` in this folder and open <http://localhost:8000>.

## How rooms work

The host's browser runs the match and friends connect straight to it over WebRTC, so if the host closes the tab, the room ends. The free public [PeerJS](https://peerjs.com) server introduces the browsers to each other. Some school and work networks block these connections.

The host's browser also decides the results, so a determined host could cheat. Play with people you trust.

## Changing things

| File | What's in it |
|---|---|
| `js/questions.js` | Questions and answers, sorted into six rarity tiers |
| `js/gear.js` | Every item, its numbers, and how many choices each tier gets |
| `js/sim.js` | Arena rules |
| `js/bots.js` | How bots answer, choose and fight |
| `js/host.js` | The order of a match, and the timers |
| `js/net.js` | Rooms |
| `js/art.js`, `js/scene.js` | Drawing |
| `js/main.js`, `css/style.css` | Screens and controls |

To add a question, copy a line in `js/questions.js`. An answer that isn't listed is rejected, so include every right answer you can think of. Rarity is a judgement about how well known each answer is, not a count of what players typed.

Run the tests with `npm test`. They need Node 20 or newer and nothing else.

## Licences for bundled files

PeerJS is MIT licensed (`vendor/peerjs-LICENSE.txt`). The Bowlby One and Atkinson Hyperlegible fonts use the SIL Open Font License (`fonts/OFL-LICENSES.txt`).
