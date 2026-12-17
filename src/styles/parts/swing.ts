import type { ParsedChord } from "../../chart/chords";
import { chordAt, type TimelineBar, type TimelineChord } from "../../engine/timeline";
import { GUITAR_RANGE, hasMinorNinth, SWING_RANGE, type VoicingRange } from "../../engine/voicing";
import { BASS_HIGH, BASS_LOW, BASS_TOP, bassStruck, bassUnder, chordAfter, endsSection, inBassRange, isFormEnd, marksSection, moveOn, shifted, voiceClear } from "../context";
import { DAMPER, GrooveBook, grooveBar, holdLength, type CompHit, type Groove } from "../comping";
import { drumGain, drumTalk, gauss, pianoTouch, type ChorusPlan } from "../feel";
import { halfStep, landing, modalVamp, nearest, plane, planeScale, scalePcs, swingRatio, twoBeat, UP_TEMPO, walk, WALK_HOME } from "../lines";
import type { Moment, Part, Run } from "../parts";
import { shapeBars, steadyBars, weighted, type BarShape } from "../shape";
import type { DrumSound, NoteEvent } from "../types";
import { breath, chorusDb, chorusSnare, figuresAt, rolesAt, soloDb, soloPlaces, STEADY_FIGURES, type Method, type PianistRole, type SoloPlace, type SteadyFigure } from "../study";

/**
 * The parts of swing in 4/4 (context/style-swing.md): a walking bass (in two when asked), rootless comping on
 * two-bar grooves, an optional rhythm guitar four to the bar, and a ride-cymbal drummer. They share a few facts
 * through the state: the piano's lowest note and register (the bass climbs only under it) and whether it strolls.
 */

/** The bar's shapes for the run, kept in the state by the moment (the bass looks a bar ahead). */
const shapesOf = (run: Run) => run.state.shapes as BarShape[];

/** A comping figure over one bar, as [eighth slot, length, velocity]. */
type Figure = { weight: number; hits: CompHit[] };

/**
 * The straight feel's comping, the same every bar: the Charleston (1 and the and of 2)
 * over one chord, otherwise a hit where each chord starts.
 */
export function straightCell(bar: TimelineBar): Figure["hits"] {
  if (bar.chords.length <= 1) return [[0, 0.8, 0.5], [3, 0.5, 0.48]];
  return bar.chords.map((c): [number, number, number] => [Math.round(c.beat * 2), Math.min(0.8, c.length * 0.5), c.beat === 0 ? 0.5 : 0.48]);
}

/** Held chords as spans, which tunes are modal, and which bars play in two. Worked out once a run (none of it draws). */
function harmony(run: Run) {
  const { music, feel } = run;
  const shapes = shapesOf(run);
    // A chord held over several bars ("%" or the same chord again) is one span: the bass walks it as
    // one line and the piano planes its voicing when it lasts four bars or more.
    const continues = (a: TimelineBar, b: TimelineBar) =>
      !b.final && b.chords.length === 1 && a.chords.length > 0 && (!b.chords[0].attack || b.chords[0].chord.symbol === a.chords.at(-1)!.chord.symbol);
    const span = music.map(() => ({ pos: 0, length: 1 }));
    for (let i = 0; i < music.length; ) {
      let j = i + 1;
      while (j < music.length && continues(music[j - 1], music[j])) j++;
      for (let k = i; k < j; k++) span[k] = { pos: k - i, length: j - i };
      i = j;
    }
    // A modal tune: at least 40% of its form bars on a minor or sus chord held four bars or more (So What,
    // Impressions). Only there does a sparse pianist stroll; elsewhere sparse comping just plays less.
    const formBars = music.filter((b) => b.ref?.part === "form");
    const modalTune = formBars.length > 0 && music.filter((b, k) => b.ref?.part === "form" && span[k].length >= 4 && b.chords.length > 0 && modalVamp(b.chords.at(-1)!.chord)).length >= 0.4 * formBars.length;
    // In two through the intro, the first chorus and the out-head (as Cannonball's 1958 Autumn
    // Leaves plays its heads); the first chorus's last bar walks into the solos.
    const twoAt = (i: number) => {
      const bar = music[i];
      const next = music[i + 1];
      const plan = shapes[i].plan;
      return feel.twoFeel && (bar.chorus <= 1 || plan.role === "outhead") && bar.ref?.part !== "ending" && !(isFormEnd(bar, next) && !!next && !next.final);
    };
    /** The next different chord after `c` (in bar `i`), looking a few bars ahead; null at the end. */
    const after = (i: number, c: TimelineChord): ParsedChord | null => chordAfter(music, i, c.beat, 8);
    /** True when the hit's chord is held for four bars or more: a modal vamp. */
    const vampAt = (i: number, c: TimelineChord) => !!music[i] && span[i].length >= 4 && c === music[i].chords.at(-1);
    /**
     * The note a walking line lands on at the downbeat of bar `i + 1`, which goes on holding the
     * chord: not always the root but the 3rd, 5th or 7th, along an arch that climbs toward G3 over
     * the span (in arches of up to eight bars), and never the note it started this bar on.
     */
    const spanNote = (random: () => number) => (i: number, chord: ParsedChord, start: number, lean: number, top = BASS_TOP): number => {
      const { pos, length } = span[i + 1];
      const arcLength = length <= 8 ? length : length / Math.ceil(length / 8);
      // Peaked (sine squared) from a little under home, so the line touches the top of the arch and
      // spends most of the span near home: a median of about 43 to 45 over a modal chorus (the records 40 to 43).
      const arch = Math.sin((Math.PI * (pos % arcLength)) / arcLength) ** 2;
      const climb = Math.min(BASS_TOP - WALK_HOME + 4, 3 + 1.4 * arcLength);
      const aim = WALK_HOME - 4 + lean * 0.5 + climb * arch + (random() - 0.5) * 3;
      const phraseStart = shapes[i + 1].inPhrase === 0;
      const sectionStart = endsSection(music[i], music[i + 1]);
      const options: { weight: number; value: number }[] = [];
      chord.intervals.forEach((iv) => {
        const degree = ((iv % 12) + 12) % 12;
        const kind = degree === 0 ? (sectionStart ? 6 : phraseStart ? 2.5 : 1) : sectionStart ? 0 : degree === 3 || degree === 4 ? 0.7 : degree === 6 || degree === 7 || degree === 8 ? 0.8 : degree === 10 || degree === 11 ? 0.35 : 0.15;
        if (!kind) return;
        for (let n = BASS_LOW + ((chord.root + iv - BASS_LOW + 120) % 12); n <= top; n += 12) {
          const near = Math.exp(-(((n - aim) / 3.5) ** 2));
          // Within a ninth of where the bar starts, so three steps can walk there.
          const reach = Math.abs(n - start) > 9 ? 0.002 : 1;
          options.push({ weight: kind * near * reach * (n === start ? 0.03 : 1) + 1e-9, value: n });
        }
      });
      return weighted(options, random);
    };

  return { span, modalTune, twoAt, after, vampAt, spanNote };
}

/**
 * A swing bar: its shape (kept in the state for the parts), the drum level, the clock, the swing ratio (harder as
 * the solos build, half as much up tempo), and whether the bar plays in two ().
 */
export function swingMoment(curve: [number, number][], options: { range?: [number, number]; depth?: number } = {}) {
  const [low, high] = options.range ?? [0.55, 0.75];
  return (run: Run) => {
    const { kit, music, straight, feel, state } = run;
    const shapes = straight ? steadyBars(music) : shapeBars(music, kit.random, true);
    state.shapes = shapes;
    // Where each bar sits among the imagined soloists, for the record-based methods (study.ts; draws nothing).
    state.places = soloPlaces(music, shapes);
    const base = feel.swing ?? swingRatio(feel.tempo, curve);
    const fast = feel.tempo >= UP_TEMPO;
    let twoAt: ((i: number) => boolean) | null = null;
    return (bar: TimelineBar, i: number): Moment => {
      twoAt ??= harmony(run).twoAt;
      const { intensity: lift, phraseEnd, plan, shout, inPhrase } = shapes[i];
      kit.drumLevel = drumGain(bar, plan);
      kit.clock.bar();
      const sw = straight ? base : Math.min(high, Math.max(low, base + plan.swing * (fast ? 0.5 : 1) * (options.depth ?? 1) + gauss(kit.random) * 0.006));
      return { bar, i, t: bar.startBeat, next: music[i + 1], prev: music[i - 1], lift, plan, inPhrase, phraseEnd, shout, solo: plan.role === "solo" || plan.role === "peak", sw, inTwo: twoAt(i), place: (state.places as SoloPlace[])[i] };
    };
  };
}

