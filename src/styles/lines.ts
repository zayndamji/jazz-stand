import { minorKeyDominant, minorKeyTensions, type ParsedChord } from "../chart/chords";
import { scaleIntervals } from "../chart/scales";
import { BASS_HIGH, BASS_LOW, BASS_TOP } from "./context";

/**
 * Lines and time every style shares: the swing ratio by tempo, and the walking bass's tools (where a line lands,
 * the scale it walks, a walked bar, a two-feel bar), with the planing a modal pianist does over a held chord.
 */

/** The swing ratio on the tunes' original records, by tempo (see `swingRatio`). */
export const RECORD_SWING: [number, number][] = [[60, 0.7], [100, 0.7], [120, 0.715], [160, 0.7], [185, 0.685], [220, 0.64], [280, 0.57]];

/**
 * The waltz and 5/4 curve: 2:1 at 140, which Coltrane's and Brubeck's rides match
 * (0.66 to 0.67 at 168 to 170).
 */
export const EVEN_SWING: [number, number][] = [[60, 0.71], [140, 2 / 3], [200, 0.62], [280, 0.57]];

/**
 * Where the swung offbeat eighth falls in the beat, by tempo. The rides on the tunes'
 * original records put it at 0.68 to 0.77 of the beat from 110 to 175 BPM, harder than
 * backing tracks (2:1, 0.67), and about 0.69 at 80 to 90 (context/original-records.md);
 * straighter as the tempo rises toward 1:1 near 300 BPM.
 */
export function swingRatio(bpm: number, points: [number, number][] = RECORD_SWING): number {
  if (bpm <= points[0][0]) return points[0][1];
  for (let k = 1; k < points.length; k++) {
    const [b1, r1] = points[k];
    const [b0, r0] = points[k - 1];
    if (bpm <= b1) return r0 + ((bpm - b0) / (b1 - b0)) * (r1 - r0);
  }
  return points.at(-1)![1];
}

/** At and above this tempo the band plays its up-tempo feel. */
export const UP_TEMPO = 190;

/**
 * Where a walking line centres: F#2. The records' walking bass sits at a median of MIDI 40 to 43
 * (Chambers, Ware, Morin's bassist); without a pull the line drifted to 34 to 37 for whole choruses.
 */
export const WALK_HOME = 42;

/** The MIDI note of a pitch class nearest to `near`, inside the bass range (up to `high`, D3 unless given). */
export function nearest(pc: number, near: number, high = BASS_HIGH): number {
  let best = BASS_LOW + ((pc - BASS_LOW + 120) % 12);
  for (let n = best; n <= high; n += 12) if (Math.abs(n - near) < Math.abs(best - near)) best = n;
  return best;
}

const pc12 = (n: number) => ((n % 12) + 12) % 12;

/** A half step above or below `target` (whichever is nearer `from`, inside the bass range). */
export function halfStep(target: number, from: number): number {
  const below = target - 1;
  const above = target + 1;
  if (below < BASS_LOW) return above;
  if (above > BASS_TOP) return below;
  return Math.abs(below - from) <= Math.abs(above - from) ? below : above;
}

/**
 * Where a walking line lands on the next chord's bass note `pc`, from the note `from` it
 * starts the current chord on: the octave nearest the line's home (pulled 0.6 of the way,
 * `lean` half steps higher). Work it out once and pass it to both the approach (`walk`'s
 * target) and the next chord's walk (`start`), so the approach always resolves by a half step.
 */
export const landing = (pc: number, from: number, lean = 0, high = BASS_HIGH) => nearest(pc, from + lean + (WALK_HOME - from) * 0.6, high);

/** Pitch classes of a chord's scale, from its root. `next` (the chord that follows) gives a dominant resolving to minor its Phrygian dominant. */
export function scalePcs(chord: ParsedChord, next?: ParsedChord | null): number[] {
  return scaleIntervals(chord, next).map((s) => (chord.root + s) % 12);
}

