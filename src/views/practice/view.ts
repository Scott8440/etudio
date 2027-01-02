// The practice panel: label, prompt, feedback and score. Each exercise has a presenter (drills.ts, sequence.ts,
// routine.ts) that turns its state into a PracticeDisplay; the view only renders that.

export interface PracticeDisplay {
  label: string;
  /** Prompt as HTML; empty hides it (ear training's degrees show on the circle instead) */
  promptHtml: string;
  /** Prompt font size: one big note, a chord symbol, a row of chords, a titled row of notes, or song practice's wheel */
  size: "note" | "chord" | "progression" | "sequence" | "wheel";
  /** Line under the prompt, e.g. "D♭ major seventh" */
  sub: string;
  status: "waiting" | "wrong" | "correct";
  feedback: string;
  score: string;
  /** Text of the button under the prompt; defaults to "Skip" */
  skipLabel?: string;
  /** Hide that button (its job is done elsewhere: chord qualities' Next round is on the answer board) */
  skipHidden?: boolean;
  /** Text of the Stop/Start button, for exercises that make sound (ear training); hidden when absent */
  stopLabel?: string;
}

export interface PracticeView {
  render(d: PracticeDisplay): void;
}

export function createPracticeView(els: {
  label: HTMLElement;
  prompt: HTMLElement;
  sub: HTMLElement;
  feedback: HTMLElement;
  score: HTMLElement;
  skip: HTMLElement;
  stop: HTMLElement;
}): PracticeView {
  return {
    render(d) {
      els.label.textContent = d.label;
      els.prompt.innerHTML = d.promptHtml;
      els.prompt.hidden = !d.promptHtml;
      els.prompt.className = d.size;
      els.sub.textContent = d.sub;
      els.feedback.className = d.status;
      els.feedback.textContent = d.feedback;
      els.score.textContent = d.score;
      els.skip.textContent = d.skipLabel ?? "Skip";
      els.skip.hidden = !!d.skipHidden;
      els.stop.hidden = !d.stopLabel;
      els.stop.textContent = d.stopLabel ?? "";
      // For the icon (the panel look): Stop or Start
      els.stop.dataset.label = d.stopLabel ?? "";
    },
  };
}