/** The last bar: every chord on its beat, bass, piano, guitar and kick together, the last held as a fermata with a crash. */
export function swingEnding(): Part {
  return ({ kit, state }) =>
    ({ bar, t }) => {
      const { events, clock, random, drum } = kit;
        bar.chords.forEach((c, k) => {
          const last = k === bar.chords.length - 1;
          const at = t + c.beat;
          const following = bar.chords[k + 1]?.chord ?? null;
          const low = k === 0 && state.planned !== null ? state.planned : landing(c.chord.bass, state.bassNote);
          events.push({ track: "bass", time: at, duration: last ? 4.5 : c.length - 0.1, velocity: last ? 0.85 : 0.78, notes: [inBassRange(low)] });
          state.bassNote = low;
          state.piano = voiceClear(c.chord, state.piano, SWING_RANGE, following, low);
          events.push({ track: "piano", time: at + clock.at("piano"), duration: last ? 5 : c.length - 0.05, velocity: last ? 0.55 : 0.5, notes: state.piano, ...pianoTouch(state.piano, random, last) });
          state.guitar = voiceClear(c.chord, state.guitar, GUITAR_RANGE, following, low);
          events.push({ track: "guitar", time: at, duration: last ? 4 : c.length - 0.1, velocity: 0.4, notes: state.guitar });
          drum(at, "kick", last ? 0.75 : 0.5);
          if (last) drum(at, "crash", 0.6, 0);
          else drum(at, "snare", 0.34, 0.04);
        });
      state.planned = null;
    };
}

/** How the bassist touches a bar: note length per beat (in beats) and how much each beat leans. */
export type BassTouch = { length: (beat: number) => number; lean: number[] };
/** Things a walking bassist adds on top of the quarters, at most once or twice a bar. */
type BassOrnament = "skip" | "rake" | "dead" | "turn";

/**
 * The walking bass: quarters, each chord's first note worked out once and the approach aiming at it, a held chord
 * walked as one line along an arch toward G3, never the same four notes two bars running, kept clear of a piano
 * chord still ringing and under the piano's register; in two (the intro, the first chorus and the out-head when
 * asked) half notes with a pickup now and then. Ornaments over the quarters: a skip, a rake, a dead note, a turn.
 * Tells the guitar and piano the bass under each beat () and where its notes start.
 */