/**
 * The scale a voicing planes along over a held chord: the chord's scale without its avoid notes,
 * so the moving shape never sounds them against the chord. No 3rd on a sus chord (C7sus4, C11);
 * no natural 11 over a major 3rd (major and dominant chords); no flat 9 unless the chord has one
 * or is heard in a minor key and its key has the flat 9 (`minorKeyTensions`, Phrygian dominant).
 */
export function planeScale(chord: ParsedChord, next?: ParsedChord | null): number[] {
  const has = (n: string) => chord.intervalNames.includes(n);
  const sus = !has("3M") && !has("3m") && (has("4P") || has("11P") || has("2M"));
  const avoid = new Set<number>();
  if (sus) [3, 4].forEach((i) => avoid.add(i));
  if (has("3M")) avoid.add(5);
  if (!has("9m") && !(minorKeyDominant(chord, next) && minorKeyTensions(chord, next).ninth === 1)) avoid.add(1);
  return scaleIntervals(chord, next)
    .filter((i) => !avoid.has(i))
    .map((i) => (chord.root + i) % 12);
}

export interface WalkOptions {
  /** The note to start on, when the previous chord's approach aimed at it (see `landing`). Else the root near the line's home. */
  start?: number | null;
  /** The chord after this one, for the scale (a dominant into minor walks Phrygian dominant). */
  next?: ParsedChord | null;
  /** The highest note the line may reach (D3 unless given; up to `BASS_TOP` through a long held chord). */
  high?: number;
  /**
   * 0 to 1 (0 unless given): how often the line takes another way to the same target, so a bar
   * walks differently from chorus to chorus: out and back instead of straight at the target, or
   * the half-step approach from the farther side.
   */
  vary?: number;
}

/**
 * Walking line for `beats` beats of one chord, from `from` (the previous note)
 * toward `target` (the next chord's bass note). Returns MIDI notes.
 * `lean` (half steps) pulls the root toward a higher octave; `tones` is the chance of
 * a chord tone rather than a scale step between the root and the approach.
 */
export function walk(chord: ParsedChord, beats: number, from: number, target: number | null, random: () => number, lean = 0, tones = 0.6, options: WalkOptions = {}): number[] {
  const high = Math.min(BASS_TOP, options.high ?? BASS_HIGH);
  // Each root leans back toward the line's home register, so the walk doesn't sink and stay low.
  const root = options.start ?? landing(chord.bass, from, lean, high);
  const notes = [root];
  const chordTones = chord.intervals.map((i) => (chord.root + i) % 12);
  const scale = scalePcs(chord, options.next);
  const vary = options.vary ?? 0;
  // Out and back: the first step leads away from the target (when the target is near enough to come back to).
  const outward = vary > 0 && beats >= 4 && target !== null && random() < 0.4 * vary;
  let current = root;
  for (let b = 1; b < beats; b++) {
    const last = b === beats - 1;
    if (last && target !== null) {
      // Approach the next chord by a half step, from whichever side is closer (now and then the
      // other side, a leap of up to a fourth); or from its fifth.
      const short = beats <= 2;
      if (random() < (short && vary > 0 ? 0.68 : 0.75)) {
        current = halfStep(target, current);
        const other = 2 * target - current;
        if (vary > 0 && random() < (short ? 0.5 : 0.35) * vary && other >= BASS_LOW && other <= Math.min(BASS_TOP, Math.max(high, target + 1)) && Math.abs(other - notes[b - 1]) <= 5 && other !== notes[b - 1]) current = other;
      } else {
        const fifth = nearest((target + 7) % 12, current, Math.max(high, target));
        current = Math.abs(fifth - target) <= 7 ? fifth : nearest((target + 7) % 12, target, Math.max(high, target));
      }
    } else {
      // A chord tone or a scale step, moving toward the target; a leap to a chord tone when the
      // target is too far to reach by steps.
      const goal = target ?? root + 7;
      const left = beats - b;
      const far = target !== null && Math.abs(goal - current) > 3 * left + 1;
      const toward = goal >= current ? 1 : -1;
      const dir = outward && b === 1 && !far && Math.abs(goal - current) <= 3 ? -toward : toward;
      const pool = far || random() < tones ? chordTones : scale;
      let n = current + dir;
      for (let k = 0; k < 12 && !pool.includes(((n % 12) + 12) % 12); k++) n += dir;
      if (far) {
        const aim = current + (goal - current) / left;
        for (let m = n; Math.abs(m - current) <= 9; m += dir) if (pool.includes(((m % 12) + 12) % 12) && Math.abs(m - aim) < Math.abs(n - aim)) n = m;
      }
      if (n < BASS_LOW || n > high) {
        // Out of range that way: step the other way instead, to the nearest tone of the pool.
        const back = n > high ? -1 : 1;
        let m = current + back;
        for (let k = 0; k < 12 && !pool.includes(pc12(m)); k++) m += back;
        n = m >= BASS_LOW && m <= high ? m : nearest(chordTones[1] ?? chord.root, current, high);
      }
      current = n;
    }
    notes.push(current);
  }
  return notes;
}

