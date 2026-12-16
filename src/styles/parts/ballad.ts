import { chordAt, type TimelineBar } from "../../engine/timeline";
import { DAMPER, GrooveBook } from "../comping";
import { PIANO_RANGE, VOICING_LOW, type VoicingRange } from "../../engine/voicing";
import type { Band } from "../band";
import { BASS_HIGH, BASS_LOW, bassUnder, chordAfter, isFormEnd, marksSection, shifted, voiceClear } from "../context";
import { barPlans, chorusPlans, drumGain, gauss } from "../feel";
import type { Moment, Part, Run } from "../parts";
import { weighted } from "../shape";
import { landing, nearest, twoBeat, walk } from "../lines";
import type { NoteEvent } from "../types";
import { KELLY_BALLAD_ROLES, type Method, type PianistRole } from "../study";

/**
 * The record-based methods (context/style-study.md, after Garner's Misty, 1954): where a chorus's bridge starts (its
 * first contrasting bar), or halfway through a chorus without one.
 */
function bridgeOf(music: TimelineBar[]): Map<number, number> {
  const out = new Map<number, number>();
  const byChorus = new Map<number, TimelineBar[]>();
  for (const b of music) if (b.ref?.part === "form") byChorus.set(b.chorus, [...(byChorus.get(b.chorus) ?? []), b]);
  for (const [c, bars] of byChorus) {
    const at = bars.findIndex((b) => b.contrast);
    out.set(c, at > 0 ? at : Math.floor(bars.length / 2));
  }
  return out;
}
/** A bar's place in its chorus (0 for the chorus's first bar). */
const inChorusOf = (music: TimelineBar[], i: number) => {
  let k = 0;
  while (i - k - 1 >= 0 && music[i - k - 1].chorus === music[i].chorus && music[i - k - 1].ref?.part === "form") k++;
  return k;
};

/**
 * The parts of a slow ballad in a triplet feel (context/style-ballad.md): bass in half notes that starts walking,
 * rolled piano chords held through each change, brushes.
 */

/** Offbeats fall on the third triplet of the beat. */
const TRIPLET = 1 / 3;
/** Seconds the piano and bass samplers fade after a note ends (src/audio/player.ts): both still sound then. */
export const PIANO_RELEASE = 0.9;
export const BASS_RELEASE = 0.25;
/** Beats between notes of a rolled chord, low to high. */
const ROLL = 0.025;

/** A chord rolled from the bottom up, every note held to the same end; the top note sings out a little, the inner notes sit under it. */
const roller =
  ({ events, place, human }: Band) =>
  (time: number, notes: number[], length: number, velocity: number) => {
    const start = place(time, "piano");
    const top = notes.length - 1;
    notes.forEach((n, k) =>
      events.push({ track: "piano", time: start + k * ROLL, duration: Math.max(0.3, length - k * ROLL), velocity: human(velocity * (k === top ? 1.1 : k === 0 ? 0.98 : 0.9)), notes: [n] }),
    );
  };

/**
 * A ballad bar: the drums at half the chorus arc's depth, the form building (the bridge 1.5 dB up, the sections
 * after it 2.5, as Garner's 1954 record), each four-bar phrase holding, swelling or falling back with the piano's
 * hand moving now and then. Tells the parts the piano's `range`.
 */