export function walkingBass(o: { touches: { weight: number; value: BassTouch }[]; method?: Method }): Part {
  return (run) => {
    const { kit, state, straight, feel } = run;
    const { events, human, clock, random } = kit;
    const fast = feel.tempo >= UP_TEMPO;
    const BASS_TOUCH = o.touches;
    let touch: BassTouch | undefined;
    let lastLine = "";
    let help: ReturnType<typeof harmony> | null = null;
    const study = (o.method ?? "A") !== "A";
    const together = o.method === "C";
    let phraseDb = 0;
    return (m) => {
      help ??= harmony(run);
      const { span, twoAt, after } = help;
      const spanNote = help.spanNote(random);
      const { bar, t, next, i, lift, plan, inPhrase, sw } = m;
      const place = m.place as SoloPlace;
      const head = plan.role === "head" || plan.role === "outhead" || plan.role === "intro";
      // B, C: Chambers walks a third lower than the band did (around D2 in the solos, F2 in the heads); his notes
      // vary twice as much in loudness and his level moves bar to bar (3.8 dB); C follows the band's level.
      const deeper = study && !straight ? (head ? -1.2 : -3.6) : 0;
      if (study && !straight && inPhrase === 0) phraseDb = gauss(random) * 0.8;
      const barDb = study && !straight ? phraseDb + gauss(random) * 0.5 + (together ? 0.25 * soloDb(place) + 0.4 * breath(run.seed, i, inPhrase) : 0) : 0;
      const barGain = 10 ** (barDb / 20);
      const inTwo = m.inTwo as boolean;
      const pc12 = (n: number) => ((n % 12) + 12) % 12;
      // Bass: walk each chord, aiming at the next one; or half notes in two.
      // The bassist's touch holds for a while and changes most often at a phrase start.
      if (straight) touch = BASS_TOUCH[0].value;
      else if (!touch || random() < (inPhrase === 0 ? 0.6 : 0.2)) touch = weighted(BASS_TOUCH, random, touch);
      const barTouch = touch;
      const ornamentChance = fast ? 0.15 : plan.role === "peak" ? 0.72 : plan.role === "solo" ? 0.62 : plan.role === "outhead" ? 0.46 : 0.4;
      const walked: { at: number; note: number; ev: NoteEvent }[] = [];
      // Where each chord's line lineStarts and what it aims at, worked out once: the approach note
      // and the next chord's first note are always a half step (or a fifth) apart.
      // B, C: Chambers stays low however the band builds; A climbs with the chorus.
      const lean = inTwo ? 0 : study && !straight ? deeper : plan.register * 1.2;
      // Room under the state.piano: a chord still ringing into this bar caps the line a minor third under
      // its lowest note; above D3 the line climbs only as far as a minor third under the state.piano's last hit.
      const bassFrom = events.length;
      let ringLow = Infinity;
      const ringing: { end: number; low: number }[] = [];
      for (let e = events.length - 1; e >= 0 && e >= events.length - 80; e--) {
        const ev = events[e];
        if (ev.track === "piano" && ev.notes!.length > 1 && ev.time + ev.duration > t - 0.05) {
          ringLow = Math.min(ringLow, ...ev.notes!);
          ringing.push({ end: ev.time + ev.duration, low: Math.min(...ev.notes!) });
        }
      }
      /** True when a bass note at `time` would sit within a minor third of a state.piano chord still ringing from the bar before. */
      const crowds = (time: number, pitch: number) => ringing.some((r) => time < r.end + 0.06 && pitch > r.low - 3);
      /** A two-feel note an octave down when it would crowd a ringing chord. */
      const clearOf = (time: number, pitch: number) => (crowds(time, pitch) && pitch - 12 >= BASS_LOW ? pitch - 12 : pitch);
      const ringRoof = Number.isFinite(ringLow) ? ringLow - 3 : BASS_TOP;
      // The state.piano's own register (not its last hit, which the bass may have pushed up): its voicings'
      // lowest notes sit about 8 half steps under the range's centre.
      const pianoHome = SWING_RANGE.center - 8 + (straight ? 0 : plan.register + (state.registerDrift as number));
      const climbRoof = Math.max(BASS_HIGH, (state.strolling as boolean) || (state.pianoLow as number | null) === null ? BASS_TOP : Math.min(BASS_TOP, pianoHome - 3, (state.pianoLow as number) - 3));
      // Which octave a new chord lands in moves a little from chorus to chorus, so the same bar
      // doesn't start every chorus on the same note (the register stays home on average).
      // The same bass note again stays where it is; after a chord of two beats or less (one step to
      // get there) the landing stays within a fifth of the line.
      const land = (pc: number, from: number, extra: number, beats = 4) => {
        if (pc12(from) === pc && from <= BASS_TOP) return from;
        const reach = beats <= 2 ? 7 : 9;
        let steady = landing(pc, from, extra);
        if (Math.abs(steady - from) > reach) steady = nearest(pc, from, Math.min(BASS_TOP, Math.max(BASS_HIGH, from + reach)));
        if (straight) return steady;
        const moved = landing(pc, from, extra + gauss(random) * 3);
        return Math.abs(moved - from) <= reach ? moved : steady;
      };
      const lineStarts: number[] = [];
      bar.chords.forEach((c, k) => {
        lineStarts.push(k === 0 ? (state.planned ?? land(c.chord.bass, state.bassNote, lean)) : land(c.chord.bass, lineStarts[k - 1], lean, inTwo ? 2 : bar.chords[k - 1].length));
      });
      const lastStart = lineStarts.at(-1) ?? state.bassNote;
      // Into the next bar: a held chord walks on to a chord tone along the span, a new one lands on its bass note.
      const nextFirst = !next?.chords[0]
        ? null
        : span[i + 1].pos > 0 && !twoAt(i + 1) && !next.final
          ? spanNote(i, next.chords[0].chord, lastStart, study && !straight ? 2 * deeper : plan.register * 1.2, climbRoof)
          : next.final
            ? landing(next.chords[0].chord.bass, lastStart)
            : land(next.chords[0].chord.bass, lastStart, lean, inTwo ? 2 : bar.chords.at(-1)?.length);
      const targets = bar.chords.map((_, k) => (k + 1 < bar.chords.length ? lineStarts[k + 1] : nextFirst));
      // Through a long span the line may climb above D3, toward G3.
      const ceiling = (k: number) =>
        Math.min(ringRoof, span[i].length > 1 || span[i + 1]?.pos ? Math.min(climbRoof, Math.max(BASS_HIGH, lineStarts[k] + 3, (targets[k] ?? 0) + 3)) : BASS_HIGH);
      /** The bass note sounding at a beat of this bar (for the state.piano to keep clear of). */
      const onsets: [number, number][] = [];
      if (inTwo) {
        bar.chords.forEach((c, k) => {
          const target = targets[k];
          const following = bar.chords[k + 1] ?? next?.chords[0];
          const changing = target !== null && following!.chord !== c.chord;
          const line = twoBeat(c.chord, c.length, state.bassNote, target, changing, random, lineStarts[k]);
          const halves = line.map(([b, n], j): NoteEvent => {
            const end = line[j + 1]?.[0] ?? c.length;
            const note = clearOf(t + c.beat + b, inBassRange(n));
            onsets.push([c.beat + b, note]);
            return { track: "bass", time: t + c.beat + b + clock.at("bass"), duration: Math.min(2, end - b) - 0.1, velocity: human((j === 0 ? 0.82 : 0.74) * lift, 0.1), notes: [note] };
          });
          events.push(...halves);
          state.bassNote = line.at(-1)![1];
          // Now and then a swung pickup a half step from the next note, as two-feel bassists do (from the side the line comes from).
          if (random() < 0.3) {
            const j = Math.floor(random() * line.length);
            const end = line[j + 1]?.[0] ?? c.length;
            const into = line[j + 1]?.[1] ?? target;
            if (into !== null && end - line[j][0] >= 2 && !crowds(t + c.beat + end - 1 + sw, into + 1)) {
              const at = c.beat + end - 1 + sw;
              halves[j].duration = Math.min(halves[j].duration, at - c.beat - line[j][0] - 0.05);
              events.push({ track: "bass", time: t + at + clock.at("bass"), duration: 0.25, velocity: human(0.6 * lift), notes: [halfStep(into, line[j][1])] });
            }
          }
        });
        lastLine = "";
      } else {
        // Higher and more stepwise as the band builds; never the same four notes as the bar before.
        const tones = plan.role === "head" || plan.role === "outhead" ? 0.6 : 0.5;
        const walkBar = () => bar.chords.map((c, k) => walk(c.chord, c.length, k === 0 ? state.bassNote : lineStarts[k - 1], targets[k], random, lean, tones, { start: lineStarts[k], next: after(i, c), high: ceiling(k), vary: straight ? 0 : 1 }));
        let lines = walkBar();
        for (let tries = 0; tries < 6 && lines.flat().join(",") === lastLine; tries++) lines = walkBar();
        if (lines.flat().join(",") === lastLine) {
          // Still the same: move the middle note to another tone of the chord.
          const line = lines[0];
          const m = Math.min(2, line.length - 2);
          if (m >= 1) {
            const tones = bar.chords[0].chord.intervals.map((iv) => (bar.chords[0].chord.root + iv) % 12);
            const pc = tones.find((p) => p !== ((line[m] % 12) + 12) % 12 && p !== ((line[m - 1] % 12) + 12) % 12) ?? bar.chords[0].chord.root;
            line[m] = nearest(pc, line[m], ceiling(0));
          }
        }
        // An approach under a state.piano chord still ringing from the bar before takes the other half step
        // or the fifth (whichever stays clear and nearest the line), so it never crowds the chord.
        lines.forEach((line, k) => {
          const target = targets[k];
          const at = t + bar.chords[k].beat + line.length - 1;
          if (target === null || line.length < 2 || !crowds(at, line.at(-1)!)) return;
          const from = line.at(-2)!;
          const options = [target - 1, target + 1, target - 5, target + 7].filter((n) => n >= BASS_LOW && n <= BASS_TOP && n !== from && !crowds(at, n));
          if (options.length) line[line.length - 1] = options.reduce((a, b) => (Math.abs(b - from) < Math.abs(a - from) ? b : a));
        });
        // B, C: a leap now and then (Chambers moves a fourth or more in a quarter of his notes, the band in a tenth):
        // a middle note jumps to a chord tone a fourth to a sixth away that the next note can still be reached from.
        if (study && !straight)
          lines.forEach((line, k) => {
            const chord = bar.chords[k].chord;
            const tonesPc = chord.intervals.map((iv) => pc12(chord.root + iv));
            for (let b = 1; b < line.length - 1; b++) {
              if (random() >= 0.24) continue;
              const options: number[] = [];
              for (let n = BASS_LOW; n <= ceiling(k); n++) {
                const d = Math.abs(n - line[b - 1]);
                if (tonesPc.includes(pc12(n)) && d >= 5 && d <= 9 && Math.abs(line[b + 1] - n) <= 7 && n !== line[b + 1]) options.push(n);
              }
              // Toward the line's lower home (about D2), so the leaps don't carry it up.
              const home = WALK_HOME + deeper / 0.6;
              if (options.length) line[b] = weighted(options.map((n) => ({ weight: Math.exp(-(((n - home) / 5) ** 2)) + 1e-6, value: n })), random);
            }
          });
        lastLine = lines.flat().join(",");
        lines.forEach((line, k) => {
          const c = bar.chords[k];
          line.forEach((raw, b) => {
            const n = inBassRange(raw);
            const at = c.beat + b;
            const beat = Math.round(at) % 4;
            const length = Math.min(0.97, barTouch.length(beat) * (0.92 + random() * 0.14));
            const velocity = human((0.78 + (at === 0 ? 0.04 : 0) + barTouch.lean[beat] + gauss(random) * (straight ? 0.03 : study ? 0.12 : 0.085)) * lift * barGain, 0.06);
            const ev: NoteEvent = { track: "bass", time: t + at + clock.at("bass"), duration: length, velocity, notes: [n] };
            events.push(ev);
            walked.push({ at, note: n, ev });
            onsets.push([at, n]);
          });
          state.bassNote = line.at(-1)!;
        });
      }
      state.planned = nextFirst;

      // Ornaments over the quarters: a swung skip, a triplet rake into the next note, a
      // dead (muted) note, or a triplet turn. The quarters themselves stay on every beat.
      if (walked.length) {
        const intoNext = state.planned;
        const count = straight ? 0 : random() < ornamentChance ? (plan.role === "peak" && random() < 0.3 ? 2 : 1) : 0;
        const used = new Set<number>();
        for (let o = 0; o < count; o++) {
          const k = Math.floor(random() * walked.length);
          if (used.has(k)) continue;
          used.add(k);
          const { at, note, ev } = walked[k];
          const into = walked[k + 1]?.note ?? intoNext;
          const kind = weighted<BassOrnament>([
            { weight: 0.3, value: "skip" },
            // A rake walks into a note a step or two away, never across a leap.
            { weight: into !== null && !fast && Math.abs(into - note) <= 5 ? 0.28 : 0, value: "rake" },
            { weight: at % 2 === 1 ? 0.42 : 0.14, value: "dead" },
            { weight: fast ? 0 : 0.1, value: "turn" },
          ], random);
          // An ornament note that would crowd a state.piano chord still ringing from the bar before is left out.
          const add = (offset: number, pitch: number, velocity: number, duration: number) => {
            if (!crowds(t + at + offset, inBassRange(pitch))) events.push({ track: "bass", time: t + at + offset + clock.at("bass"), duration, velocity: human(velocity * lift, 0.06), notes: [inBassRange(pitch)] });
          };
          const c = chordAt(bar, at);
          const scale = c ? scalePcs(c.chord, after(i, c)) : [];
          const inScale = (n: number) => !scale.length || scale.includes(pc12(n));
          if (kind === "skip") {
            ev.duration = Math.min(ev.duration, sw - 0.06);
            const approach = into !== null && Math.abs(into - note) <= 5 && random() < 0.5;
            add(sw, approach ? halfStep(into!, note) : note, approach ? 0.52 : 0.38, 1 - sw - 0.06);
          } else if (kind === "rake" && into !== null) {
            // Two ghosted triplets into the next note: a scale tone, then the half step (from inside the range).
            const side = into + 2 > BASS_TOP ? -1 : into - 2 < BASS_LOW ? 1 : into > note ? -1 : 1;
            const dir = inScale(into + 2 * side) ? side : inScale(into - 2 * side) && into - 2 * side >= BASS_LOW && into - 2 * side <= BASS_TOP ? -side : 0;
            ev.duration = Math.min(ev.duration, 1 / 3 - 0.04);
            if (dir) {
              add(1 / 3, into + 2 * dir, 0.36, 0.26);
              add(2 / 3, into + dir, 0.46, 0.28);
            } else add(2 / 3, halfStep(into, note), 0.46, 0.28);
          } else if (kind === "dead") {
            ev.duration = 0.16;
            ev.velocity *= 0.62;
          } else if (kind === "turn") {
            ev.duration = 1 / 3 - 0.04;
            // The scale step above or below (so a dominant into minor turns on its flat 13, not the 13).
            const step = (dir: number) => {
              let m = note + dir;
              while (scale.length && !scale.includes(((m % 12) + 12) % 12) && Math.abs(m - note) < 2) m += dir;
              return m;
            };
            add(1 / 3, step(note + 2 > BASS_TOP ? -1 : note - 2 < BASS_LOW ? 1 : random() < 0.5 ? 1 : -1), 0.42, 0.28);
            add(2 / 3, note, 0.44, 0.3);
          }
        }
      }

      // C: a skip into beat 3 or 4 in about three bars in ten (the record's extra notes gather on the ands of 2 and 3).
      if (together && !straight && walked.length >= 3 && random() < 0.3) {
        const k = random() < 0.5 ? 1 : 2;
        const { at, note, ev } = walked[k];
        const into = walked[k + 1]?.note ?? null;
        if (ev.duration > sw - 0.06 && !crowds(t + at + sw, note)) {
          ev.duration = Math.min(ev.duration, sw - 0.06);
          const pitch = into !== null && Math.abs(into - note) <= 5 && random() < 0.5 ? halfStep(into, note) : note;
          events.push({ track: "bass", time: t + at + sw + clock.at("bass"), duration: 1 - sw - 0.06, velocity: human(0.42 * lift * barGain, 0.06), notes: [inBassRange(pitch)] });
        }
      }

      m.onsets = onsets;
      m.bassFrom = bassFrom;
    };
  };
}

