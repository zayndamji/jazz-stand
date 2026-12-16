import { useEffect, useRef, useState } from "react";
import type { OpenSheetMusicDisplay } from "opensheetmusicdisplay";
import { staffXml } from "./staffXml";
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

/**
 * One bar on a treble or bass staff, drawn by the lead sheet's notation code: whole notes one after another or
 * stacked, after a key signature. A bar of many notes (a scale) gets a wider staff.
 */
export function Staff({ spec }: { spec: StaffSpec }) {
  const host = useRef<HTMLDivElement>(null);
  const osmd = useRef<OpenSheetMusicDisplay | null>(null);
  const [failed, setFailed] = useState(false);
  const { notes, together, clef, fifths } = spec;
  const key = staffXml(notes, together, clef, fifths);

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
        await osmd.current.load(key);
        if (cancelled) return;
        osmd.current.Zoom = 1.6;
        osmd.current.render();
      } catch (e) {
        console.error(e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  const wide = !together && notes.length > 3;
  return (
    <div className={wide ? "staff wide" : "staff"} role="img" aria-label={failed ? undefined : describe(spec)}>
      <div ref={host} aria-hidden="true" />
      {failed && <p className="staff-text">{describe(spec)}</p>}
    </div>
  );
}