export function balladMoment() {
  return (run: Run) => {
    const { kit, music, straight } = run;
    const plans = barPlans(music, chorusPlans(music, () => 0.5));
    let register = 0;
    let phraseDb = 0;
    let slope = 0;
    let chorus = -1;
    let pastBridge = false;
    return (bar: TimelineBar, i: number): Moment => {
      const { random } = kit;
      kit.clock.bar();
      kit.drumLevel = Math.sqrt(drumGain(bar, plans[i]));
      if (bar.chorus !== chorus) [chorus, pastBridge] = [bar.chorus, false];
      if (bar.contrast) pastBridge = true;
      const sectionDb = straight || bar.ref?.part !== "form" ? 0 : bar.contrast ? 1.5 : pastBridge ? 2.5 : 0;
      const inPhrase = (bar.ref?.bar ?? i) % 4;
      if (!straight && inPhrase === 0) {
        phraseDb = gauss(random) * 1.1;
        slope = weighted([{ weight: 0.45, value: 0 }, { weight: 0.35, value: 0.9 }, { weight: 0.2, value: -0.9 }], random);
        if (random() < 0.5) register = weighted([{ weight: 0.6, value: -3 }, { weight: 1, value: 0 }, { weight: 0.8, value: 3 }, { weight: 0.3, value: 5 }], random, register);
      }
      const lift = straight ? 1 : (bar.chorus <= 1 ? 0.94 : 1.04) * 10 ** ((sectionDb + phraseDb + slope * (inPhrase - 1.5) + gauss(random) * 0.5) / 20);
      // The hand moves down at most to C3: lower, a rolled four-note chord over the bass turned to mud (A2 and Bb2 voicings).
      const range: VoicingRange = shifted(PIANO_RANGE, register, VOICING_LOW);
      const plan = plans[i];
      return { bar, i, t: bar.startBeat, next: music[i + 1], prev: music[i - 1], lift, plan, inPhrase, phraseEnd: false, shout: false, solo: plan.role === "solo" || plan.role === "peak", sw: 2 / 3, range };
    };
  };
}

/** The last bar: each chord on its beat, the last rolled and held like a fermata, the bass with it, a brush and a soft crash. */
export function balladEnding(): Part {
  return ({ kit, state }) => {
    const roll = roller(kit);
    return ({ bar, t }) => {
      const { events, drum } = kit;
      const notes: number[] = [];
      bar.chords.forEach((c, k) => notes.push((state.bassNote = k === 0 && state.planned !== null ? state.planned : landing(c.chord.bass, state.bassNote))));
      bar.chords.forEach((c, k) => {
        const last = k === bar.chords.length - 1;
        const n = notes[k];
        const hold = last ? Math.max(6 - c.beat, 3) : c.length - 0.05;
        events.push({ track: "bass", time: t + c.beat, duration: last ? hold : c.length - 0.1, velocity: last ? 0.74 : 0.76, notes: [n] });
        // Clear of this chord's bass and of the next one's, which its release rings over.
        state.piano = voiceClear(c.chord, state.piano, PIANO_RANGE, last ? null : bar.chords[k + 1].chord, Math.max(n, notes[k + 1] ?? n));
        roll(t + c.beat, state.piano, hold, last ? 0.5 : 0.44);
        drum(t + c.beat, "brush", last ? 0.55 : 0.45, 0);
        if (last) drum(t + c.beat, "crash", 0.3, 0);
      });
    };
  };
}

/**
 * Half notes (root, then the fifth or an approach) in the first chorus's A sections, now and then a triplet pickup
 * into the next chord; quarters walking in the bridge and later choruses with a triplet skip now and then. Each
 * chord's first note is worked out once, its octave moving a little chorus to chorus. Tells the piano where the
 * next bar's bass starts (`nextFirst`).
 */
