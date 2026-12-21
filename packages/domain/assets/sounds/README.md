# Recorded sounds

Every other brand and deck sound is synthesized from a recipe in `packages/domain/src/` and rendered
by `renderSound`. The only recorded sound is the card passing when a vote is cast in quick voting.

`card-slide.ogg` is `cardSlide7.ogg` from Kenney's *Casino Audio* pack (CC0,
`licenses/kenney-casino-audio.txt`), as published. The three takes in
`packages/domain/src/deck-pass-takes.ts` were cut from it so that the rustle stays soft when it
repeats at every vote:

- start at 250, 262 and 240 ms, played at 1, 1.06 and 0.95 of its speed;
- 120 ms long, band-passed to 900–6000 Hz;
- the loudness evened out (no click at the start), then a 28 ms fade in and a fade out;
- level −34 dBFS RMS, 16-bit mono at 22 050 Hz, stored as base64.

Web and app read the same takes: the web decodes them with `deckPassTake`, and
`npm run sounds:generate` writes them to `apps/mobile/assets/sounds/deck-pass-1.wav` to
`deck-pass-3.wav`. Each vote plays the next take.
