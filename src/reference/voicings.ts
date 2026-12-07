// Reference page: the jazz voicings chord practice asks for (drop 2, drop 3, drop 2 and 4, rootless A and B, So What,
// Kenny Barron). Every diagram, note list and table is worked out from the voicings chord practice judges against
// (`VOICINGS`, src/exercises/voicings.ts), not typed in, so the page can't disagree with the drill.
import { Interval, Note } from "tonal";
import { requireVoicing, VOICINGS, type VoicingForm } from "../exercises/voicings";
import { degreeOf } from "../theory/chordFormula";
import { templateById } from "../theory/chords";
import { prettyAcc } from "../theory/spelling";
import { esc } from "../views/html";
import { pianoSvg, type MarkedKey } from "../views/piano";
import type { ReferencePage } from "./pages";

const isBlack = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);

/** "Cm7♭5" */
const symbolOf = (root: string, type: string) => prettyAcc(`${root}${templateById(type)?.symbol ?? type}`);

/** A voicing tone's name as players say it: compound intervals other than the 9th, 11th and 13th are taken down to
 *  their simple degree (So What's minor 10th is its ♭3) */
function toneName(interval: string): string {
  const { num, q } = Interval.get(interval);
  let n = num ?? 1;
  while (n > 7 && ![9, 11, 13].includes(n)) n -= 7;
  return degreeOf(`${n}${q}`);
}

interface PlacedTone {
  midi: number;
  note: string;
  degree: string;
  lh: boolean;
}

/** The form on `root` (a pitch class), low to high, each tone the nearest above the last, the lowest at or above
 *  `from` */
function placeForm(root: string, form: VoicingForm, from = 48): PlacedTone[] {
  const out: PlacedTone[] = [];
  for (const [i, iv] of form.tones.entries()) {
    const name = Note.pitchClass(Note.transpose(root, iv));
    const pc = Note.chroma(name) ?? 0;
    const above = i === 0 ? from : out[i - 1].midi + 1;
    const midi = above + ((pc - above + 1200) % 12);
    out.push({ midi, note: prettyAcc(name), degree: toneName(iv), lh: i < form.lh });
  }
  return out;
}

const notesText = (tones: readonly PlacedTone[]) => tones.map(t => t.note).join("–");
/** "left hand B, right hand C–E–G" (or "left hand" alone, for the rootless forms) */
function handsText(tones: readonly PlacedTone[]): string {
  const lh = tones.filter(t => t.lh),
    rh = tones.filter(t => !t.lh);
  if (!lh.length || !rh.length) return notesText(tones);
  return [`left hand ${notesText(lh)}`, `right hand ${notesText(rh)}`].filter(Boolean).join(", ");
}

/** One form on a keyboard: each key named, its degree under it; the caption gives the hands */
function formFigure(
  root: string,
  type: string,
  voicing: string,
  form: VoicingForm,
  title = form.label,
  /** The lowest note is the first at or above this (C3 by default) */
  from = 48,
): string {
  const tones = placeForm(root, form, from);
  const lowest = tones[0].midi,
    highest = tones[tones.length - 1].midi;
  const keys: MarkedKey[] = tones.map(t => ({
    midi: t.midi,
    label: t.note,
    caption: t.degree,
    role: t.degree === "1" ? "root" : "tone",
  }));
  const symbol = symbolOf(root, type);
  const name = [requireVoicing(voicing).name, title].filter(Boolean).join(", ");
  const svg = pianoSvg({
    low: isBlack(lowest - 1) ? lowest - 2 : lowest - 1,
    high: isBlack(highest + 1) ? highest + 2 : highest + 1,
    keys,
    label: `${symbol}, ${name}: ${notesText(tones)} from the bottom`,
  });
  return (
    `<figure class="refFigure">${svg}<figcaption><b>${esc(symbol)}</b> ${esc(title || requireVoicing(voicing).name)}: ` +
    `${esc(handsText(tones))}</figcaption></figure>`
  );
}

/** Every form of a voicing on one chord, side by side */
function formFigures(voicing: string, root: string, type: string): string {
  const forms = requireVoicing(voicing).forms(type);
  return `<div class="refFigures">${forms.map(f => formFigure(root, type, voicing, f)).join("")}</div>`;
}