/** Rhythm guitar (heard only when a chart's band has it): four to the bar, short and soft; not in two. */
export function fourGuitar(): Part {
  return (run) => {
    const { kit, state } = run;
    const { events, human, clock } = kit;
    let help: ReturnType<typeof harmony> | null = null;
    return (m) => {
      help ??= harmony(run);
      const { after } = help;
      const { bar, t, i, lift } = m;
      const inTwo = m.inTwo as boolean;
      const onsets = (m.onsets as [number, number][] | undefined) ?? [];
      const bassAt = (beat: number) => bassStruck(onsets, beat, 0.01, undefined);
      // Guitar (only heard when the chart's band has it): four to the bar, short and soft.
      for (let b = 0; b < 4; b++) {
        const slot = chordAt(bar, b);
        if (!slot || inTwo) continue;
        state.guitar = voiceClear(slot.chord, state.guitar, GUITAR_RANGE, after(i, slot), bassAt(b) ?? null);
        events.push({ track: "guitar", time: t + b + clock.at("guitar"), duration: 0.35, velocity: human((b % 2 ? 0.4 : 0.34) * lift, 0.06), notes: state.guitar });
      }

    };
  };
}

export interface SwingPianoOptions {
  grooves: { main: Groove[]; fast: Groove[]; busy: Groove[]; two: Groove[] };
  /** Where a varied bar may add a hit. */
  adds: { slot: number; weight: number }[];
  /** A (default): the two-bar grooves; B and C the record-based placement (study.ts). */
  method?: Method;
  /**
   * With B or C, the pianists' rules instead of the steady figures (study.ts `rolesAt`): "rules" draws each bar from its
   * role in the two-bar unit, "steady" keeps one two-bar pair through a section and changes its second bar at phrase ends.
   */
  pianist?: "rules" | "steady";
  /** Whose bars the rules turn to from 135 BPM up (study.ts `rolesAt`): Garland's (default), Kelly's own up-tempo ones, or none (Kelly's at every tempo). */
  upTempo?: "garland" | "kelly" | "none";
}

/** A groove's weight for the chorus: busier grooves when the band builds, sparser in the head. */
const forDensity = (f: Groove, density: number) => f.weight * density ** ((f.bars[0].length + f.bars[1].length - 4.6) * 1.5);

/**
 * Swing comping: the section's two-bar groove (in two, up tempo and busy have their own; blues leans on the ands
 * of 2 and 4), varied a little; rootless voicings clear of the bass sounding under them; the and of 4 anticipating
 * the next chord; planing over a held modal chord; voicing size and level with the phrase; strolling for whole
 * phrases only on sparse comping over a modal tune. Tells the drums where it played and whether it pushed.
 */
