import type { ReactNode } from "react";

export type Section = "play" | "learn";

/**
 * The site's two sections, Play (the library and tune pages) and Learn (the hub and learn pages), as two plain links
 * at the top right of every page. On a tune they lead to the same tune in the other section.
 */
export function SectionNav({ section, play, learn }: { section: Section; play: string; learn: string }) {
  return (
    <nav className="section-nav" aria-label="Section">
      <a href={play} aria-current={section === "play" ? "page" : undefined}>
        Play
      </a>
      <a href={learn} aria-current={section === "learn" ? "page" : undefined}>
        Learn
      </a>
    </nav>
  );
}

/** The header's top row: the back link (if any) at the left, the section links at the right, in the same place on every page. */
export function TopRow({ back, children }: { back?: ReactNode; children: ReactNode }) {
  return (
    <div className="top-row">
      {back ?? <span />}
      {children}
    </div>
  );
}
