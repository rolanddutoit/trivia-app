# Trivia buzzers

Phone trivia for a room full of people. One person starts a room, everyone joins with a code, and answers are given by buzzer or by voice.

The person running the game can play too. The room lives on the server, so it carries on if their phone locks or drops out.

## How it fits together

| File | What it does |
| --- | --- |
| `index.html`, `look.css` | Everything on the phones and the big screen |
| `engine.js` | The rules. Pure functions, no network. `view()` decides what each person may see, so answers stay on the server |
| `api/room.js` | Live connections (a streamed reply for news, small posts for actions). Room state is in Redis, so any copy of the function can serve any phone |
| `api/clip.js` | Recordings (10 minutes) and the host's own pictures (6 hours) |
| `voice.js`, `speech/` | Recording, speech recognition on the phone, and working out who spoke first |
| `stats.js` | Win rates, answer rates and speed, by category and against other players. Past games are kept in each browser |
| `questions.js`, `maker.js`, `fun.js` | Questions, custom categories, sounds and pictures |

## Running it

On Vercel: import the repo and connect an Upstash Redis database. It uses `REDIS_URL` or `KV_URL`.

On your computer: `npm install`, then `REDIS_URL=redis://127.0.0.1:6379 node dev.js 3000`.

`/api/room` in a browser shows `{"ok":true}` when the server can reach its database.
