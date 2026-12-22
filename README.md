# Trivia buzzers

A live trivia night game for phones. One phone hosts, everyone else scans a QR code and gets a buzzer. No accounts or app needed.

It is one static page, `index.html`, with no build step. The host's phone runs the room and players connect to it over WebRTC, using the public PeerJS service to find each other.

To add or change the built-in questions, edit `PACKS` near the top of the script in `index.html`.