export function swingPiano(o: SwingPianoOptions): Part {
  return (run) => {
    const { kit, state, straight, feel } = run;
    const { events, human, clock, random } = kit;
    const fast = feel.tempo >= UP_TEMPO;
    const GROOVES = o.grooves.main;
    const GROOVES_FAST = o.grooves.fast;
    const GROOVES_BUSY = o.grooves.busy;
    const GROOVES_TWO = o.grooves.two;
    const ADDS = o.adds;
    const book = new GrooveBook(random, 0.5);
    let phraseDb = 0;
    let phraseSlope = 0;
    let planeStep = 0;
    const recent: string[] = [];
    let help: ReturnType<typeof harmony> | null = null;
    const study = (o.method ?? "A") !== "A";
    let drift = 0;
    /**
     * The record-based comping (B, C): each section repeats one steady figure every bar (study.ts `STEADY_FIGURES`:
     * Kelly's 1 and 3, the Charleston, 2 and 4, each starting on a beat; the Charleston more from 150 BPM and for the blues), so the beats the piano plays are always the same and easy to
     * groove with (the maintainer, 2026-12-16). It leaves the figure only at a phrase's last bar: now and then the push
     * on the and of 4 into the next phrase (busy comping more often), or a breath, the first chord held through the
     * bar. A section label keeps its figure into the next chorus three times in four. A push takes the next bar's 1
     * (left out below).
     */
    const vocab = figuresAt(feel.tempo);
    const steadyBook = new GrooveBook<SteadyFigure>(random, 0.75);
    const pickSteady = (avoid?: SteadyFigure) =>
      weighted(STEADY_FIGURES.filter((f) => f !== avoid).map((f) => ({ weight: f.weight(feel.tempo) * (feel.comp === "blues" && f.id === "charleston" ? 1.6 : 1), value: f })), random);
    let pending: { i: number; cell: CompHit[] } | null = null;
    // The pianists' rules: each bar's role in its two-bar unit, and whether the bar before pushed into it.
    const roles = rolesAt(feel.tempo, o.upTempo);
    const pairBook = new GrooveBook<[number[], number[]]>(random, 0.75);
    let pushedIn = false;
    const roleOf = (inPhrase: number): PianistRole => (inPhrase % 2 === 0 ? (pushedIn ? "firstPushed" : "first") : pushedIn ? "secondPushed" : "second");
    // Busy comping (the solos only) leans to the fuller figures.
    let busyNow = false;
    const draw = (role: PianistRole) =>
      weighted(roles[role].map((f) => ({ weight: f.weight * (busyNow ? (f.value.length >= 3 ? 2.5 : f.value.length <= 1 ? 0.5 : 1) : 1), value: f.value })), random);
    const ruleCell = (b: TimelineBar, shape: BarShape): CompHit[] => {
      const head = shape.plan.role === "head" || shape.plan.role === "outhead" || shape.plan.role === "intro";
      busyNow = feel.comp === "busy" && !head;
      let slots: number[];
      if (o.pianist === "steady") {
        // A pair that marks both its barlines (each bar starts on 1 or is pushed into), so the pulse is never lost.
        const pair = pairBook.grooveFor(b.chorus, b.label ?? "", () => {
          let best: [number[], number[]] = [[0, 4], [0, 1]];
          for (let tries = 0; tries < 30; tries++) {
            const first = draw("first");
            const second = draw(first.includes(7) ? "secondPushed" : "second");
            best = [first, second];
            if ((first.includes(7) || second.includes(0)) && (second.includes(7) || first.includes(0))) break;
          }
          return best;
        });
        slots = shape.inPhrase % 2 === 0 ? pair[0] : shape.inPhrase === 3 && random() < 0.5 ? draw(roleOf(shape.inPhrase)) : pair[1];
      } else slots = draw(roleOf(shape.inPhrase));
      if (feel.comp === "sparse") slots = slots.slice(0, 1);
      pushedIn = slots.includes(7);
      return slots.map((slot): CompHit => [slot, vocab.hold[slot], 0.47]);
    };
    const studyCell = (b: TimelineBar, shape: BarShape): CompHit[] => {
      if (o.pianist) return ruleCell(b, shape);
      const figure = steadyBook.grooveFor(b.chorus, b.label ?? "", pickSteady);
      const head = shape.plan.role === "head" || shape.plan.role === "outhead" || shape.plan.role === "intro";
      const busy = feel.comp === "busy" && !head;
      // Sparse plays the figure's first chord alone, held, every bar; busy pushes on the and of 4 after a phrase's first bar.
      let slots = feel.comp === "sparse" ? figure.slots.slice(0, 1) : busy && shape.inPhrase > 0 ? figure.busy : figure.slots;
      if (shape.inPhrase === 3 && !busy) {
        const r = random();
        if (r < (head ? 0.2 : 0.3)) slots = feel.comp === "sparse" ? [figure.slots[0], 7] : figure.push;
        else if (r > 0.94) slots = [figure.slots[0]];
      }
      return slots.map((slot): CompHit => [slot, vocab.hold[slot], 0.47]);
    };
    return (m) => {
      help ??= harmony(run);
      const { modalTune, after, vampAt, twoAt } = help;
      const { bar, t, next, i, lift, plan, inPhrase, sw } = m;
      const inTwo = m.inTwo as boolean;
      const bassFrom = (m.bassFrom as number | undefined) ?? events.length;
      const eighth = (n: number) => Math.floor(n / 2) + (n % 2 ? sw : 0);
      // Piano: the section's groove (comping.ts); a hit on the and of 4 anticipates the next
      // chord (and that chord's downbeat isn't played again).
      const nextChord = next?.chords[0];
      const changes = !!nextChord?.attack && !next?.final && nextChord.chord !== bar.chords.at(-1)?.chord;
      // The chart's comping colour: sparse cells and strolled phrases, busy ones, or blues riffs
      // (a groove on the ands of 2 and 4, where Kelly-style blues comping sits, varied less).
      const colour = feel.comp;
      // Sparse over a modal tune: in the solos the pianist strolls (lays out) for whole four-bar phrases, often
      // two or three running, as Evans does on the 1959 modal record (state.piano in 30 to 40% of solo bars, out for
      // 7 to 13 bars at a time): about 45% of the solo bars, runs of about nine bars. Over changes (Fly Me to
      // the Moon) a pianist who strolls leaves the soloist without the harmony: there sparse only comps less.
      if (inPhrase === 0) state.strolling = !straight && colour === "sparse" && modalTune && (plan.role === "solo" || plan.role === "peak") && random() < ((state.strolling as boolean) ? 0.55 : 0.35);
      // Busy comps lighter under the head's melody than in the solos.
      const busy = plan.role === "head" || plan.role === "outhead" || plan.role === "intro" ? 0.86 : 1.15;
      const density = plan.density * (colour === "sparse" ? 0.82 : colour === "busy" ? busy : colour === "blues" ? 1.08 : 1);
      const bluesWeight = (gr: Groove) => (colour === "blues" && gr.bars[0].some(([slot]) => slot === 3 || slot === 7) ? 1.6 : 1);
      // The groove for this section (two-feel and up-tempo have their own), played A B A B through
      // each phrase: the phrase's first bar as written, the others now and then moved a little,
      // the last most often (a push into the next phrase, or a breath).
      const pool = inTwo ? GROOVES_TWO : fast ? GROOVES_FAST : colour === "busy" ? GROOVES_BUSY : GROOVES;
      const kind = inTwo ? "two" : fast ? "fast" : "";
      const groove = book.grooveFor(bar.chorus * 4 + (inTwo ? 1 : fast ? 2 : 0), `${kind}${bar.label}`, (avoid) =>
        weighted(pool.map((gr) => ({ weight: (inTwo || fast ? gr.weight : forDensity(gr, density)) * bluesWeight(gr), value: gr })), random, avoid && pool.includes(avoid) ? avoid : undefined),
      );
      const settled = plan.role === "head" || plan.role === "outhead" || plan.role === "intro" || inTwo;
      const loose = colour === "blues" ? 0.6 : 1;
      const chances = settled ? { first: 0.04, middle: 0.14 * loose, last: 0.3 * loose } : plan.role === "peak" ? { first: 0.1, middle: 0.34 * loose, last: 0.5 * loose } : { first: 0.08, middle: 0.26 * loose, last: 0.45 * loose };
      const cell: CompHit[] = straight
        ? straightCell(bar)
        : (state.strolling as boolean)
          ? []
          : study && !inTwo && !fast
            ? (pending?.i === i ? pending.cell : studyCell(bar, shapesOf(run)[i]))
            : grooveBar(groove, inPhrase, random, chances, { adds: ADDS, busier: density * 1.3, length: 0.4, velocity: 0.47 });
      // The register moves with the chorus and drifts by section, by voice leading in between
      // (no jumps from bar to bar: a hand that moves without a reason sounds unsure).
      if (!straight && inPhrase === 0 && ((bar.ref?.bar ?? 0) % 8 === 0 || bar.ref?.bar === undefined))
        state.registerDrift = weighted([{ weight: 0.6, value: -2 }, { weight: 1, value: -1 }, { weight: 1.4, value: 0 }, { weight: 1, value: 1 }, { weight: 0.7, value: 2 }, { weight: 0.3, value: 3 }], random, state.registerDrift as number);
      const shift = straight ? 0 : Math.max(-3, Math.min(7, plan.register + (state.registerDrift as number)));
      // Comping dynamics: each four-bar phrase holds, swells or falls back, and every bar
      // has its own touch, in dB (references vary the mid band 2 to 3 dB bar to bar).
      if (!straight && !study && inPhrase === 0) {
        phraseDb = gauss(random) * 0.9;
        phraseSlope = weighted([{ weight: 0.4, value: 0 }, { weight: 0.35, value: 0.9 }, { weight: 0.25, value: -0.9 }], random);
      }
      // B, C: an even level that drifts slowly, as Kelly comps (his chords move under 1 dB one to the next, his bars
      // 1.1 dB SD, with no accent by place in the bar); random jumps from bar to bar sounded like nobody playing.
      if (study) drift = Math.max(-2, Math.min(2, 0.85 * drift + gauss(random) * 0.45));
      const touchDb = straight ? 0 : study ? drift : phraseDb + phraseSlope * (inPhrase - 1.5) + gauss(random) * 1.0;
      const pianoGain = 10 ** (touchDb / 20);
      const range: VoicingRange = shifted(SWING_RANGE, shift);
      // How much of the room to the next hit a chord holds: more in the head, less as the band drives.
      const legato = plan.role === "peak" ? 0.75 : plan.role === "solo" ? 0.82 : 0.9;
      // A chord that starts inside the bar is heard: an and just before it anticipates it, and when
      // no hit falls on it or an eighth either side, one is added on its beat.
      if (!straight && cell.length)
        for (const c of bar.chords)
          if (c.attack && c.beat >= 1 && !cell.some(([slot]) => Math.abs(slot - c.beat * 2) <= 1)) cell.push([Math.round(c.beat * 2), 0.45, 0.46]);
      cell.sort((a, b) => a[0] - b[0]);
      // B, C: the next bar's figure is picked now, so this bar's last chord rings until the next bar's first one lands
      // (not only to the barline, which left a gap whenever the next bar started late).
      let nextFirst: number | null = null;
      if (study && !straight && !fast && !inTwo && cell.length && next && !next.final && !twoAt(i + 1)) {
        const willPush = cell.some(([slot]) => slot === 7) && changes;
        pending = { i: i + 1, cell: studyCell(next, shapesOf(run)[i + 1]) };
        const first = pending.cell.find(([slot]) => !(willPush && slot === 0));
        if (first) nextFirst = 4 + eighth(first[0]);
      }
      const barBass = events.slice(Math.max(0, bassFrom - 40)).filter((e) => e.track === "bass");
      const pianoBeats: number[] = [];
      let pushes = false;
      cell.forEach(([slot, length, velocity], h) => {
        const beat = eighth(slot);
        if (state.pushedIn && beat < 0.5) return;
        const ahead = slot === 7 && changes;
        // An and just before a chord that starts inside the bar takes that chord.
        const inside = slot % 2 && slot < 7 ? bar.chords.find((x) => x.attack && Math.abs(x.beat - (slot + 1) / 2) < 0.01) : undefined;
        const c = ahead ? nextChord! : (inside ?? chordAt(bar, beat));
        if (!c) return;
        const following = ahead ? after(i + 1, c) : after(i, c);
        // Don't ring into a different chord.
        const change = ahead ? 4 + nextChord!.length : (bar.chords.find((x) => x.beat > Math.max(beat, c.beat) + 0.01)?.beat ?? (changes ? (pushes ? 3.5 : 4) : beat + 4));
        // Held until about the next hit (or a little past the barline, the chord change stops it first); stabs stay short.
        // An anticipation rings into the bar it belongs to.
        const gap = (h + 1 < cell.length ? eighth(cell[h + 1][0]) : (nextFirst ?? (ahead ? 5.5 : 4.25))) - beat;
        // B, C: a chord rings until the next one lands and a tenth of a beat into it, so its release hides under the new
        // attack (a pianist changing the pedal just after the new chord), however far off, fading as a piano does; a
        // chord change ends it a tenth of a beat in, and its ring carries on under the bass. Kelly's and Garland's keys come up sooner, but their room and pedal carry the sound on:
        // held to their lengths ours sounded cut off (the maintainer, 2026-12-15).
        const studyHold = study && !inTwo && !fast;
        const held = studyHold ? Math.min(HOLD_MOST, gap + 0.1) : holdLength(length, gap, legato) * (straight ? 1 : 0.94 + random() * 0.06);
        // A quick pair ("da-DA", the next chord within three quarters of a beat): the first is a pickup, lighter, short
        // and one note thinner, the second lands full, as a pianist plays it; held into the second, the two sounded like
        // one recording played twice (the maintainer, 2026-12-16).
        const toNext = h + 1 < cell.length ? eighth(cell[h + 1][0]) - beat : Infinity;
        const pickup = studyHold && !straight && toNext <= 0.75;
        const duration = pickup ? Math.max(0.2, toNext * 0.6) : Math.max(0.25, Math.min(held, 2.5, change - beat + (studyHold ? 0.1 : -0.05)));
        // The highest bass note sounding while the chord rings (the next bar's first note when it rings over the barline).
        // From a little before the hit: the piano sits a few milliseconds ahead of the grid now and then, and a bass note
        // ending just after that still sounds under the chord's attack.
        const struck = bassUnder(barBass, t + beat - 0.15, t + beat + duration + 0.06);
        const over = beat + duration > 3.9 && state.planned !== null ? state.planned : null;
        const top = struck === null ? over : over === null ? struck : Math.max(struck, over);
        const under = top ?? undefined;
        const base: number[] = voiceClear(c.chord, state.piano, range, following, top);
        state.piano = base;
        // Over a modal vamp (a minor or sus chord held four bars or more) the hand planes the shape up and
        // down the chord's scale, as Evans and Kelly do over the long D minor of the 1959 record, never one
        // voicing three hits running. A dominant held as long (a blues's first four bars) is no modal vamp:
        // planed, its shapes lost the 3rd and 7th (Freddie Freeloader's Bb7); it moves to another inversion instead.
        let voiced = base;
        const vamp = !straight && (ahead ? vampAt(i + 1, c) : vampAt(i, c));
        if (vamp && !modalVamp(c.chord)) {
          if (recent.length >= 2 && recent.every((r) => r === base.join(","))) voiced = moveOn(base, base, true, (from) => voiceClear(c.chord, from, range, following, top));
          planeStep = 0;
        } else if (vamp) {
          const scale = planeScale(c.chord, following);
          const key = (v: number[]) => v.join(",");
          const fits = (v: number[]) =>
            v[0] >= Math.max(52, range.low - 1) && v.at(-1)! <= range.high + 3 && (under === undefined || v[0] >= under + 3) && v.every((n, j) => j === 0 || v[j - 1] >= 55 || n - v[j - 1] >= 3) && !hasMinorNinth(v);
          const options = [-3, -2, -1, 0, 1, 2, 3]
            .map((k) => ({ k, notes: plane(base, scale, k) }))
            .filter((o) => fits(o.notes) && !(recent.length >= 2 && recent.every((r) => r === key(o.notes))));
          if (options.length) {
            // Steps of one or two from the last shape, pulled back toward the unplaned one (the low
            // shapes fail the register check more often, which would let the hand creep up).
            const move = (o: { k: number }) => (o.k === planeStep ? 0.3 : Math.abs(o.k - planeStep) === 1 ? 1 : Math.abs(o.k - planeStep) === 2 ? 0.5 : 0.15);
            const pick = weighted(options.map((o) => ({ weight: move(o) / (1 + 0.6 * Math.max(0, o.k) + 0.2 * Math.max(0, -o.k)), value: o })), random);
            planeStep = pick.k;
            voiced = pick.notes;
          }
        } else planeStep = 0;
        recent.push(voiced.join(","));
        if (recent.length > 2) recent.shift();
        // Voicing size: a shell for a light stab, a two-hand chord (the second note doubled an
        // octave up, on top) for a held or building one.
        let notes = voiced;
        if (straight) notes = voiced;
        else if (pickup && voiced.length >= 4) notes = voiced.slice(0, -1);
        else if (!fast && duration < 0.5 && plan.density < 1 && random() < 0.2) notes = [voiced[0], voiced[2], voiced[3]];
        else if (plan.energy >= 1 && duration >= 0.6 && random() < 0.28 * plan.density && voiced[1] + 12 > voiced[3] && voiced[1] + 12 <= 84 && !hasMinorNinth([...voiced, voiced[1] + 12])) notes = [...voiced, voiced[1] + 12];
        // Anticipations are accented a little, as pianists push them.
        // Blues: laid back a few milliseconds more, and now and then a crushed note, the
        // minor third struck just before the major third of a dominant chord.
        const time = t + beat + clock.at("piano") + (colour === "blues" && !study ? (0.006 * feel.tempo) / 60 : 0);
        const hitVelocity = study ? human(velocity * lift * pianoGain * (pickup ? 0.85 : 1), 0.07) : human((velocity + (slot % 2 ? 0.04 : 0)) * lift * pianoGain, 0.12);
        if (!straight && colour === "blues" && c.chord.intervalNames.includes("3M") && c.chord.intervalNames.includes("7m") && random() < 0.22) {
          const third = notes.find((n) => (((n - c.chord.root) % 12) + 12) % 12 === 4);
          if (third !== undefined && (under === undefined || third - 1 >= under + 3)) events.push({ track: "piano", time: time - 0.05, duration: 0.07, velocity: hitVelocity * 0.75, notes: [third - 1] });
        }
        // Short chords end on the damper; held ones ring out with the sampler's release.
        events.push({ track: "piano", time, duration, velocity: hitVelocity, notes, ...pianoTouch(notes, random, !straight && duration >= 1.5 && random() < 0.3), ...(duration < 1.2 ? { release: DAMPER } : {}) });
        state.pianoLow = notes[0];
        pianoBeats.push(beat);
        if (ahead) pushes = true;
      });
      state.pushedIn = pushes;

      m.pushes = pushes;
      m.pianoBeats = pianoBeats;
    };
  };
}