/**
 * A two-feel bass part for one chord lasting `beats`: the root, then on a chord
 * of four beats or more the fifth (the chord's own, flat on half-diminished)
 * or, when the harmony moves on, a half step into the next chord on beat 3.
 * `start` is the note the previous chord aimed at (see `landing`), else the root nearest `from`.
 * Returns [beat in the chord, MIDI note] pairs.
 */
export function twoBeat(chord: ParsedChord, beats: number, from: number, target: number | null, changing: boolean, random: () => number, start?: number | null): [number, number][] {
  const root = start ?? nearest(chord.bass, from);
  const out: [number, number][] = [[0, root]];
  if (beats >= 4) {
    const step = chord.intervalNames.includes("5d") ? 6 : chord.intervalNames.includes("5A") ? 8 : 7;
    // A fifth a half step from the next note (Eb over Am7b5 into D) resolves to it like an approach.
    const fifthPc = (chord.root + step) % 12;
    const d = target === null ? 0 : (((fifthPc - target) % 12) + 12) % 12;
    const leading = target !== null && (d === 1 || d === 11) ? target + (d === 1 ? 1 : -1) : null;
    // Otherwise the octave between the root and the next note, so the line moves on by step or a fourth.
    const fifth = leading !== null && leading >= BASS_LOW && leading <= BASS_TOP ? leading : nearest(fifthPc, target === null ? root : (root + target) / 2, target === null ? BASS_HIGH : Math.min(BASS_TOP, Math.max(BASS_HIGH, target + 2)));
    const third = changing && target !== null && random() < 0.5 ? (random() < 0.5 ? halfStep(target, target - 2) : halfStep(target, target + 2)) : fifth;
    out.push([2, third]);
  }
  return out;
}

/**
 * The next diatonic step of a voicing: every note moved `steps` notes along `scale` (pitch
 * classes), the parallel planing modal pianists use over a long-held chord (the "So What" chords).
 */
export function plane(notes: number[], scale: number[], steps: number): number[] {
  const inScale = (n: number) => scale.includes(((n % 12) + 12) % 12);
  return notes.map((n) => {
    let m = n;
    const dir = Math.sign(steps);
    for (let left = Math.abs(steps); left > 0; ) {
      m += dir;
      if (inScale(m)) left--;
    }
    return m;
  });
}

/** A chord a modal pianist planes over when it is held: minor (not half-diminished) or sus, never a dominant or major chord. */
export const modalVamp = (c: ParsedChord) => {
  const has = (n: string) => c.intervalNames.includes(n);
  return (has("3m") && !has("5d")) || (!has("3m") && !has("3M") && (has("4P") || has("11P")));
};
