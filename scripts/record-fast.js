// The fast take: renders what the tune page plays offline (src/audio/offline.ts), much faster than real time, and
// saves the same files as scripts/record-site.js: tunes/<id>/analysis/<name>.webm (Opus, encoded by ffmpeg in the
// dev server) and <name>.json with the same fields, so analyze-profile, analyze-timeline, balance and local/measure
// read it unchanged. Returns the analyzer command.
// The take is the schedule the page last played (press Play once; it may be stopped again), from its first beat
// (the count-in) to the end of the song, with the page's tempo, mix and metronome. In the .json, `recordedFromBeat`
// and `lookAhead` are 0: the file starts on beat 0, so `bar1` is exact.
// Settings: window.RECORD_NAME (file name, default site-<style>), RECORD_SECONDS (default the whole song; required
// for a loop or "until stopped"), RECORD_SEED (seed for the drums and room, Player.seed; default the page player's,
// else unseeded), RECORD_FORMAT ("webm", or "flac"/"wav" for a lossless file under the same name).
// Everything it needs from the page is read before its first await, so the page can move on to another tune while
// the take renders (local/measure/fast-driver.js renders several at once).
// From a browser tool: eval(await (await fetch("/scripts/record-fast.js")).text()).
// Needs `npm run dev` (window.__jazzStand and the /__recording endpoint from scripts/save-recordings.mjs).
(async () => {
  const hook = window.__jazzStand;
  if (!hook?.player?.schedule) return "Press Play on a tune page under npm run dev first (it can be stopped again).";
  const { Tone, player } = hook;
  const tune = location.pathname.match(/\/(?:tune|solo)\/([a-z0-9-]+)/)?.[1];
  if (!tune) return "Open a tune page first.";
  const schedule = player.schedule;
  const settings = player.settings();
  const bpm = settings.tempo;
  const seed = window.RECORD_SEED ?? player.seed ?? null;
  const format = window.RECORD_FORMAT ?? "webm";
  const style = schedule.mix && document.querySelector(".meta span")?.textContent?.toLowerCase().replace(/[^a-z]+/g, "-");
  const name = window.RECORD_NAME ?? `site-${style || "band"}`;
  const sheet = window.__jazzStandSheet ?? {};
  const requested = window.RECORD_SECONDS;
  const samples = player.files();

  const t0 = performance.now();
  const { renderOffline, interleave, songSeconds } = await import("/src/audio/offline.ts");
  const seconds = requested ?? songSeconds(schedule, bpm);
  if (seconds === null) return "This schedule loops: set window.RECORD_SECONDS.";
  const render = await renderOffline(schedule, { settings, samples: await samples, tenor: await player.tenorFile(), seed, seconds });
  const pcm = interleave(render.buffer, render.start, seconds);
  const rate = render.buffer.sampleRate;
  const post = (file, body, query = "") => fetch(`/__recording?tune=${tune}&name=${file}${query}`, { method: "POST", body }).then(async (r) => (r.ok ? r.text() : Promise.reject(new Error(await r.text()))));
  const saved = await post(`${name}.${format}`, pcm, `&pcm=f32le&rate=${rate}&channels=${render.buffer.numberOfChannels}`);
  const wall = (performance.now() - t0) / 1000;

  const formStarts = schedule.bars.filter((b) => b.ref?.part === "form" && b.ref.section === 0 && b.ref.bar === 0).map((b) => b.startBeat);
  const formBars = new Set(schedule.bars.filter((b) => b.ref?.part === "form").map((b) => `${b.ref.section}.${b.ref.bar}`)).size;
  // The file starts on the Transport's beat 0, and nothing before the final bar slows, so bar 1 is exact.
  const bar1 = ((formStarts[0] ?? 0) * 60) / bpm;
  const beats = schedule.beatsPerBar;
  // Where each printed lead-sheet bar starts in the schedule's beats (its first time), as record-site.js writes it.
  const barStarts = {};
  for (const b of schedule.bars) {
    const n = b.ref && sheet[`${b.ref.part}.${b.ref.section}.${b.ref.bar}`];
    if (n != null && barStarts[n] === undefined) barStarts[n] = b.startBeat;
  }
  const info = {
    tune, bpm, bar1: Number(bar1.toFixed(3)), formBars, seconds: Number(seconds.toFixed(3)), recordedFromBeat: 0, lookAhead: 0, barStarts,
    ...(beats !== 4 && { beatsPerBar: beats }),
    offline: true, seed, sampleRate: rate,
  };
  await post(`${name}.json`, JSON.stringify(info, null, 1));
  if (Tone.getContext().isOffline) throw new Error("the page's audio context was not given back");
  return {
    saved, ...info, wallSeconds: Number(wall.toFixed(2)), renderSeconds: Number((render.clockSeconds + render.renderSeconds).toFixed(2)),
    timesRealTime: Number((seconds / wall).toFixed(1)),
    analyze: `scripts/musictoolkit analyze-profile ${saved} --bpm ${bpm} --bar1 ${info.bar1} --form ${formBars}${beats !== 4 ? ` --beats ${beats}` : ""}`,
  };
})();