export function balladBass(o: { method?: Method } = {}): Part {
  return ({ kit, music, state, straight }) => {
    const study = (o.method ?? "A") !== "A" && !straight;
    const together = o.method === "C";
    return (m) => {
      const { events, place, human, random } = kit;
      const { bar, t, next, i } = m;
      m.bassFrom = events.length;
      // B, C: Ruther stays in two through the whole first chorus, the bridge included; the bass a little softer in
      // the first eight bars (2 dB up from there on the record).
      // And in the out-head, as on Morgan's I Remember Clifford (1957).
      const twoFeel = study ? (bar.chorus <= 1 || m.plan.role === "outhead") && bar.ref?.part !== "ending" : bar.chorus <= 1 && !bar.contrast;
      const level = study && bar.chorus <= 1 && bar.ref?.part === "form" && inChorusOf(music, i) < 8 ? 0.89 : 1;
      const land = (pc: number, from: number, beats = 4) => {
        if (((from % 12) + 12) % 12 === pc) return from;
        const reach = beats <= 2 ? 7 : 9;
        let steady = landing(pc, from);
        if (Math.abs(steady - from) > reach) steady = nearest(pc, from);
        if (straight) return steady;
        const moved = landing(pc, from, gauss(random) * 3);
        return Math.abs(moved - from) <= reach ? moved : steady;
      };
      const starts: number[] = [];
      bar.chords.forEach((c, k) => starts.push(k === 0 ? (state.planned ?? land(c.chord.bass, state.bassNote)) : land(c.chord.bass, starts[k - 1], bar.chords[k - 1].length)));
      let nextFirst = next?.chords[0] ? land(next.chords[0].chord.bass, starts.at(-1) ?? state.bassNote, bar.chords.at(-1)!.length) : null;
      bar.chords.forEach((c, k) => {
        const following = bar.chords[k + 1] ?? next?.chords[0];
        let target = k + 1 < bar.chords.length ? starts[k + 1] : nextFirst;
        if (twoFeel) {
          const changing = target !== null && following!.chord !== c.chord;
          const line = twoBeat(c.chord, c.length, state.bassNote, target, changing, random, starts[k]);
          // The fifth on 3 takes the octave nearer the next chord's first note, so a fifth a step from it moves there by step.
          if (line.length === 2 && target !== null && Math.abs(line[1][1] - target) > 7) {
            const other = line[1][1] + (target > line[1][1] ? 12 : -12);
            if (other >= BASS_LOW && other <= BASS_HIGH && Math.abs(other - line[0][1]) <= 12) line[1][1] = other;
            else {
              const moved = target + (line[1][1] > target ? 12 : -12);
              if (moved >= BASS_LOW && moved <= BASS_HIGH) {
                target = moved;
                if (k + 1 < bar.chords.length) starts[k + 1] = moved;
                else nextFirst = moved;
              }
            }
          }
          // An approach on the last triplet before the next chord: A now and then into a one-chord bar's change; B about
          // once in five bars, before any change; C only into a new phrase (the bar's last chord, the phrase's last bar).
          const lastOfPhrase = k === bar.chords.length - 1 && ((bar.ref?.bar ?? i) % 4) === 3;
          const pickup = study
            ? changing && target !== null && (together ? lastOfPhrase : random() < 0.25)
            : !straight && changing && target !== null && c.length >= 4 && line.length === 2 && random() < 0.22;
          const end = c.length;
          const from = line.at(-1)!;
          line.forEach(([beat, n], j) =>
            events.push({ track: "bass", time: place(t + c.beat + beat, "bass"), duration: j === 0 ? (pickup && line.length === 1 ? end - 0.45 : Math.min(c.length, 2) - 0.1) : pickup ? 1.55 : 1.9, velocity: human((j === 0 ? 0.8 : 0.72) * level), notes: [n] }),
          );
          if (pickup) events.push({ track: "bass", time: place(t + c.beat + end - 1 + 2 * TRIPLET, "bass"), duration: TRIPLET - 0.03, velocity: human(0.56 * level), notes: [target! + (target! > from[1] ? -1 : 1)] });
          state.bassNote = line.at(-1)![1];
          return;
        }
        const line = walk(c.chord, c.length, state.bassNote, target, random, 0, 0.6, { start: starts[k], next: chordAfter(music, i, c.beat), vary: straight ? 0 : 1 });
        line.forEach((n, b) => {
          const skip = !straight && b < line.length - 1 && random() < 0.1;
          events.push({ track: "bass", time: place(t + c.beat + b, "bass"), duration: skip ? 2 * TRIPLET - 0.04 : 0.95, velocity: human((b === 0 ? 0.8 : 0.7) + gauss(random) * 0.04), notes: [n] });
          if (skip) events.push({ track: "bass", time: place(t + c.beat + b + 2 * TRIPLET, "bass"), duration: TRIPLET - 0.03, velocity: human(0.5), notes: [n] });
        });
        state.bassNote = line.at(-1)!;
      });
      state.planned = nextFirst;
      m.nextFirst = nextFirst;
    };
  };
}

/**
 * Rolled chords held through each change, clear of the bass under them (the lowest note at least a minor third
 * above the bass sounding, counting both instruments' release). A held-over chord is touched again softly or left
 * to ring; a one-chord bar now and then takes a triplet arpeggio, a soft re-attack, or its top notes answered lower.
 */
/**
 * Kelly's comping behind Morgan on I Remember Clifford (1957, method C): chords on the beats, about 2.4 a bar, 1 and 3
 * with 4 added in most bars (1 3 4 his commonest bar, then 1 3); a section keeps one, all four beats now and then at
 * a phrase's end.
 */