/** The most a record-based (B, C) comping chord is held before the key comes up, in beats; its ring carries it on. */
const HOLD_MOST = 2.4;

/** Ride cells over one bar, as [beat, where in the beat, velocity]: 0 on the beat, 1 the swung skip, 2 the middle triplet. */
export type RideCell = { id: string; hits: [number, 0 | 1 | 2, number][] };
/** A drum fill: hits as [beat offset from the fill's start, sound, velocity]. */
export type Fill = { start: number; hits: [number, DrumSound, number][] };
type Accent = "twoFour" | "even" | "skip";

export interface SwingDrumsOptions {
  /** The home pattern (spang-a-lang), the straight and up-tempo ride. */
  spang: RideCell;
  /** Variations around the home pattern (the third, quarters with a skip into 1, is the two-feel's). */
  rides: RideCell[];
  /** Swung eighths all through, at the peak. */
  double: RideCell;
  /** A phrase end without a fill. */
  long: RideCell;
  /** Snare (and kick) comping figures over one bar, given the swing ratio. */
  snare: ((sw: number) => [number, DrumSound, number][])[];
  /** The fill vocabulary given the swing ratio and the up tempo: small, medium, big. */
  fills: (sw: number, fast: boolean) => { small: Fill[]; medium: Fill[]; big: Fill[] };
  /** A (default): the band as it was; B and C the record-based drummer (study.ts). */
  method?: Method;
  /** B, C: dB more under the band in heads played in two (on Autumn Leaves and Remember the drums sit about 6 dB under the bass and piano there). */
  headDb?: number;
}

