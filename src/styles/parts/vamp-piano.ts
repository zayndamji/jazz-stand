import { chordAt } from "../../engine/timeline";
import { SWING_RANGE, VOICING_LOW, voiceChord } from "../../engine/voicing";
import { bassOnsets, bassStruck, chordAfter, moveOn, shifted, type VoicingContext } from "../context";
import { DAMPER, GrooveBook, grooveBar, holdLength, type Groove } from "../comping";
import { pianoTouch } from "../feel";
import type { Part } from "../parts";
import { weighted } from "../shape";
import { nearest } from "../lines";
import { isVamp } from "./ostinato";

type Hit = [beat: number, length: number, velocity: number];

export interface VampPianoOptions {
  /** Two-bar vamp grooves as [swung eighth slot, length in beats, velocity]; the first is the straight feel's. */
  grooves: Groove[];
  /** Where a varied vamp bar may add a hit. */
  adds: { slot: number; weight: number }[];
  /** The beat a second chord falls on in a vamp bar. */
  split: number;
  /** Where the bass sits, for a hit pushed into the next bar. */
  bassHome: number;
  /** Beats in the bar. */
  beats: number;
}

/**
 * Comping a vamp and its bridge. Over a vamp (`isVamp`) the section's two-bar groove (comping.ts), A B A B through
 * the phrase, the first bar as written and the others now and then moved a little, the phrase's last most often;
 * the voicing moves on now and then, never more than three hits on one shape. Over changing bars, a hit near each
 * chord's start and one more inside a long chord, whether early and whether the extra plays chosen once a section.
 * A hit on the bar's last and takes the next bar's chord when it changes. The register drifts by section.
 */
export function vampPiano(options: VampPianoOptions): Part {
  return ({ kit, music, state, straight }) => {
    const { events, place, human, random } = kit;
    let registerDrift = 0;
    /** How many hits in a row have struck the current voicing. */
    let run = 0;
    const book = new GrooveBook(random, 0.5);
    const bridgeWays = new Map<string, { early: boolean; inside: boolean }>();
    return (m) => {
      const { bar, t, next, i, plan, solo, lift, inPhrase, sw } = m;
      const barLength = options.beats;
      // The bass under each beat of the bar, for the piano to keep clear of.
      const bassHere = bassOnsets(events.slice(m.bassFrom ?? events.length), t);
      const bassAt = (beat: number) => bassStruck(bassHere, beat, 0.1, state.lastBass);
      state.lastBass = bassHere.at(-1)?.[1] ?? state.lastBass;

      if (!straight && inPhrase === 0 && (bar.ref?.bar ?? 0) % 8 === 0)
        registerDrift = weighted([{ weight: 0.6, value: -2 }, { weight: 1, value: 0 }, { weight: 0.8, value: 2 }, { weight: 0.3, value: 3 }], random, registerDrift);
      const shift = straight ? 0 : Math.max(-3, Math.min(5, plan.register + registerDrift));
      const range = shifted(SWING_RANGE, shift, VOICING_LOW);
      const nextChord = next?.chords[0];
      const changes = !!nextChord?.attack && !next?.final && nextChord.chord !== bar.chords.at(-1)?.chord;
      let hits: Hit[];
      const eighth = (slot: number) => Math.floor(slot / 2) + (slot % 2 ? sw : 0);
      if (isVamp(music, i, options.split)) {
        const groove = straight ? options.grooves[0] : book.grooveFor(bar.chorus, bar.label, (avoid) => weighted(options.grooves.map((v) => ({ weight: v.weight, value: v })), random, avoid));
        const chances = straight ? { first: 0, middle: 0, last: 0 } : solo ? { first: 0.08, middle: 0.26, last: 0.45 } : { first: 0.04, middle: 0.14, last: 0.3 };
        hits = grooveBar(straight ? { ...groove, bars: [groove.bars[0], groove.bars[0]] } : groove, inPhrase, random, chances, { adds: options.adds, busier: plan.density, length: 0.45, velocity: 0.46, slots: barLength * 2 }).map(
          ([slot, length, velocity]): Hit => [eighth(slot), length, velocity],
        );
      } else {
        const key = `${bar.chorus}.${bar.label}`;
        if (!bridgeWays.has(key)) bridgeWays.set(key, { early: !straight && random() < 0.35, inside: !straight && random() < 0.6 });
        const way = bridgeWays.get(key)!;
        hits = [];
        for (const c of bar.chords) {
          const early = way.early && c.beat > 0;
          hits.push([early ? c.beat - 1 + sw : c.beat, Math.min(c.length - 0.2, 1.2), 0.48]);
          if (way.inside && c.length >= 3) hits.push([c.beat + 1 + sw, 0.5, 0.44]);
        }
        hits.sort((a, b) => a[0] - b[0]);
      }
      let pushes = false;
      // How much of the room to the next hit a chord holds.
      const share = solo ? 0.82 : 0.9;
      for (const [h, [beat, length, velocity]] of hits.entries()) {
        if (state.pushedIn && beat < 0.5) continue;
        const ahead = beat > barLength - 0.8 && changes;
        const c = ahead ? nextChord! : chordAt(bar, beat);
        if (!c) continue;
        // Voiced toward the chord after it, clear of the bass under it (the next bar's root, for a push).
        const context: VoicingContext = ahead ? { next: chordAfter(music, i + 1, 0, 2, 0.01), bass: nearest(c.chord.bass, options.bassHome) } : { next: chordAfter(music, i, beat, 2, 0.01), bass: bassAt(beat) };
        const last = state.piano;
        const voiced = voiceChord(c.chord, last, range, context);
        const repeat = !!last && voiced.join() === last.join();
        state.piano = moveOn(voiced, last, repeat && (run >= 3 || (!straight && run >= 2 && random() < 0.35)), (from) => voiceChord(c.chord, from, range, context));
        run = last && state.piano.join() === last.join() ? run + 1 : 1;
        const until = ahead ? barLength + 2 : (bar.chords.find((x) => x.beat > beat + 0.01)?.beat ?? (changes ? (pushes ? barLength - 0.5 : barLength) : barLength + 0.5));
        const gap = (ahead ? barLength + 1.5 : (hits[h + 1]?.[0] ?? barLength + 0.25)) - beat;
        const duration = Math.max(0.25, Math.min(holdLength(length, gap, share), until - beat - 0.05));
        const notes = state.piano;
        events.push({ track: "piano", time: place(t + beat, "piano"), duration, velocity: human((velocity + (beat % 1 ? 0.03 : 0)) * lift, 0.1), notes, ...pianoTouch(notes, random), ...(duration < 1.2 ? { release: DAMPER } : {}) });
        if (ahead) pushes = true;
      }
      state.pushedIn = pushes;
    };
  };
}
