/**
 * The Learn topics by id and name, for the hub's list and the router: kept apart from the questions (`topics.ts`), so
 * the library and hub don't load them. `TOPICS` there takes each topic's name from here, in this order.
 */
export const TOPIC_LIST = [
  { id: "intervals", name: "Intervals" },
  { id: "triads", name: "Triads" },
  { id: "sevenths", name: "Seventh chords" },
  { id: "inversions", name: "Inversions" },
  { id: "scales", name: "Scales" },
  { id: "keys", name: "Key signatures" },
  { id: "degrees", name: "Scale degrees" },
  { id: "numerals", name: "Roman numerals" },
  { id: "progressions", name: "Progressions" },
  { id: "notes", name: "Note reading" },
  { id: "rhythm", name: "Meter and rhythm" },
  { id: "dictation", name: "Melodic dictation" },
] as const;

export type TopicId = (typeof TOPIC_LIST)[number]["id"];

export const topicName = (id: string) => TOPIC_LIST.find((t) => t.id === id)?.name;