/**
 * The record-based ride (B and C): mostly quarters with a skip now and then, as Cobb plays on Freddie Freeloader
 * (a skip into 3 in 42% of bars, into 1 in 28%, both in 10%), keeping the bar before's cell about half the time.
 */
const STUDY_RIDE: { id: string; weight: number }[] = [
  { id: "quarters", weight: 0.15 },
  { id: "skip2", weight: 0.34 },
  { id: "skip4", weight: 0.16 },
  { id: "spang", weight: 0.1 },
  { id: "skip1", weight: 0.1 },
  { id: "skip3", weight: 0.12 },
];

/**
 * The swing drummer: the ride in two-bar figures around a home pattern per chorus with its own accent (the head
 * now and then on closed hi-hat), the ride's level following the chorus smoothly, the hi-hat foot on 2 and 4, a
 * feathered kick, bombs in the solos, snare comping in spells clear of the piano's hits, the crash ride at the
 * peak, fills from the vocabulary at phrase, section and form ends, crashes into sections and set-ups with the
 * piano's push; into or out of a section in another style, a fill, a kick set-up and a crash.
 */
export function swingDrums(o: SwingDrumsOptions): Part {
  return (run) => {
    const { kit, straight, feel } = run;
    const { drum, random } = kit;
    const fast = feel.tempo >= UP_TEMPO;
    const slow = feel.tempo < 110;
    const SPANG = o.spang;
    const RIDE = o.rides;
    const DOUBLE = o.double;
    const LONG = o.long;
    const SNARE_COMP = o.snare;
    const talk = drumTalk(random);
    let lastFill: Fill | undefined;
    let ridePrev: RideCell | undefined;
    let crashAhead = false;
    // Per chorus: the ride's home pattern and accent; the head now and then on closed hi-hat (drawn here, once a run).
    const headHat = !fast && random() < 0.2;
    const rideHome = new Map<number, { home: RideCell; accent: Accent }>();
    const homeFor = (chorus: number, plan: ChorusPlan) => {
      if (!rideHome.has(chorus)) {
        const home = fast ? SPANG : weighted([{ weight: 0.7, value: SPANG }, { weight: 0.15, value: RIDE[2] }, { weight: 0.15, value: RIDE[4] }], random);
        const accent = weighted<Accent>([
          { weight: plan.role === "peak" ? 0.35 : 0.6, value: "twoFour" },
          { weight: plan.role === "peak" ? 0.45 : 0.2, value: "even" },
          { weight: 0.2, value: "skip" },
        ], random);
        rideHome.set(chorus, { home, accent });
      }
      return rideHome.get(chorus)!;
    };
    let crashLeft = 0;
    let crashChorus = -1;
    let feathering = true;
    let rideDb: number | null = null;
    let rideVelocity: number | null = null;
    const study = (o.method ?? "A") !== "A";
    const together = o.method === "C";
    let heat = 1;
    return (m) => {
      const { bar, t, next, prev, i, lift, plan, inPhrase, phraseEnd, shout, sw } = m;
      const place = m.place as SoloPlace;
      const head = plan.role === "head" || plan.role === "outhead" || plan.role === "intro";
      // The record-based level (B, C): low as a soloist starts, building through the solo, the chorus's last two
      // bars up; the heads 3 dB under the solos' start; C breathes with the band by phrase.
      if (study && !straight && bar.ref?.part !== "ending" && !bar.tonic) {
        // Half the record's soloist arc: with no soloist on the site, a full drop at each imagined one sounded like the
        // band fading for no reason (the maintainer, 2026-12-15).
        // Solos build about half as much again (the maintainer, 2026-12-16: the drums grew into the centerpiece in the
        // solos; a record's soloist sits on top of that build, the site has none): A-weighted against bass and piano the
        // solos now sit 1 to 3 dB over the head (before 3 to 5, peaks about 5).
        const db = (place.solo ? 0.25 * soloDb(place, together) + 0.6 * chorusDb(place) - 2.5 : -3 + 0.5 * chorusDb(place) - (head && feel.twoFeel ? (o.headDb ?? 0) : 0)) + (together ? 0.4 * breath(run.seed, i, inPhrase) : 0);
        kit.drumLevel = 10 ** (db / 20);
      }
      const inTwo = m.inTwo as boolean;
      const pushes = !!m.pushes;
      const pianoBeats = (m.pianoBeats as number[] | undefined) ?? [];
      const colour = feel.comp;
      const vocab = o.fills(sw, fast);
      // Drums
      // The bar before a section in another style (a swing bridge into Latin A's) is set up like a section end, always with a fill.
      const switching = !!next && !!bar.style && !!next.style && next.style !== bar.style && !next.final;
      const fill = !straight && (marksSection(bar, next) || switching) && !next?.final;
      const bigFill = isFormEnd(bar, next) && !!next;
      // Real drummers mark most phrase ends by comping into them (below), not with a fill:
      // busy fills at under 5% of the records' phrase ends.
      const smallChance = study ? (head ? 0 : 0.08) : shout ? 0.85 : plan.role === "peak" ? 0.3 : plan.role === "solo" ? 0.2 : 0.12;
      const smallFill = phraseEnd && !inTwo && random() < smallChance;
      const pickFill = (list: Fill[]) => {
        const f = weighted(list.map((x) => ({ weight: 1, value: x })), random, lastFill);
        lastFill = f;
        return f;
      };
      // Section ends: a full fill about half the time, else a short set-up (the records' drummers
      // mark most of them with one or two notes and a crash); the end of the form always fills.
      const sectionFill = fill && !bigFill && (switching || random() < (study ? 0.2 : shout ? 0.9 : plan.role === "peak" ? 0.7 : plan.role === "solo" ? 0.55 : 0.4));
      // B, C: the records mark a chorus's end by comping into it, a full fill only where a soloist or the head changes.
      const nextPlace = next ? ((run.state.places as SoloPlace[])[i + 1] ?? place) : place;
      const handOver = !!next && (nextPlace.soloist !== place.soloist || nextPlace.solo !== place.solo);
      const studyBig = (list: { small: Fill[]; medium: Fill[]; big: Fill[] }) => (handOver ? (random() < 0.5 ? list.big : list.medium) : random() < 0.6 ? list.small : list.medium);
      const theFill = straight ? (bigFill ? vocab.medium[0] : null) : bigFill ? pickFill(study ? studyBig(vocab) : plan.role === "solo" && random() < 0.35 ? vocab.medium : vocab.big) : sectionFill ? pickFill(vocab.medium) : fill || smallFill ? pickFill(shout ? vocab.medium : vocab.small) : null;
      const rideEnd = theFill && theFill.start <= 2 && (bigFill || sectionFill || shout) ? theFill.start : 4;

      // Crash where a section starts: always at the top of a chorus, often elsewhere; at the
      // peak and in the shout, on phrase starts too. A crash on 1 takes the ride's place.
      let crash = 0;
      if (crashAhead) crashAhead = false;
      else if (straight) crash = i > 0 && prev && isFormEnd(prev, bar) ? 0.6 : 0;
      // Out of a section in another style (Latin A's into a swing bridge) the change of feel always gets a crash and kick.
      else if (i > 0 && prev && !!prev.style && !!bar.style && prev.style !== bar.style) crash = 0.6;
      else if (study && i > 0 && prev && marksSection(prev, bar)) {
        const before = (run.state.places as SoloPlace[])[i - 1];
        const newSolo = !!before && (before.soloist !== place.soloist || before.solo !== place.solo);
        crash = newSolo ? 0.62 : isFormEnd(prev, bar) && random() < 0.4 ? 0.5 : 0;
      } else if (i > 0 && prev && marksSection(prev, bar)) crash = isFormEnd(prev, bar) ? 0.66 : random() < 0.45 ? 0.5 : 0;
      else if (!study && (plan.role === "peak" || shout) && inPhrase === 0 && random() < 0.2) crash = 0.4;
      if (crash) {
        drum(t, "crash", crash, 0.05);
        if (crash > 0.4 || random() < 0.5) drum(t, "kick", crash * 0.7);
      }

      // Ride: a two-bar figure around the chorus's home pattern, accented its own way.
      const { home, accent } = straight ? { home: SPANG, accent: "twoFour" as Accent } : homeFor(bar.chorus, plan);
      let ride: RideCell;
      if (fast || straight) ride = SPANG;
      // In two: quarters with a skip only into 1, as on the So What head.
      else if (inTwo) ride = RIDE[2];
      else if (study) {
        const cells = STUDY_RIDE.map((c) => ({ weight: c.weight, value: [SPANG, ...RIDE].find((r) => r.id === c.id)! }));
        // Keeps the last bar's cell about two times in five, plain quarters seldom: Cobb's quarter-note bars are scattered.
        const keep = ridePrev && cells.some((c) => c.value === ridePrev) && random() < (ridePrev.id === "quarters" ? 0.1 : 0.4);
        ride = keep ? ridePrev! : weighted(cells, random);
        if (phraseEnd && !theFill && random() < 0.15) ride = LONG;
      } else if (phraseEnd && !theFill && random() < 0.25) ride = LONG;
      else if (plan.role === "peak" && random() < 0.1) ride = DOUBLE;
      else if (random() < (ridePrev && ridePrev !== home ? 0.42 : 0.25)) ride = home;
      else ride = weighted(RIDE.filter((r) => r !== home && r !== ridePrev).map((r) => ({ weight: r.id === "quarters" ? 0.12 : 0.2, value: r })), random);
      ridePrev = ride;
      const onHat = !straight && headHat && (plan.role === "head" || plan.role === "outhead") && !bar.contrast && !inTwo;
      // At the peak a phrase now and then builds into the next on the crash, the wash drummers lift
      // with: its last two bars, once a chorus at most (the records crash in 5 to 8% of bars in all).
      // A whole phrase or chorus on an unchoked crash was a wash over the band (Tenor Madness's peak).
      if (!study && inPhrase === 2 && crashChorus !== bar.chorus && !straight && !fast && !onHat && (plan.role === "peak" || shout) && random() < 0.25) {
        crashLeft = 2;
        crashChorus = bar.chorus;
      }
      const crashRide = crashLeft > 0;
      if (crashLeft > 0) crashLeft--;
      // The ride follows the chorus's level through a smoothed gain (three quarters of the drums'
      // chorus level in dB) and a velocity factor from the chorus energy, each moving a little a
      // bar, so it rises into the solos over a few bars instead of jumping at the barline, and
      // rises about 5 to 6 dB from head to peak (the bass and piano about 2), not 9.
      const rideDbTarget = 0.75 * 20 * Math.log10(kit.drumLevel);
      const rideVelocityTarget = Math.max(0.9, Math.min(1.1, 1 + (plan.energy - 0.99))) * (inTwo ? 0.95 : 1) * (fast ? 0.95 : 1);
      // B, C: the cymbals follow the level more closely (on the record they rise about 4 dB into a chorus's last bar).
      rideDb = rideDb === null ? rideDbTarget : rideDb + Math.max(study ? -4 : -2.5, Math.min(study ? 3 : 1.5, rideDbTarget - rideDb));
      rideVelocity = rideVelocity === null ? rideVelocityTarget : rideVelocity + Math.max(-0.05, Math.min(0.03, rideVelocityTarget - rideVelocity));
      kit.cymbalLevel = 10 ** (rideDb / 20);
      const level = rideVelocity * (lift / plan.energy) * (onHat ? 0.85 : 1);
      // An edge accent on the ride: a phrase start, or one beat a bar in the solos.
      const edge = !straight && !onHat && !fast && (inPhrase === 0 ? random() < 0.35 : plan.role !== "head" && random() < 0.15) ? (inPhrase === 0 ? 0 : 1 + Math.floor(random() * 3)) : -1;
      for (const [b, kind, v] of ride.hits) {
        const at = b + (kind === 1 ? sw : kind === 2 ? 1 / 3 : 0);
        if (at >= rideEnd - 0.01) continue;
        if (crash && at < 0.01) continue;
        const accented = accent === "even" && !kind ? 0.57 : accent === "skip" && kind === 1 ? v * 1.3 : v;
        const hit = accented * (kind && fast ? 0.83 : 1) * level * (kind === 0 && b === edge ? 1.3 : 1);
        // On the crash the beats only, softer than a crash accent: it rings over the skips by itself.
        if (crashRide) {
          if (!kind) drum(t + at, "crash", hit * 0.45, 0.1);
        } else drum(t + at, onHat ? "hat" : "ride", hit, 0.22);
      }
      [1, 3].forEach((b) => drum(t + b, "pedal", 0.5, 0.12));
      // A feathered kick (only 1 and 3 when fast), heavier as the band builds; accents later on.
      const feather = (plan.role === "peak" ? 0.19 : plan.role === "solo" ? 0.16 : 0.13) * (fast ? 0.85 : 1);
      // Feathering is felt more than heard, and not every drummer keeps it up: often off in the head.
      if (straight) feathering = true;
      else if (inPhrase === 0) feathering = random() < (plan.role === "head" || plan.role === "outhead" ? 0.5 : 0.75);
      if (feathering) for (let b = 0; b < 4; b += fast ? 2 : 1) if (!(crash && b === 0) && (straight || random() > 0.15)) drum(t + b, "kick", straight ? feather : feather * (0.75 + random() * 0.4), 0.06);
      // A "bomb" now and then in the solos: a kick on an offbeat or on 3.
      if (!straight && !theFill && !inTwo && bar.chorus >= 2 && random() < (plan.role === "peak" ? 0.2 : 0.12) * plan.density)
        drum(t + weighted([{ weight: 0.5, value: 3 + sw }, { weight: 0.3, value: 1 + sw }, { weight: 0.2, value: 2 }], random), "kick", 0.34 + random() * 0.08);

      // How much the snare comps this bar: the spell goes on through fills and two-feel bars.
      // The records' snare comping stays near one hit a bar through the solos instead of
      // climbing with the band (context/original-records.md).
      const talkBase = (slow ? 1.15 : fast ? 0.7 : 1) * (plan.role === "head" || plan.role === "outhead" ? 0.8 : 1) * Math.sqrt(plan.density * lift);
      let figures = straight ? 0 : talk(bar.ref?.bar ?? i, talkBase) + (plan.role === "peak" && random() < 0.1 ? 1 : 0);
      if (study && !straight) {
        // B, C: none in the heads; in a solo from about one figure in six bars as it starts to more than one a bar by
        // its end (Cobb: 0.25 hits a bar to 2.6), leaning on the chorus's last bars, in spells.
        heat = 0.7 * heat + 0.3 + gauss(random) * 0.12;
        const target = head || !place.solo ? 0 : (0.12 + 1.35 * place.progress) * chorusSnare(place) * (together ? 1 + 0.15 * breath(run.seed, i, inPhrase) : 1);
        figures = Math.min(3, Math.floor(target * Math.max(0, heat) + random()));
        if (target === 0) figures = 0;
      }
      if (inTwo) {
        if (!fill && colour !== "sparse") drum(t + 3, "rim", 0.34, 0.05); // cross-stick on 4 (none under a sparse head)
      } else if (!theFill && !straight) {
        // Snare comping in spells that build into each phrase end (`drumTalk`), mostly in the
        // piano's gaps; into a phrase end the figures lean to the back of the bar.
        const struck: number[] = [];
        for (let n = 0; n < figures; n++) {
          const late = (study ? place.frac > 0.85 : inPhrase === 3) && n === 0 && random() < 0.6;
          const figure = SNARE_COMP[late ? weighted([{ weight: 1, value: 1 }, { weight: 1, value: 6 }, { weight: 1, value: 7 }], random) : Math.floor(random() * SNARE_COMP.length)](sw);
          for (const [at, sound, v] of figure) {
            if (pianoBeats.some((p) => Math.abs(p - at) < 0.12) && random() < 0.6) continue;
            // B, C: two figures on the same spot play it once.
            if (study && struck.some((x) => Math.abs(x - at) < 0.05)) continue;
            struck.push(at);
            drum(t + at, sound, v * (0.9 + 0.3 * (lift - 0.9)), 0.06);
          }
        }
      }
      if (theFill) for (const [at, sound, velocity] of theFill.hits) drum(t + theFill.start + at, sound, velocity * (0.9 + 0.2 * (lift - 0.9)));
      // Into another style, a kick on the and of 4 sets the new feel up (the crash is the new style's, on its 1).
      if (switching) drum(t + 3 + sw, "kick", 0.44);
      // A kick-and-crash set-up on the and of 4 when the piano pushes into a new section.
      else if (!straight && pushes && next && marksSection(bar, next) && !next.final && random() < 0.4) {
        drum(t + 3 + sw, "kick", 0.42);
        drum(t + 3 + sw, "crash", isFormEnd(bar, next) ? 0.64 : 0.5, 0.05);
        crashAhead = true;
      }
    };
  };
}
