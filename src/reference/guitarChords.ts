// Reference page: guitar chord shapes in standard tuning. The shapes and fingerings are data, since they're convention;
// the page and the notes each one sounds come from chordShapes.ts. Every shape has its root in the bass.
// tests/guitarChords.test.ts checks that each sounds its chord and nothing else.
import { chordShapesPage, shapedChord, type ChordInstrument, type ShapeTable, type TypeGroup } from "./chordShapes";

/** On the strings E A D G B E */
export const GUITAR_SHAPES: ShapeTable = {
  M: [
    ...["x32010 032010", "x46664 012341", "xx0232 000132", "x68886 012341"],
    ...["022100 023100", "133211 134211", "244322 134211", "320003 210003"],
    ...["466544 134211", "x02220 001230", "x13331 012341", "x24442 012341"],
  ],
  m: [
    ...["x35543 013421", "x46654 013421", "xx0231 000231", "x68876 013421"],
    ...["022000 023000", "133111 134111", "244222 134111", "355333 134111"],
    ...["466444 134111", "x02210 002310", "x13321 013421", "x24432 013421"],
  ],
  "5": [
    ...["x355xx 013400", "x466xx 013400", "xx023x 000130", "x688xx 013400"],
    ...["022xxx 012000", "133xxx 134000", "244xxx 134000", "355xxx 134000"],
    ...["466xxx 134000", "x022xx 001200", "x133xx 013400", "x244xx 013400"],
  ],
  "7": [
    ...["x32310 032410", "x46464 013141", "xx0212 000213", "x68686 013141"],
    ...["020100 020100", "131211 131211", "242322 131211", "320001 320001"],
    ...["464544 131211", "x02020 002030", "x13131 013141", "x21202 021304"],
  ],
  m7: [
    ...["x35343 013121", "x46454 013121", "xx0211 000211", "x68676 013121"],
    ...["020000 020000", "131111 131111", "242222 131111", "353333 131111"],
    ...["464444 131111", "x02010 002010", "x13121 013121", "x20202 010203"],
  ],
  maj7: [
    ...["x32000 032000", "x46564 013241", "xx0222 000111", "x68786 013241"],
    ...["021100 031200", "xx3210 003210", "xx4321 004321", "320002 320001"],
    ...["4x554x 203410", "x02120 002130", "x13231 013241", "x24342 013241"],
  ],
  sus4: [
    ...["x33011 034011", "x46674 012341", "xx0233 000134", "x68896 012341"],
    ...["022200 023400", "133311 123411", "244422 123411", "3x0013 300014"],
    ...["466644 123411", "x02230 001230", "x13341 012341", "x24452 012341"],
  ],
  sus2: [
    ...["x30013 030014", "x46644 013411", "xx0230 000130", "x68866 013411"],
    ...["024400 013400", "xx3011 003011", "xx4122 004123", "300033 200034"],
    ...["xx6344 004123", "x02200 001200", "x13311 013411", "x24422 013411"],
  ],
  dim: [
    ...["x3454x 012430", "x4565x 012430", "xx0131 000131", "xx1242 001243"],
    ...["xx2353 001243", "xx3464 001243", "xx4575 001243", "xx5686 001243"],
    ...["xx6797 001243", "x0121x 001320", "x1232x 012430", "x2343x 012430"],
  ],
  m7b5: [
    ...["x3434x 013240", "x4545x 013240", "xx0111 000111", "xx1222 001234"],
    ...["xx2333 001234", "xx3444 001234", "2x221x 203410", "3x332x 203410"],
    ...["4x443x 203410", "x0101x 001020", "x1212x 013240", "x2323x 013240"],
  ],
  dim7: [
    ...["x3424x 023140", "x4535x 023140", "xx0101 000102", "xx1212 001324"],
    ...["xx2323 001324", "xx3434 001324", "2x121x 201310", "3x232x 201310"],
    ...["4x343x 201310", "x01212 001324", "x1202x 012030", "x2313x 023140"],
  ],
};

const GUITAR: ChordInstrument = { tuning: "guitar", shapes: GUITAR_SHAPES };
export const guitarChord = (type: string, root: string) => shapedChord(GUITAR, type, root);

const TYPE_GROUPS: readonly TypeGroup[] = [
  { type: "M", title: "Major" },
  { type: "m", title: "Minor" },
  {
    type: "5",
    title: "Power chord",
    note: "The root and fifth only, with no third, so it is neither major nor minor.",
  },
  {
    type: "7",
    title: "Seventh",
    note: "The dominant seventh: a major triad with a minor seventh. A shape sometimes leaves out the fifth, as C7 does here.",
  },
  { type: "m7", title: "Minor seventh" },
  { type: "maj7", title: "Major seventh" },
  { type: "sus4", title: "Suspended fourth" },
  {
    type: "sus2",
    title: "Suspended second",
    note: "A sus2 chord has the same notes as the sus4 chord a fifth above it, with a different note in the bass: Csus2 and Gsus4 are both C, D and G.",
  },
  { type: "dim", title: "Diminished" },
  { type: "m7b5", title: "Half-diminished seventh" },
  {
    type: "dim7",
    title: "Diminished seventh",
    note: "A diminished seventh divides the octave evenly, so each shape can be named after any of its four notes. The shapes here have the named root in the bass.",
  },
];

export const GUITAR_CHORDS = chordShapesPage(
  {
    id: "guitar-chords",
    title: "Guitar chords",
    intro: `<p>Chord shapes for a guitar in standard tuning, E A D G B E. The lowest note of each is its root.</p>`,
  },
  GUITAR,
  TYPE_GROUPS,
  `
<p>The strings run left to right as you face the front of the instrument, with the low E string on the left. The thick line at the top is the nut.</p>
<ul>
<li>A dot is a fretted note, and the number in it is the finger: 1 index, 2 middle, 3 ring, 4 little.</li>
<li>A bar joining dots is one finger across several strings (a barre).</li>
<li>A circle above the nut is an open string. A cross is a string that isn't played.</li>
<li>A number to the left is the fret the diagram starts from, when that isn't the first.</li>
<li>The note each string sounds is written under it. The root is in yellow.</li>
</ul>
<p>A shape with no open strings can be moved along the neck, and its root moves with it: the F shape two frets higher is G. Most chords can be played in several places. These are common shapes near the nut where there is one, and other fingerings work too.</p>`,
);
