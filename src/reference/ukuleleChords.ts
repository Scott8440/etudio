// Reference page: ukulele chord shapes in standard tuning. The shapes and fingerings are data, since they're
// convention; the page and the notes each one sounds come from chordShapes.ts. tests/ukuleleChords.test.ts checks that
// every shape sounds its chord and nothing else.
import { chordShapesPage, shapedChord, type ChordInstrument, type ShapeTable, type TypeGroup } from "./chordShapes";

/** On the strings G C E A */
export const UKULELE_SHAPES: ShapeTable = {
  M: [
    ...["0003 0003", "1114 1114", "2220 1230", "0331 0341", "4442 2341", "2010 2010"],
    ...["3121 3121", "0232 0132", "5343 3121", "2100 2100", "3211 3211", "4322 3211"],
  ],
  m: [
    ...["0333 0111", "1104 1204", "2210 2310", "3321 3421", "0432 0321", "1013 1024"],
    ...["2120 2130", "0231 0231", "4342 3241", "2000 2000", "3111 3111", "4222 3111"],
  ],
  "7": [
    ...["0001 0001", "1112 1112", "2223 1112", "3334 1112", "1202 1203", "2310 2310"],
    ...["3424 2314", "0212 0213", "1323 1324", "0100 0100", "1211 1211", "2322 1211"],
  ],
  m7: [
    ...["3333 1111", "1102 1203", "2213 2314", "3324 2314", "0202 0102", "1313 1314"],
    ...["2424 1314", "0211 0211", "1322 1322", "0000 0000", "1111 1111", "2222 1111"],
  ],
  maj7: [
    ...["0002 0002", "1113 1113", "2224 1113", "3335 1113", "1302 1302", "2413 2413"],
    ...["3524 2413", "0222 0111", "1333 1234", "1100 1200", "3210 3210", "4321 4321"],
  ],
  sus4: [
    ...["0013 0013", "1124 1124", "0230 0120", "1341 1341", "2402 1302", "3011 3011"],
    ...["4122 4123", "0233 0123", "1344 1234", "2200 1200", "3311 3411", "4422 3411"],
  ],
  sus2: [
    ...["0233 0123", "1344 1234", "2200 1200", "3311 3411", "4422 3411", "0013 0013"],
    ...["1124 1124", "0230 0120", "1341 1341", "2402 1302", "3011 3011", "4122 4123"],
  ],
  dim: [
    ...["5323 4213", "0104 0104", "7545 4213", "2320 1320", "0401 0401", "4542 2431"],
    ...["2020 1020", "0131 0132", "1242 1243", "2353 1243", "3101 3102", "4212 4213"],
  ],
  m7b5: [
    ...["3323 2314", "0102 0102", "1213 1213", "2324 1213", "0201 0201", "1312 1312"],
    ...["2423 1312", "0111 0111", "1222 1234", "2333 1234", "1101 1203", "2212 2314"],
  ],
  dim7: [
    ...["2323 1324", "0101 0102", "1212 1324", "2323 1324", "0101 0102", "1212 1324"],
    ...["2323 1324", "0101 0102", "1212 1324", "2323 1324", "0101 0102", "1212 1324"],
  ],
};

const UKULELE: ChordInstrument = { tuning: "ukulele", shapes: UKULELE_SHAPES };
export const ukuleleChord = (type: string, root: string) => shapedChord(UKULELE, type, root);

const TYPE_GROUPS: readonly TypeGroup[] = [
  { type: "M", title: "Major" },
  { type: "m", title: "Minor" },
  {
    type: "7",
    title: "Seventh",
    note: "The dominant seventh: a major triad with a minor seventh. With four strings, a shape sometimes leaves out the fifth, as F7 does here.",
  },
  { type: "m7", title: "Minor seventh" },
  { type: "maj7", title: "Major seventh" },
  { type: "sus4", title: "Suspended fourth" },
  {
    type: "sus2",
    title: "Suspended second",
    note: "A sus2 chord has the same notes as the sus4 chord a fifth above it, so the shapes are the same: Csus2 is Gsus4.",
  },
  { type: "dim", title: "Diminished" },
  { type: "m7b5", title: "Half-diminished seventh" },
  {
    type: "dim7",
    title: "Diminished seventh",
    note: "A diminished seventh divides the octave evenly, so each shape is four chords, one for each of its notes. Three shapes cover all twelve roots.",
  },
];

export const UKULELE_CHORDS = chordShapesPage(
  {
    id: "ukulele",
    title: "Ukulele chords",
    intro: `<p>Chord shapes for a ukulele in standard tuning, G C E A.</p>`,
  },
  UKULELE,
  TYPE_GROUPS,
  `
<p>The strings run left to right as you face the front of the instrument, with the G string on the left. The thick line at the top is the nut.</p>
<ul>
<li>A dot is a fretted note, and the number in it is the finger: 1 index, 2 middle, 3 ring, 4 little.</li>
<li>A bar joining dots is one finger across several strings.</li>
<li>A circle above the nut is an open string.</li>
<li>A number to the left is the fret the diagram starts from, when that isn't the first.</li>
<li>The note each string sounds is written under it. The root is in yellow.</li>
</ul>
<p>Most chords can be played in several places. These are common shapes near the nut where there is one, and other fingerings work too.</p>`,
);
