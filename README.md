# Trivia buzzers

A live trivia night game for phones. One phone hosts, everyone else scans a QR code and gets a buzzer. No accounts or app needed.

It is one static page, `index.html`, with no build step. The host's phone runs the room and players connect to it over WebRTC, using the public PeerJS service to find each other.

## Spoken answers

In "Say it out loud" games each phone records while a question is open, turns the speech into text itself, and sends the recording straight to the host's phone. `voice.js` lines the recordings up using the start sound every phone hears, removes other players' voices, and suggests who said the answer first. Recordings are held in memory and dropped at the next question.

`speech/` holds the speech recogniser: [@lichess-org/vosk-browser](https://github.com/lichess-org/vosk-browser) 0.0.3 and the `vosk-model-small-en-us-0.15` model from [Vosk](https://alphacephei.com/vosk/models), both under the Apache 2.0 licence.

## Questions

Built-in questions live in `questions.js`, each marked easy, medium or hard. Hosts can also make their own categories: `maker.js` has Claude research questions on the web and then fact-check every one in a second pass. It uses the host's own API key, kept only on their phone, or copy and paste through the Claude app. No key is stored in this repo.

## Pictures, video and the big screen

`fun.js` handles media, sounds and confetti. Flags (MIT, from flag-icons) and country outlines (Natural Earth, public domain) are in `pics/`. Landmark and animal photos come from Wikipedia at play time, freely licensed ones only, with the credit shown on the answer screen. Photos and videos that hosts add stay in their own browser; pictures go straight to players' phones, and videos play on the host's.

A TV or laptop can open the same page, enter the room code and choose "Use this as the big screen".

## Look and motion

All styling is in `look.css`. The screen's colour follows the moment (yellow for playing, dark for the countdown and judging, green for a win), and entrance animations run only when the game moves on, never on small updates. Everything respects the reduced motion setting.

## Connections and rejoining

Players connect to the host's phone directly where they can, and through PeerJS's free public relay where they can't, so the same wifi helps but isn't required. Each browser keeps a random player ID in local storage, so closing the page and coming back restores the same name and points. Someone returning on another phone with the same name takes over their old seat once it has been offline for 15 seconds.
