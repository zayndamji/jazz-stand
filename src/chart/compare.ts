import type { ChordHint } from "./hints";

/** A note both chords hold, with its place in each ("F", "♭3", "♭7": the third of Dm7 is the seventh of G7). */
export interface KeptTone {
  name: string;
  from: string;
  to: string;
}

/** A tone of the first chord that moves a half step to a tone of the next (Dm7's C to G7's B). */
export interface StepMove {
  from: string;
  to: string;
  fromDegree: string;
  toDegree: string;
  /** It falls (a seventh to a third), rather than rises. */
  down: boolean;
}

export interface ChordMove {
  kept: KeptTone[];
  moves: StepMove[];
}


/**
 * What stays and what moves from one chord to the next: the chord tones they share (by pitch, so C♭ and B are one
 * note), and each other tone of the first that lies a half step from a tone of the next not already reached. Names
 * are spelled as each chord spells them, the kept ones as the next chord does.
 */
export function compareChords(now: ChordHint, next: ChordHint): ChordMove {
  const nextPcs = new Set(next.tones.map((t) => t.pc));
  const nowPcs = new Set(now.tones.map((t) => t.pc));
  const kept: KeptTone[] = [];
  for (const t of next.tones) {
    const from = now.tones.find((n) => n.pc === t.pc);
    if (from) kept.push({ name: t.name, from: from.degree, to: t.degree });
  }
  const moves: StepMove[] = [];
  const reached = new Set<number>();
  for (const t of now.tones) {
    if (nextPcs.has(t.pc)) continue;
    // Down first: a seventh falling to a third is the motion players listen for.
    const target = [11, 1]
      .map((d) => (t.pc + d) % 12)
      .map((pc) => next.tones.find((n) => n.pc === pc && !nowPcs.has(n.pc) && !reached.has(n.pc)))
      .find(Boolean);
    if (!target) continue;
    reached.add(target.pc);
    moves.push({ from: t.name, to: target.name, fromDegree: t.degree, toDegree: target.degree, down: (t.pc + 11) % 12 === target.pc });
  }
  return { kept, moves };
}
