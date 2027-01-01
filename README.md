# Virtual Piano

A piano in the browser, with 49, 61, 76 or 88 keys. The Usable keys slider shows which of them a smaller keyboard has, down to 37 (not on phones).

## Play

- **Mouse / touch:** press a key, or drag across them.
- **Keyboard:** `1`–`0`, `Q`–`P`, `A`–`L`, `Z`–`M` are the white keys, left to right (middle C, the bold one, is `T`). With Shift: the black key to the right.
- **MIDI keyboard:** plug it in over USB and allow MIDI access when the browser asks (Chrome, Edge or Firefox). The pitch wheel and sustain work too.
- **Sound graph:** the button next to the key count shows how loud each pitch is, live, above its key, and how far it is from the Hz the key should have. The song is blue, you are green, and released keys that still ring are grey.
- **Sustain:** the slider sets how long your notes ring after you let go, up to 10 seconds.
- **Sheet:** pick a song and press Play (or Space) and the notes light up on the sheet and the keys together. Click the sheet to jump, or use the mouse wheel to go note by note. Speed goes from 25% to 150%. The buttons on the sheet show the note names, count the beats and explain the symbols.
- **Section:** drag across the sheet to mark one, and Play and Loop stay inside it. Drag its edges to resize it. Clear it with the button, Esc or a double-click outside it. On a phone held upright, the ↔ button makes dragging scroll the sheet instead.
- **Play along:** the sheet's keys are blue and yours are green, or red with a buzz if they don't match the sheet.
- **Follow along:** the sheet waits at each note until you play it. It stays silent, so you only hear yourself. Notes your keyboard doesn't have are skipped.

## Add a tune

Tunes are text in [ABC notation](https://abcnotation.com), in [js/songs.js](js/songs.js).

## Run

No build. Serve the folder with any static server and open it:

```
npx http-server
```

## Credits

Piano sounds: [Salamander Grand Piano](https://github.com/Tonejs/audio/tree/master/salamander) by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

Sheet music: [abcjs](https://www.abcjs.net/), MIT. Tooltips: [Tippy.js](https://atomiks.github.io/tippyjs/), MIT.

## Screenshot

![Virtual Piano](docs/screenshot.png)