const KELLY_BEATS: { weight: number; value: number[] }[] = [
  { weight: 0.55, value: [0, 2, 3] },
  { weight: 0.45, value: [0, 2] },
];

export interface RolledPianoOptions {
  method?: Method;
  /**
   * Kelly's ballad comping (study.ts `KELLY_BALLAD_ROLES`) in place of the rolled chords: "rules" draws each bar from its
   * role in the two-bar unit, "steady" keeps one two-bar pair on 1 and 3 through a section and changes its second bar
   * at phrase ends. Either way the head builds as method B's.
   */
  pianist?: "rules" | "steady";
}

export function rolledPiano(o: RolledPianoOptions = {}): Part {
  return ({ kit, music, state, straight }) => {
    const { events, place, human, random } = kit;
    const study = ((o.method ?? "A") !== "A" || !!o.pianist) && !straight;
    const kelly = o.method === "C" && !straight;
    const pianist = straight ? undefined : o.pianist;
    // The pianist's rules: each bar's role in its two-bar unit, and whether the bar before pushed into it.
    const pairBook = new GrooveBook<[number[], number[]]>(random, 0.75);
    let pushedIn = false;
    const roleOf = (inPhrase: number): PianistRole => (inPhrase % 2 === 0 ? (pushedIn ? "firstPushed" : "first") : pushedIn ? "secondPushed" : "second");
    // Under the melody, the fuller bars a little less often.
    const draw = (role: PianistRole, head: boolean, skeleton = false) =>
      weighted(
        KELLY_BALLAD_ROLES[role]
          .filter((f) => !skeleton || (f.value.includes(0) && f.value.includes(4)))
          .map((f) => ({ weight: f.weight * (head && f.value.length >= 4 ? 0.7 : 1), value: f.value })),
        random,
      );
    /** The chord sounding last: each chord rings until the next is struck (Kelly holds his to about 0.9 of the gap). */
    let lastHit: { event: NoteEvent; at: number } | null = null;
    /**
     * The chord sounding last rings on `longer` beats (to the next one struck), unless it (with its release) would run
     * into a bass note it wasn't voiced clear of: the next bar's bass is known only now. Then it lets go in time.
     */
    const letGo = (bass: NoteEvent[], longer: number) => {
      const { event, at } = lastHit!;
      const low = Math.min(...event.notes!);
      const clear = (d: number) => {
        const under = bassUnder(bass, at - 0.05 - beats(BASS_RELEASE), at + d + beats(PIANO_RELEASE));
        return under === null || low > under + 2;
      };
      if (longer > event.duration && clear(longer)) event.duration = longer;
      else while (event.duration > 0.3 && !clear(event.duration)) event.duration -= 0.1;
    };
    const figures = new Map<string, number[]>();
    const roll = roller(kit);
    const beats = (seconds: number) => (seconds * kit.tempo) / 60;
    /** The last bass notes of the bar before, which may still ring under the next chord. */
    let recentBass: NoteEvent[] = [];
    return (m) => {
      const { bar, t, next, i } = m;
      // B, C: the head builds as Garner's does, the first eight bars 3 dB under the rest.
      const lift = m.lift * (study && bar.chorus <= 1 && bar.ref?.part === "form" && inChorusOf(music, i) < 8 ? 0.71 : 1);
      // How busy the chart asks for (`Moment.busier`): more or fewer of the added touches below.
      const busy = m.busier ?? 1;
      const range = m.range as VoicingRange;
      const nextFirst = m.nextFirst as number | null;
      const played = events.slice(m.bassFrom ?? events.length).filter((e) => e.track === "bass");
      const barBass = [...recentBass, ...played];
      if (nextFirst !== null && next) barBass.push({ track: "bass", time: next.startBeat, duration: 1, velocity: 0, notes: [nextFirst] });
      recentBass = [...recentBass, ...played].slice(-4);
      if (pianist && bar.ref?.part === "form") {
        const head = m.plan.role === "head" || m.plan.role === "outhead" || m.plan.role === "intro";
        const inPhrase = m.inPhrase;
        let slots: number[];
        if (pianist === "steady") {
          const pair = pairBook.grooveFor(bar.chorus, bar.label ?? "", () => {
            const first = draw("first", head, true);
            return [first, draw("second", head, true)];
          });
          slots = inPhrase % 2 === 0 ? pair[0] : inPhrase === 3 && random() < 0.5 ? draw(roleOf(inPhrase), head) : pair[1];
        } else slots = draw(roleOf(inPhrase), head);
        // Every chord change on a beat gets a hit too.
        for (const c of bar.chords) if (c.attack && Number.isInteger(c.beat) && !slots.includes(c.beat * 2)) slots = [...slots, c.beat * 2];
        slots = [...new Set(slots)].sort((a, b) => a - b);
        pushedIn = slots.includes(7);
        const beatOf = (slot: number) => Math.floor(slot / 2) + (slot % 2 ? m.sw : 0);
        slots.forEach((slot, h) => {
          const beat = beatOf(slot);
          // The and of 4 anticipates the next bar's chord.
          const push = slot === 7 && !!next?.chords[0] && !next.final;
          const chord = push ? next!.chords[0].chord : chordAt(bar, beat)?.chord;
          if (!chord) return;
          const toNext = (h + 1 < slots.length ? beatOf(slots[h + 1]) : 4) - beat;
          // Held 0.1 beat into the next chord, then the sampler's release.
          const sounding = bassUnder(barBass, t + beat - 0.05 - beats(BASS_RELEASE), t + beat + toNext + 0.1 + beats(PIANO_RELEASE));
          const voiced = voiceClear(chord, state.piano, range, push ? chordAfter(music, i + 1, 0) : chordAfter(music, i, beat), sounding);
          const changed = voiced.join() !== state.piano?.join();
          state.piano = voiced;
          // Kelly's offbeats lead into the next beat: fewer notes and a touch softer, so the pair isn't one sample twice.
          const pickup = slot % 2 === 1 && toNext <= 0.5;
          const notes = pickup && voiced.length >= 4 ? voiced.slice(0, -1) : voiced;
          const level = (pickup ? 0.88 : !changed && slot !== 0 ? 0.94 : 1) * lift;
          const event: NoteEvent = {
            track: "piano", time: place(t + beat, "piano"), duration: toNext + 0.1, velocity: human(0.36 * level), notes,
            offsets: notes.map((_, k) => k * 0.003), levels: notes.map((_, k) => (k === notes.length - 1 ? 1.08 : 0.94)), release: DAMPER,
          };
          events.push(event);
          if (lastHit) letGo(barBass, Math.min(2.6, t + beat - lastHit.at + 0.1));
          lastHit = { event, at: t + beat };
        });
        return;
      }
      if (lastHit) letGo(barBass, 0);
      lastHit = null;
      if (kelly && bar.ref?.part === "form") {
        const key = `${bar.chorus}:${bar.label}`;
        if (!figures.has(key)) figures.set(key, weighted(KELLY_BEATS, random));
        const inPhrase = (bar.ref?.bar ?? i) % 4;
        const beatsOf = inPhrase === 3 && random() < 0.4 ? [0, 1, 2, 3] : figures.get(key)!;
        // Every chord change gets a hit too.
        const at = [...new Set([...beatsOf, ...bar.chords.filter((c) => c.attack).map((c) => c.beat)])].sort((a, b) => a - b);
        at.forEach((beat, h) => {
          const slot = chordAt(bar, beat);
          if (!slot) return;
          const length = Math.min((at[h + 1] ?? 4) - beat - 0.1, 1.6);
          const sounding = bassUnder(barBass, t + beat - 0.05 - beats(BASS_RELEASE), t + beat + length + beats(PIANO_RELEASE));
          const voiced = voiceClear(slot.chord, state.piano, range, chordAfter(music, i, beat), sounding);
          state.piano = voiced;
          events.push({
            track: "piano", time: place(t + beat, "piano"), duration: length, velocity: human((beat === 0 ? 0.42 : 0.37) * lift), notes: voiced,
            offsets: voiced.map((_, k) => k * 0.002), levels: voiced.map((_, k) => (k === voiced.length - 1 ? 1.08 : 0.94)), release: DAMPER,
          });
        });
        return;
      }
      for (const c of bar.chords) {
        const sounding = bassUnder(barBass, t + c.beat - 0.05 - beats(BASS_RELEASE), t + c.beat + c.length + beats(PIANO_RELEASE));
        const voiced = voiceClear(c.chord, state.piano, range, chordAfter(music, i, c.beat), sounding);
        state.piano = voiced;
        if (!c.attack && c.beat === 0) {
          if (straight) roll(t, voiced, c.length - 0.1, 0.3);
          else if (random() < 0.75) {
            const late = random() < 0.3 ? 2 * TRIPLET : 0;
            roll(t + late, voiced, c.length - 0.1 - late, 0.3 * lift);
          }
          continue;
        }
        roll(t + c.beat, voiced, c.length - 0.05, 0.44 * lift);
      }
      const chord = state.piano;
      if (!straight && bar.chords.length === 1 && chord) {
        const r = random() / busy;
        if (r < 0.3) {
          const at = random() < 0.75 ? 3 : 1;
          chord.slice(-3).forEach((n, k) => events.push({ track: "piano", time: place(t + at + k * TRIPLET, "piano"), duration: 1 - k * TRIPLET, velocity: human(0.3 * lift), notes: [n] }));
        } else if (r < 0.52) roll(t + 1 + 2 * TRIPLET, chord, 2.2, 0.28 * lift);
        else if (r < 0.64) roll(t + 2, chord, 1.9, 0.27 * lift);
        else if (r < 0.72)
          chord.slice(-2).forEach((n, k) =>
            events.push({ track: "piano", time: place(t + 2 + 2 * TRIPLET + k * ROLL, "piano"), duration: 1.2, velocity: human(0.24 * lift), notes: [n - 12 >= 55 ? n - 12 : n] }),
          );
      }
    };
  };
}

