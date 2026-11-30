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
}

/** How the scale changes into the next chord's. */
export type ScaleChange =
  | { same: true }
  | {
      same: false;
      /** A note the next scale raises or lowers by letter ("B♭" becomes "B"). */
      changes: { from: string; to: string }[];
      /** Notes the next scale has that the first doesn't, with no letter to pair them with. */
      added: string[];
      /** Notes the first scale has that the next doesn't, with no letter to pair them with. */
      dropped: string[];
      /** The notes both scales have, spelled as the next one spells them. */
      kept: string[];
    };

export interface ChordMove {
  kept: KeptTone[];
  moves: StepMove[];
  scale: ScaleChange;
}

const letter = (name: string) => name[0];

/**
 * What stays and what moves from one chord to the next: the chord tones they share (by pitch, so C♭ and B are one
 * note), each other tone of the first that lies a half step from a tone of the next not already reached, and how the
 * scale changes. Names are spelled as each chord spells them, the kept ones as the next chord does.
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
    moves.push({ from: t.name, to: target.name, fromDegree: t.degree, toDegree: target.degree });
  }
  return { kept, moves, scale: compareScales(now, next) };
}

/** The notes that change from one chord's scale to the next's: same pitches, or which notes move. */
export function compareScales(now: ChordHint, next: ChordHint): ScaleChange {
  const nowPcs = new Set(now.scale.pcs);
  const nextPcs = new Set(next.scale.pcs);
  if (nowPcs.size === nextPcs.size && [...nowPcs].every((pc) => nextPcs.has(pc))) return { same: true };
  const note = (h: ChordHint, i: number) => ({ name: h.scale.notes[i] ?? "", pc: h.scale.pcs[i] });
  const dropped = now.scale.pcs.map((_, i) => note(now, i)).filter((n) => !nextPcs.has(n.pc));
  const added = next.scale.pcs.map((_, i) => note(next, i)).filter((n) => !nowPcs.has(n.pc));
  const changes: { from: string; to: string }[] = [];
  for (const a of [...added]) {
    const d = dropped.find((x) => letter(x.name) === letter(a.name));
    if (!d) continue;
    changes.push({ from: d.name, to: a.name });
    dropped.splice(dropped.indexOf(d), 1);
    added.splice(added.indexOf(a), 1);
  }
  const kept = next.scale.pcs.map((_, i) => note(next, i)).filter((n) => nowPcs.has(n.pc)).map((n) => n.name);
  return { same: false, changes, added: added.map((n) => n.name), dropped: dropped.map((n) => n.name), kept };
}

/** "D (R to 5), F (♭3 to ♭7)": the kept tones in words. */
export const keptWords = (kept: KeptTone[]) => kept.map((k) => `${k.name} (${k.from} to ${k.to})`).join(", ");

/** "C to B": the half-step moves in words. */
export const moveWords = (moves: StepMove[]) => moves.map((m) => `${m.from} to ${m.to}`).join(", ");

/** Past this many changed notes, the words name the notes that stay instead. */
const MANY_CHANGES = 3;

/** "Same notes", "B♭ becomes B; adds F♯", or for a far move "Keeps B♭ F♭": the scale change in words. */
export function scaleWords(change: ScaleChange): string {
  if (change.same) return "Same notes";
  if (change.changes.length + change.added.length > MANY_CHANGES) return change.kept.length ? `Keeps only ${change.kept.join(" ")}` : "Every note changes";
  const parts = [
    ...change.changes.map((c) => `${c.from} becomes ${c.to}`),
    ...(change.added.length ? [`adds ${change.added.join(" ")}`] : []),
    ...(change.dropped.length ? [`drops ${change.dropped.join(" ")}`] : []),
  ];
  const text = parts.join("; ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