/** A table row per chord type the voicing fits, a cell per form: its notes on C, the left hand's before the "/" */
function formTable(voicing: string, headings: readonly string[]): string {
  const v = requireVoicing(voicing);
  const rows = v.types
    .map(type => {
      const cells = v
        .forms(type)
        .map(f => {
          const tones = placeForm("C", f);
          const lh = tones.filter(t => t.lh),
            rh = tones.filter(t => !t.lh);
          return `<td>${esc([notesText(lh), notesText(rh)].filter(Boolean).join(" / "))}</td>`;
        })
        .join("");
      return `<tr><td class="sym">${esc(symbolOf("C", type))}</td>${cells}</tr>`;
    })
    .join("");
  return (
    `<div class="refTableWrap"><table class="refTable"><thead><tr><th>Chord</th>` +
    headings.map(h => `<th>${esc(h)}</th>`).join("") +
    `</tr></thead><tbody>${rows}</tbody></table></div>`
  );
}

/** "Cmaj7, C7, Cm7" */
const typesText = (voicing: string) =>
  requireVoicing(voicing)
    .types.map(t => symbolOf("C", t))
    .join(", ");

const DROP_HEADINGS = ["Root on top", "3rd on top", "5th on top", "7th on top"];
const DROP_NOTE = `<p>Notes on C, low to high, the left hand's before the slash. On sixth chords the sixth takes the seventh's place, so the last column has the 6th on top; on C7sus4 the 4th takes the 3rd's.</p>`;

/** Each of Cmaj7's four close positions beside its drop 2, a row per top note: the same notes, the second from the
 *  top an octave lower. The close position is the drop 2 form with its dropped note put back. */
function closeAndDrop2(): string {
  return requireVoicing("drop2")
    .forms("maj7")
    .map(drop2 => {
      const [dropped, ...kept] = drop2.tones;
      const close: VoicingForm = { label: "", tones: [kept[0], kept[1], dropped, kept[2]], lh: 0 };
      return (
        `<div class="refFigures">${formFigure("C", "maj7", "drop2", close, `close, ${drop2.label}`)}` +
        `${formFigure("C", "maj7", "drop2", drop2, `drop 2, ${drop2.label}`)}</div>`
      );
    })
    .join("");
}

/** Shells through ii–V–I in C, alternating 7th on top and 3rd on top so the top voice moves by a step or not at all */
function shellTwoFiveOne(): string {
  const v = requireVoicing("shell");
  // G7 from G2, under the others, as a hand would play it
  const chord = (root: string, type: string, form: number, from = 48) =>
    formFigure(root, type, "shell", v.forms(type)[form], undefined, from);
  return `<div class="refFigures">${chord("D", "m7", 0)}${chord("G", "7", 1, 43)}${chord("C", "maj7", 0)}</div>`;
}

/** The rootless voicings through ii–V–I in C, A then B then A: each chord a small step from the last */
function twoFiveOne(): string {
  const v = requireVoicing("rootless");
  const chord = (root: string, type: string, label: "A" | "B") =>
    formFigure(
      root,
      type,
      "rootless",
      v.forms(type).find(f => f.label === label)!,
      label,
    );
  return `<div class="refFigures">${chord("D", "m7", "A")}${chord("G", "7", "B")}${chord("C", "maj7", "A")}</div>`;
}

const single = (voicing: string, root: string, type: string) =>
  `<div class="refFigures">${formFigure(root, type, voicing, requireVoicing(voicing).forms(type)[0], "")}</div>`;

/** A row per voicing: the chord types it fits, its forms, whether the root may go below */
function summaryTable(): string {
  const rows = VOICINGS.map(v => {
    const forms = v.forms(v.types.includes("maj7") ? "maj7" : v.types[0]);
    const formText = forms.length > 1 ? forms.map(f => f.label.replace(" on top", "")).join(", ") + " on top" : "one";
    return (
      `<tr><td class="sym">${esc(v.name)}</td><td>${esc(typesText(v.id))}</td>` +
      `<td>${esc(v.id === "rootless" ? "A, B" : formText)}</td><td>${v.rootBelow ? "yes" : "no"}</td></tr>`
    );
  }).join("");
  return (
    `<div class="refTableWrap"><table class="refTable refWrap"><thead><tr><th>Voicing</th><th>Chords</th><th>Forms</th>` +
    `<th>Root below</th></tr></thead><tbody>${rows}</tbody></table></div>`
  );
}

