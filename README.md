# Trivia buzzers

A live trivia night game for phones. One phone hosts, everyone else scans a QR code and gets a buzzer. No accounts or app needed.

It is one static page, `index.html`, with no build step. The host's phone runs the room and players connect to it over WebRTC, using the public PeerJS service to find each other.

To add or change the built-in questions, edit `PACKS` near the top of the script in `index.html`.

## Spoken answers

In "Say it out loud" games each phone records while a question is open, turns the speech into text itself, and sends the recording straight to the host's phone. `voice.js` lines the recordings up using the start sound every phone hears, removes other players' voices, and suggests who said the answer first. Recordings are held in memory and dropped at the next question.

`speech/` holds the speech recogniser: [@lichess-org/vosk-browser](https://github.com/lichess-org/vosk-browser) 0.0.3 and the `vosk-model-small-en-us-0.15` model from [Vosk](https://alphacephei.com/vosk/models), both under the Apache 2.0 licence.

## Spoken answers

`voice.js` records each player's microphone while a question is open, recognises speech on their own phone (`speech/`, about 45 MB on first use) and sends the clip to the host. The host lines the clips up using a start sound every phone hears, removes other players' voices, and suggests who said the answer first.
