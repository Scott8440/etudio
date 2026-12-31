// The reference section's pages, in the order the sidebar lists them. Each page is an intro and its sections; the
// sidebar lists every page, with the open one's sections under it.
import { CHORD_FORMATION } from "./chordFormation";
import { DIATONIC_CHORDS } from "./diatonicChords";
import { GUITAR_CHORDS } from "./guitarChords";
import { GUITAR_SCALES_PAGE } from "./guitarScales";
import { MODES_PAGE } from "./modes";
import { SCALES } from "./scales";
import { SECONDARY_DOMINANTS } from "./secondaryDominants";
import { UKULELE_CHORDS } from "./ukuleleChords";
import { VOICINGS_PAGE } from "./voicings";

export interface ReferenceSection {
  /** Anchor, unique on its page */
  id: string;
  title: string;
  /** The section's body as HTML (headings are added from the title) */
  html: string;
}

export interface ReferencePage {
  id: string;
  title: string;
  /** HTML before the first section, if any */
  intro?: string;
  /** What an element with `data-detail` shows when it's clicked, or a `select[data-fill]` when it's changed (built
   *  then, not with the page), by that id or the option's value (a section's several such
   *  selects give their values together, in order, with spaces between) */
  detail?(id: string): string;
  sections: readonly ReferenceSection[];
}

export const REFERENCE_PAGES: readonly ReferencePage[] = [
  CHORD_FORMATION,
  SCALES,
  DIATONIC_CHORDS,
  SECONDARY_DOMINANTS,
  MODES_PAGE,
  VOICINGS_PAGE,
  GUITAR_CHORDS,
  GUITAR_SCALES_PAGE,
  UKULELE_CHORDS,
];