export const VOICINGS_PAGE: ReferencePage = {
  id: "voicings",
  title: "Jazz voicings",
  intro: `
<p>A <b>voicing</b> is a particular way of arranging a chord's notes: which notes are played, in which order, and how far apart. The voicings on this page are standard shapes in jazz piano, from the plain root position and the left-hand shell to the wider drop and rootless voicings. Chord practice can ask for any of them with its Voicing option.</p>
<p>Each voicing is an exact shape. Chord practice accepts it in any octave, but the order of the notes and the distances between them have to match. Where the table at the end says so, the left hand may also add the root below the voicing, at any distance.</p>`,
  sections: [
    {
      id: "root-position",
      title: "Root position",
      html: `
<p>The plainest voicing is <b>root position</b> in close position: the root at the bottom and each chord tone the next one up, all within an octave. It is how chords are first written out, and the starting point the other voicings on this page are described from.</p>
${formFigures("rootPosition", "C", "maj7")}
<p>Chord practice's Root position voicing asks for exactly this stack, in any octave: C–E–G–B for Cmaj7, not C–G–B–E. Without a voicing, chord practice takes the chord in any spacing; with Specific inversions it asks for a bass note, and still takes any spacing above it.</p>
<p>It fits the triads (${esc(
        requireVoicing("rootPosition")
          .types.slice(0, 6)
          .map(t => symbolOf("C", t))
          .join(", "),
      )}) and the sixth and seventh chords.</p>
${formTable("rootPosition", ["Notes, low to high"])}`,
    },
    {
      id: "shell",
      title: "Shell voicings",
      html: `
<p>A <b>shell</b> voicing keeps only the root, the 3rd and the 7th. The 3rd and 7th decide the chord's quality, and the 5th adds little, so it is left out. On a sixth chord the 6th takes the 7th's place. Shells are usually played by the left hand, under a melody or chords in the right.</p>
<p>There are two forms: root, 3rd, 7th, with the <b>7th on top</b>, and root, 7th, 3rd, with the <b>3rd on top</b> (a tenth above the root).</p>
${formFigures("shell", "C", "maj7")}
<p>Alternating the two forms keeps the hand in one place. Through a ii–V–I in C: Dm7 with the 7th on top, G7 with the 3rd on top, Cmaj7 with the 7th on top. The top note goes C, B, B, and the middle note F, F, E.</p>
${shellTwoFiveOne()}
<p>Shells fit ${esc(typesText("shell"))}. Half-diminished and diminished sevenths are left out: without their 5th, a Cm7♭5 shell is the same as Cm7's, and a Cdim7 shell the same as Cm6's.</p>
${formTable("shell", ["7th on top", "3rd on top"])}
<p>Notes on C, low to high. On sixth chords the first column has the 6th on top.</p>`,
    },
    {
      id: "drop2",
      title: "Drop 2",
      html: `
<p>A <b>drop 2</b> voicing is set by one choice: which chord tone is on top. Chord practice names its four forms that way, "3rd on top" and so on.</p>
<p>With the top note chosen, the shape follows in one step: the chord tone just below the top note moves down an octave into the left hand, and the other two stay under the top note in the right hand. For Cmaj7 with E on top, the tone below E is C, so the left hand plays C and the right hand G–B–E.</p>
<p>The name comes from the usual way of describing the same result. Start from the <b>close position</b> with that note on top: the four chord tones within one octave, each the next one up. There is only one close position for each top note, so nothing is left to choose. Then drop the second note from the top an octave. Here are all four for Cmaj7, each close position beside its drop 2:</p>
${closeAndDrop2()}
<p>Close position chords are compact but sound crowded, especially low down. Dropping one note opens the chord to a span of more than an octave while the top note, often the melody, stays where it was.</p>
<p>Drop 2 fits the sixth and seventh chords: ${esc(typesText("drop2"))}.</p>
${formTable("drop2", DROP_HEADINGS)}
${DROP_NOTE}`,
    },
    {
      id: "drop3",
      title: "Drop 3",
      html: `
<p><b>Drop 3</b> is built the same way, from the close position with the chosen note on top, but the note dropped an octave is the third from the top (the chord tone two below the top note). The left hand's note sits further below the rest, so the voicing is wider than drop 2, and the right hand plays the top three notes with a gap between the lower two.</p>
${formFigures("drop3", "C", "maj7")}
<p>It fits the same chords as drop 2: ${esc(typesText("drop3"))}. With the root dropped (the 5th on top form), the left hand has the root in the bass.</p>
${formTable("drop3", DROP_HEADINGS)}
${DROP_NOTE}`,
    },
    {
      id: "drop24",
      title: "Drop 2 and 4",
      html: `
<p><b>Drop 2 and 4</b> drops two notes from the close position with the chosen note on top, the second and the fourth from the top, each by an octave. The left hand plays those two notes and the right hand the other two, so each hand has two notes and the chord spreads over more than an octave.</p>
${formFigures("drop24", "C", "maj7")}
<p>It fits the same chords: ${esc(typesText("drop24"))}.</p>
${formTable("drop24", DROP_HEADINGS)}
${DROP_NOTE}`,
    },
    {
      id: "rootless",
      title: "Rootless A and B",
      html: `
<p><b>Rootless</b> voicings leave the root out. A bass player usually plays it, and without it the hand is free for the notes that give the chord its colour. Each voicing has four notes: the 3rd and the 7th, which decide the chord's quality, plus the 9th and the 5th. On a dominant seventh the 13th replaces the 5th. On a sixth chord the 6th takes the 7th's place.</p>
<p>There are two forms. <b>Form A</b> has the 3rd at the bottom: 3, 5, 7, 9. <b>Form B</b> has the 7th at the bottom: 7, 9, 3, 5. Both are usually played by the left hand around the middle of the keyboard, with the right hand free for the melody.</p>
${formFigures("rootless", "C", "maj7")}
<p>Through a ii–V–I, alternating the forms keeps every note within a step of where it was. In C, Dm7 in form A, G7 in form B and Cmaj7 in form A:</p>
${twoFiveOne()}
<p>Rootless voicings fit ${esc(typesText("rootless"))}. A rootless voicing already contains the 9th, so a ninth chord uses the same voicing as its seventh chord: C9 is played like C7, Cmaj9 like Cmaj7 and Cm9 like Cm7.</p>
${formTable("rootless", ["A", "B"])}
<p>Notes on C, low to high. Chord practice also accepts the root added below with the left hand.</p>`,
    },
    {
      id: "so-what",
      title: "So What",
      html: `
<p>The <b>So What</b> voicing is named after the Miles Davis tune "So What" (1959), whose two-chord answer to the bass line uses this shape. It is five notes: three perfect fourths stacked up from the root, then a major third on top. Teachers split it between the hands in different ways: the left hand on the root and 4th or on the root, 4th and ♭7, the right hand on the rest. Chord practice checks the notes, not which hand plays them.</p>
${single("soWhat", "D", "m7")}
<p>It fits minor seventh chords (${esc(typesText("soWhat"))}). Built mostly from fourths, it sounds more open than a chord stacked in thirds. Because the shape is the same on every root, it can be moved up and down the keyboard in parallel, as in the tune.</p>`,
    },
    {
      id: "barron",
      title: "Kenny Barron",
      html: `
<p>The <b>Kenny Barron</b> voicing, named after the pianist, is six notes for a minor chord: in the left hand the root, 5th and 9th, two perfect fifths stacked; in the right hand the ♭3, ♭7 and 11th, two more perfect fifths. Between the hands is a minor second, from the 9th up to the ♭3.</p>
${single("barron", "C", "m7")}
<p>It fits minor seventh and minor ninth chords (${esc(typesText("barron"))}). With the 9th and 11th it sounds as a minor eleventh chord, and it is usually chosen when the 11th, its top note, is the melody note.</p>`,
    },
    {
      id: "summary",
      title: "Summary",
      html: `
<p>Each voicing, the chords chord practice asks for it on, its forms, and whether the left hand may add the root below.</p>
${summaryTable()}`,
    },
  ],
};
