/**
 * The Learn topics by id and name, for the hub's list and the router: kept apart from the questions (`topics.ts`), so
 * the library and hub don't load them. `TOPICS` there takes each topic's name from here, in this order.
 */
export const TOPIC_LIST = [
  { id: "intervals", name: "Intervals", group: "Intervals and chords" },
  { id: "triads", name: "Triads", group: "Intervals and chords" },
  { id: "sevenths", name: "Seventh chords", group: "Intervals and chords" },
  { id: "inversions", name: "Inversions", group: "Intervals and chords" },
  { id: "extensions", name: "Extended chords", group: "Intervals and chords" },
  { id: "scales", name: "Scales", group: "Scales and keys" },
  { id: "keys", name: "Key signatures", group: "Scales and keys" },
  { id: "degrees", name: "Scale degrees", group: "Scales and keys" },
  { id: "numerals", name: "Roman numerals", group: "Harmony" },
  { id: "progressions", name: "Progressions", group: "Harmony" },
  { id: "blues", name: "Blues", group: "Harmony" },
  { id: "notes", name: "Note reading", group: "Reading and rhythm" },
  { id: "rhythm", name: "Meter and rhythm", group: "Reading and rhythm" },
  { id: "dictation", name: "Melodic dictation", group: "Reading and rhythm" },
] as const;

/** The hub's groups of topics, in order, each with its topics. */
export const topicGroups = () => {
  const groups: { title: string; topics: (typeof TOPIC_LIST)[number][] }[] = [];
  for (const t of TOPIC_LIST) {
    const g = groups.find((x) => x.title === t.group);
    if (g) g.topics.push(t);
    else groups.push({ title: t.group, topics: [t] });
  }
  return groups;
};

export type TopicId = (typeof TOPIC_LIST)[number]["id"];

export const topicName = (id: string) => TOPIC_LIST.find((t) => t.id === id)?.name;