/** Brushes: a sweep on 1 and 3, a stroke and the hi-hat foot on 2 and 4, a barely-there kick, a swung tap now and then, a triplet of strokes at section ends. */
export function brushes(o: { method?: Method } = {}): Part {
  return ({ kit, music, straight }) => {
    const study = (o.method ?? "A") !== "A" && !straight;
    const together = o.method === "C";
    const bridges = bridgeOf(music);
    return (m) => {
      const { bar, t, next, i } = m;
      const { drum, random } = kit;
      const lift = m.lift;
      if (study && bar.ref?.part === "form") {
        // Garner's Misty: the brushes almost silent through the first two A sections, in for their last two bars, up
        // from the bridge on (about 25 dB on the record; here 18). C: each later chorus builds to its bridge the same way, 6 dB.
        const k = inChorusOf(music, i);
        const bridge = bridges.get(bar.chorus) ?? 16;
        const db = bar.chorus <= 1 ? (k >= bridge ? 0 : k >= bridge - 2 ? -6 + 3 * (k - bridge + 2) : -18) : together && k < bridge ? -6 + (6 * k) / bridge : 0;
        // On the level, so the hi-hat foot and kick drop with the brushes.
        kit.drumLevel *= 10 ** (db / 20);
      }
      const fill = marksSection(bar, next) && !next?.final && (!straight || isFormEnd(bar, next));
      for (const b of [0, 2]) drum(t + b, "brush", 0.5 * lift);
      for (const b of [1, 3]) {
        if (fill && b === 3) continue;
        drum(t + b, "brushTap", 0.42 * lift);
        drum(t + b, "pedal", 0.32);
      }
      if (!straight && !fill && random() < 0.3 * (m.busier ?? 1)) drum(t + (random() < 0.5 ? 2 * TRIPLET : 2 + 2 * TRIPLET), "brushTap", 0.26 * lift);
      for (const b of [0, 2]) drum(t + b, "kick", 0.1, 0.03);
      if (fill) {
        const strength = isFormEnd(bar, next) ? 0.08 : 0;
        [3, 3 + TRIPLET, 3 + 2 * TRIPLET].forEach((b, k) => drum(t + b, "brushTap", 0.36 + strength + k * 0.08));
        drum(t + 3, "pedal", 0.3);
      }
      const prev = music[i - 1];
      if (prev && isFormEnd(prev, bar) && bar.chorus > 1) drum(t, "crash", 0.22, 0.03);
    };
  };
}
