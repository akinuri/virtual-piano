# Virtual Piano

A 61-key piano (C2 to C7) in the browser.

## Play

- **Mouse / touch:** press a key, or drag across them.
- **Keyboard:** `1`–`0`, `Q`–`P`, `A`–`L`, `Z`–`M` are the white keys, left to right (middle C is `T`). With Shift: the black key to the right.
- **MIDI keyboard:** plug it in over USB and allow MIDI access when the browser asks (Chrome, Edge or Firefox). The pitch wheel and sustain work too.

## Run

No build. Serve the folder with any static server and open it:

```
npx http-server
```

## Credits

Piano sounds: [Salamander Grand Piano](https://github.com/Tonejs/audio/tree/master/salamander) by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).

## Screenshot

![Virtual Piano](screenshot.png)
