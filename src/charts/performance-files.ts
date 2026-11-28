/** Every performance file read eagerly, by tune folder, for the chart checks (the site loads them lazily: performances.ts). */
const files = import.meta.glob<unknown>(["../../tunes/*/performance.json", "../../examples/*/performance.json"], { eager: true, import: "default" });

export default Object.fromEntries(Object.entries(files).map(([path, perf]) => [path.split("/").at(-2)!, perf])) as Record<string, unknown>;
