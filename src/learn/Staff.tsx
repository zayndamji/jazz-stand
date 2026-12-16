import { useEffect, useRef, useState } from "react";
import type { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { rhythmXml, staffXml } from "./staffXml";
import { noteText, signatureText } from "./theory";
import type { StaffSpec } from "./topics";

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** What the staff shows, for screen readers. */
function describe({ notes, together, clef, fifths }: StaffSpec) {
  const parts = [`${clef === "treble" ? "Treble" : "Bass"} clef`];
  if (fifths) parts.push(signatureText(fifths).toLowerCase());
  if (notes.length) parts.push(notes.map(noteText).join(together ? " and " : ", then "));
  return parts.join(": ");
}

const VALUE_WORDS: Record<number, string> = { 1: "sixteenth", 2: "eighth", 3: "dotted eighth", 4: "quarter", 6: "dotted quarter", 8: "half", 12: "dotted half", 16: "whole", 24: "dotted whole" };
/** A rhythm read out: "quarter, eighth, eighth, half rest". */
export const rhythmWords = (r: NonNullable<StaffSpec["rhythm"]>) => r.events.map((e) => `${VALUE_WORDS[e.length]}${e.rest ? " rest" : ""}`).join(", ");

/**
 * One bar on a treble or bass staff, drawn by the lead sheet's notation code: whole notes one after another or
 * stacked, after a key signature. A bar of many notes (a scale) gets a wider staff.
 */
export function Staff({ spec, small = false }: { spec: StaffSpec; small?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const osmd = useRef<OpenSheetMusicDisplay | null>(null);
  const [failed, setFailed] = useState(false);
  const { notes, together, clef, fifths } = spec;
  const key = spec.rhythm ? rhythmXml(spec.rhythm) : staffXml(notes, together, clef, fifths);

  useEffect(() => {
    let cancelled = false;
    const el = host.current;
    if (!el) return;
    (async () => {
      try {
        if (!osmd.current) {
          const { OpenSheetMusicDisplay } = await import("opensheetmusicdisplay");
          if (cancelled) return;
          const o = new OpenSheetMusicDisplay(el, {
            backend: "svg",
            autoResize: false,
            drawTitle: false,
            drawSubtitle: false,
            drawComposer: false,
            drawLyricist: false,
            drawPartNames: false,
            drawMeasureNumbers: false,
            drawTimeSignatures: false,
            drawingParameters: "compact",
            defaultFontFamily: FONT,
          });
          const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim() || "#1a1a1a";
          o.setOptions({ defaultColorMusic: ink });
          o.EngravingRules.PageLeftMargin = 0.5;
          o.EngravingRules.PageRightMargin = 0.5;
          o.EngravingRules.PageTopMargin = 0;
          o.EngravingRules.PageBottomMargin = 0;
          osmd.current = o;
        }
        // A rhythm shows its time signature; a bar of whole notes doesn't have one.
        osmd.current.EngravingRules.RenderTimeSignatures = !!spec.rhythm;
        await osmd.current.load(key);
        if (cancelled) return;
        osmd.current.Zoom = small ? 1 : 1.6;
        osmd.current.render();
      } catch (e) {
        console.error(e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, small]);

  const wide = !small && (spec.rhythm ? spec.rhythm.events.length > 4 : !together && notes.length > 3);
  const label = spec.rhythm ? `${spec.rhythm.beats}/${spec.rhythm.beatType}: ${rhythmWords(spec.rhythm)}` : describe(spec);
  return (
    <div className={`staff${wide ? " wide" : ""}${small ? " small" : ""}`} role="img" aria-label={failed ? undefined : label}>
      <div ref={host} aria-hidden="true" />
      {failed && <p className="staff-text">{label}</p>}
    </div>
  );
}
