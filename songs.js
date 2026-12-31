// Tunes in ABC notation (https://abcnotation.com). C is middle C, c is an octave up, C, an octave down.

/**
 * @typedef {object} Song
 * @property {string} id Remembers the selection, so don't change it
 * @property {string} title
 * @property {string} abc
 */

const HAPPY_BIRTHDAY = `X:1
M:3/4
L:1/8
Q:1/4=100
K:C
`;

const TWO_HANDS = `%%score {RH LH}
V:RH clef=treble
V:LH clef=bass
`;

/** @type {Song[]} */
export const songs = [
    {
        id: "happy-birthday-melody",
        title: "Happy Birthday (melody only)",
        abc: `${HAPPY_BIRTHDAY}GG | A2 G2 c2 | B4 GG | A2 G2 d2 | c4 GG | g2 e2 c2 | B2 A2 ff | e2 c2 d2 | c4 |]
`,
    },
    {
        id: "happy-birthday-easy",
        title: "Happy Birthday (easy)",
        abc: `${HAPPY_BIRTHDAY}${TWO_HANDS}[V:RH] GG | A2 G2 c2 | B4 GG | A2 G2 d2 | c4 GG | g2 e2 c2 | B2 A2 ff | e2 c2 d2 | c4 |]
[V:LH] z2 | C,6 | G,,6 | G,,6 | C,6 | C,6 | F,,6 | C,4 G,,2 | C,4 |]
`,
    },
    {
        id: "happy-birthday-waltz",
        title: "Happy Birthday (waltz)",
        abc: `${HAPPY_BIRTHDAY}${TWO_HANDS}[V:RH] G>G | A2 G2 c2 | B4 G>G | A2 G2 d2 | c4 G>G | g2 e2 c2 | B2 A2 f>f | e2 c2 d2 | c4 |]
[V:LH] z2 | C,2 [E,G,]2 [E,G,]2 | B,,2 [D,G,]2 [D,G,]2 | B,,2 [F,G,]2 [F,G,]2 | C,2 [E,G,]2 [E,G,]2 | C,2 [E,G,]2 [E,G,]2 | F,2 [A,C]2 [A,C]2 | G,2 [CE]2 [B,F]2 | C,2 [E,G,]2 |]
`,
    },
];
