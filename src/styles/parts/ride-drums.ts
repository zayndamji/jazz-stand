import { isFormEnd, marksSection } from "../context";
import { drumTalk } from "../feel";
import type { Part } from "../parts";
import { weighted } from "../shape";
import type { DrumSound } from "../types";

/** A ride stroke: the beat (a fraction for the swung and, `sw` added) and its velocity. */
export type RideStroke = [beat: number, velocity: number, swung?: boolean];
/** A fill stroke: when, which drum and how hard. */
export type FillStroke = [beat: number, sound: DrumSound, velocity: number];

export interface RideDrumsOptions {
  beats: number;
  /** The ride every bar; strokes marked swung sit on the swung and after their beat. */
  ride: RideStroke[];
  /** A stroke added in about half the bars when not straight (Take Five's skip after 5). */
  extra?: RideStroke;
  /** The hi-hat foot's beats. */
  pedal: number[];
  /** Fills as triplets: the form's end, a section end, and the beat each starts on. */
  fills: { form: { at: number; sounds: DrumSound[] }; section: { at: number; sounds: DrumSound[] }; small: number };
  /** Where the snare's comping figures may fall (beats before the swung and is added). */
  comp: { at: number; weight: number }[];
}

/**
 * A swung kit on the ride: the ride's pattern every bar (a little louder at the peak), the hi-hat foot, the kick
 * softly on 1, snare comping in spells (feel.ts `drumTalk`), triplet fills into sections and a longer one at the
 * end of the form, crashes on the form's top and now and then on a new section. Modelled on Take Five's drums.
 */
export function rideDrums(o: RideDrumsOptions): Part {
  return ({ kit, straight }) => {
    const { drum, random } = kit;
    const talk = drumTalk(random);
    return ({ bar, t, next, prev, i, plan, lift, solo, phraseEnd, sw }) => {
      const fill = !straight && marksSection(bar, next) && !next?.final;
      const bigFill = isFormEnd(bar, next) && !!next;
      const sectionFill = fill && !bigFill && random() < (solo ? 0.5 : 0.35);
      const smallFill = !straight && phraseEnd && random() < (solo ? 0.15 : 0.08);
      const trip = (from: number, sounds: DrumSound[]) => sounds.map((s, k): FillStroke => [from + k / 3, s, 0.24 + (k * 0.18) / sounds.length]);
      const theFill: FillStroke[] | null = bigFill
        ? trip(o.fills.form.at, o.fills.form.sounds)
        : sectionFill
          ? trip(o.fills.section.at, o.fills.section.sounds)
          : fill || smallFill
            ? [[o.fills.small + sw, "snare", 0.3]]
            : null;
      const rideEnd = theFill ? Math.min(...theFill.map(([at]) => at)) : o.beats;
      let crash = 0;
      if (prev && isFormEnd(prev, bar)) crash = 0.6;
      else if (!straight && prev && marksSection(prev, bar) && random() < 0.5) crash = 0.48;
      if (crash) drum(t, "crash", crash, 0.05);
      const ride: [number, number][] = o.ride.map(([at, v, swung]) => [at + (swung ? sw : 0), v]);
      if (o.extra && !straight && random() < 0.5) ride.push([o.extra[0] + (o.extra[2] ? sw : 0), o.extra[1]]);
      const level = (plan.role === "peak" ? 1.08 : solo ? 1 : 0.92) * lift;
      for (const [at, v] of ride) if (at < rideEnd - 0.01 && !(crash && at < 0.01)) drum(t + at, "ride", v * level, 0.2);
      for (const b of o.pedal) drum(t + b, "pedal", 0.46, 0.1);
      if (!crash) drum(t, "kick", (solo ? 0.24 : 0.2) * lift, 0.06);
      else drum(t, "kick", crash * 0.7);
      const figures = straight ? 0 : talk(bar.ref?.bar ?? i, 0.7 * plan.density * lift * lift);
      if (theFill) for (const [at, sound, v] of theFill) drum(t + at, sound, v * (0.9 + 0.2 * (lift - 0.9)));
      else
        for (let n = 0; n < figures; n++) {
          const at = weighted(o.comp.map((c) => ({ weight: c.weight, value: c.at + sw })), random);
          drum(t + at, "snare", 0.17 + random() * 0.06, 0.05);
        }
    };
  };
}
