// Checks that the fast recorder (scripts/record-fast.js, src/audio/offline.ts) gives the same take as the real-time
// one (scripts/record-site.js). Run in a tune page under npm run dev, with the Browser pane shown, after one real
// click on Play (the page needs it to start audio; stop it again). It plays the page's schedule from the top in real
// time with a seed, and meanwhile
// - traces every call into the instruments (sampler notes, drum hits, clicks) and every buffer source Tone starts,
// - captures the band losslessly before the Mute button (an AudioWorklet, with the frame each block starts on),
// - records it with record-site.js as `<name>-realtime` (MediaRecorder, Opus),
// then renders the same schedule offline, with the same seed and the Transport started at the same context time, and
// compares (a) the traces and (b) the samples, frame for frame. Last it saves the lossless capture as `<name>-capture`
// and the offline render as `<name>-offline` (both Opus by the same ffmpeg, so equal audio gives equal files), and a
// fast take as `<name>-fast` (record-fast.js), for scripts/compare_takes.py.
// Settings: window.CHECK_NAME (default "check"), CHECK_SEED (default 1), CHECK_SECONDS (default the whole song),
// CHECK_LOOKAHEAD (Tone's lookahead in seconds while it plays, default 0.5: a busy or hidden page hands notes to the
// audio clock late with the page's 0.1, and they then sound late; the lookahead changes when Tone hands notes over,
// not when they sound, so the take is the same).
// It runs as long as the song, so from a browser tool start it and read the result later:
//   eval(await (await fetch("/scripts/check-fast-recording.js")).text()); then window.__check (null until done).
window.__check = null;
window.__checkStatus = "starting";
(async () => {
  const hook = window.__jazzStand;
  if (!hook?.player?.schedule) return "Press Play once on a tune page under npm run dev first (stop it again).";
  const { Tone, preMute, player } = hook;
  const tune = location.pathname.match(/\/(?:tune|solo)\/([a-z0-9-]+)/)?.[1];
  const NAME = window.CHECK_NAME ?? "check";
  const SEED = window.CHECK_SEED ?? 1;
  const { renderOffline, songSeconds, interleave } = await import("/src/audio/offline.ts");
  const schedule = player.schedule;
  const settings = player.settings();
  const seconds = window.CHECK_SECONDS ?? songSeconds(schedule, settings.tempo);
  if (seconds === null) return "This schedule loops: set window.CHECK_SECONDS.";
  const page = Tone.getContext();
  const rate = page.sampleRate;
  const post = (file, body, query = "") => fetch(`/__recording?tune=${tune}&name=${file}${query}`, { method: "POST", body }).then(async (r) => (r.ok ? r.text() : Promise.reject(new Error(await r.text()))));
  const status = (s) => (window.__checkStatus = s);

  // (a) What each player hands its instruments, with times from the Transport's start.
  const INSTRUMENTS = ["piano", "bass", "guitar", "melody", "left", "guide"];
  const traces = new Map();
  let startAt = null;
  // Wrapped methods, taken off again at the end.
  const wrapped = [];
  const wrap = (obj, key, make) => {
    const call = obj[key].bind(obj);
    obj[key] = make(call);
    wrapped.push([obj, key]);
  };
  const traced = (p, context, start) => {
    const log = [];
    traces.set(context, log);
    const t = (time) => time - start();
    for (const name of INSTRUMENTS) {
      wrap(p.voices.samplers[name], "triggerAttackRelease", (call) => (midi, duration, time, velocity, release, gain) => {
        log.push([name, t(time), midi, duration, velocity, release ?? null, gain ?? null]);
        return call(midi, duration, time, velocity, release, gain);
      });
    }
    wrap(p.voices.drums, "play", (play) => (sound, time, velocity, gain, until) => {
      log.push(["drums", t(time), sound, velocity, gain ?? null, until === undefined ? null : t(until)]);
      return play(sound, time, velocity, gain, until);
    });
  };
  // The clicks, on the Click class (each click plays in Tone's current context: the page's, or the render's).
  const { Click } = await import("/src/audio/player.ts");
  const clickProto = Click.prototype;
  const clickCall = clickProto.triggerAttackRelease;
  clickProto.triggerAttackRelease = function (note, duration, time, velocity) {
    const log = traces.get(Tone.getContext());
    const s = log === traces.get(page) ? startAt : log?.start;
    if (log && s !== null && s !== undefined) log.push(["click", time - s, note, duration, velocity]);
    return clickCall.call(this, note, duration, time, velocity);
  };
  // Every buffer source Tone starts (which sample region, rate, level), in either context.
  // Sources the real-time take started after their time had passed on the audio clock (its main thread was late by
  // more than Tone's lookahead): they sound late there, so the audio differs from the render around them.
  const late = [];
  // How far ahead of the audio clock the real-time take handed each source over: [seconds into the take, margin].
  const margins = [];
  const lateOffline = [];
  const proto = Tone.ToneBufferSource.prototype;
  const startSource = proto.start;
  proto.start = function (time, offset, duration, gain) {
    const log = traces.get(this.context);
    // An offline source started for a time its render has already passed (it starts late there).
    if (this.context !== page && this.context.isOffline && time < this.context.rawContext.currentTime) lateOffline.push(Number((time - startAt).toFixed(4)));
    if (this.context === page && startAt !== null) {
      if (time < page.rawContext.currentTime) late.push(Number((time - startAt).toFixed(3)));
      margins.push([time - startAt, time - page.rawContext.currentTime]);
    }
    const s = log === traces.get(page) ? startAt : log?.start;
    log?.push(["source", time - s, this.buffer.duration, offset ?? 0, duration ?? null, gain ?? 1, this.playbackRate.value, this.fadeOut]);
    return startSource.call(this, time, offset, duration, gain);
  };

  let lookAhead = null;
  try {
    // The real-time take, from the top, seeded.
    const transport = Tone.getTransport();
    const startTransport = transport.start;
    transport.start = function (time, offset) {
      startAt = this.toSeconds(time);
      // CHECK_START_FRAC: start on this fraction of a frame (0 to 1), so two real-time takes line up sample for sample.
      if (window.CHECK_START_FRAC !== undefined) startAt = (Math.ceil(startAt * rate) + window.CHECK_START_FRAC) / rate;
      return startTransport.call(this, startAt, offset);
    };
    player.seed = SEED;
    lookAhead = page.lookAhead;
    page.lookAhead = window.CHECK_LOOKAHEAD ?? 0.5;
    traced(player, page, () => startAt);
    // A lossless capture: blocks of the band before Mute, with the frame each starts on.
    const worklet = `registerProcessor("jazz-capture", class extends AudioWorkletProcessor {
      constructor() { super(); this.on = true; this.port.onmessage = () => { this.on = false; if (this.buf.length) this.flush(); }; this.buf = []; this.first = null; this.next = null; this.stale = 0; }
      process(inputs) {
        const input = inputs[0];
        if (!this.on) return false;
        const l = input[0] ?? new Float32Array(128), r = input[1] ?? l;
        // Where the block goes: Chrome's currentFrame, except that it can read a quantum stale while the page changes
        // the graph (it is updated only when the audio thread gets the graph lock), which put a block on top of the
        // last one: a block never goes before the end of the one before. A real skip (process not called) stays a gap.
        let at = currentFrame;
        if (this.next !== null && at < this.next) {
          at = this.next;
          this.stale++;
        }
        if (this.next !== null && at > this.next && this.buf.length) this.flush();
        if (this.first === null) this.first = at;
        this.next = at + 128;
        this.buf.push(l.slice(), r.slice());
        if (this.buf.length >= 128) this.flush();
        return true;
      }
      flush() { this.port.postMessage({ first: this.first, blocks: this.buf, stale: this.stale }); this.buf = []; this.first = null; }
    });`;
    await page.addAudioWorkletModule(URL.createObjectURL(new Blob([worklet], { type: "text/javascript" })));
    const capture = page.createAudioWorkletNode("jazz-capture", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: "explicit" });
    const chunks = [];
    capture.port.onmessage = (e) => chunks.push(e.data);
    preMute.connect(capture);
    status("playing in real time");
    player.play(schedule);
    transport.start = startTransport;
    const RECORD = await (await fetch("/scripts/record-site.js")).text();
    // record-site.js reads where the Transport is when it starts: only once it has started (its memory says why).
    while (page.rawContext.currentTime < startAt + 0.3) await new Promise((r) => setTimeout(r, 20));
    window.RECORD_NAME = `${NAME}-realtime`;
    window.RECORD_SECONDS = Math.ceil(seconds);
    const realtime = eval(RECORD);
    const end = startAt + seconds + 0.3;
    while (page.rawContext.currentTime < end) await new Promise((r) => setTimeout(r, 200));
    capture.port.postMessage("stop");
    await new Promise((r) => setTimeout(r, 300));
    preMute.disconnect(capture);
    status("recording the real-time take's file");
    const realtimeTake = await realtime;
    // The rest of the song isn't needed (and would play under the offline render).
    if (player.playing) player.stop();

    // The capture as one stereo signal from frame 0 of the context (zeros where it hadn't begun).
    const lastFrame = Math.max(...chunks.map((c) => c.first + (c.blocks.length / 2) * 128));
    const captured = [new Float32Array(lastFrame), new Float32Array(lastFrame)];
    const gaps = [];
    let expected = chunks[0].first;
    for (const c of chunks) {
      if (c.first !== expected) gaps.push({ second: Number(((expected / rate) - startAt).toFixed(3)), frames: c.first - expected });
      for (let b = 0; b < c.blocks.length / 2; b++) {
        captured[0].set(c.blocks[2 * b], c.first + b * 128);
        captured[1].set(c.blocks[2 * b + 1], c.first + b * 128);
      }
      expected = c.first + (c.blocks.length / 2) * 128;
    }

    // The offline render of the same schedule, started at the same context time.
    status("rendering offline");
    const t0 = performance.now();
    const render = await renderOffline(schedule, {
      settings,
      samples: await player.files(),
      seed: SEED,
      seconds,
      startTime: startAt,
      onPlayer: (p) => {
        traced(p, Tone.getContext(), () => startAt);
        traces.get(Tone.getContext()).start = startAt;
      },
    });
    const wall = (performance.now() - t0) / 1000;
    // What starts inside the take (the real-time band played on while its file was saved).
    const inTake = (log) => log.filter((e) => e[1] < seconds);
    const offlineTrace = inTake([...traces.entries()].find(([c]) => c !== page)[1]);
    const realtimeTrace = inTake(traces.get(page));

    if (window.CHECK_KEEP) window.__checkData = { captured, render, startAt, rate, realtimeTrace, offlineTrace, margins };
    // (a) The traces, entry by entry.
    const same = (a, b) => a.length === b.length && a.every((x, i) => (typeof x === "number" ? Math.abs(x - b[i]) <= 1e-9 : x === b[i]));
    let mismatches = 0;
    let firstMismatch = null;
    let maxTime = 0;
    const n = Math.min(realtimeTrace.length, offlineTrace.length);
    for (let i = 0; i < n; i++) {
      const a = realtimeTrace[i];
      const b = offlineTrace[i];
      if (!same(a, b)) {
        mismatches++;
        firstMismatch ??= { index: i, realtime: a, offline: b };
      }
      a.forEach((x, k) => typeof x === "number" && typeof b[k] === "number" && (maxTime = Math.max(maxTime, Math.abs(x - b[k]))));
    }
    const kinds = {};
    for (const e of realtimeTrace) kinds[e[0]] = (kinds[e[0]] ?? 0) + 1;

    // (b) The samples, frame for frame, over the take (from the Transport's start).
    const from = Math.floor(startAt * rate);
    const to = Math.min(captured[0].length, render.buffer.length, Math.floor((startAt + seconds) * rate));
    let maxDiff = 0;
    let diffEnergy = 0;
    let energy = 0;
    let differing = 0;
    let firstDiff = null;
    const perSecond = [];
    const perTenth = [];
    for (let c = 0; c < 2; c++) {
      const rt = captured[c];
      const off = render.buffer.getChannelData(c);
      for (let i = from; i < to; i++) {
        const d = Math.abs(rt[i] - off[i]);
        if (d > 0) {
          differing++;
          firstDiff ??= { frame: i, second: (i - from) / rate, realtime: rt[i], offline: off[i] };
        }
        maxDiff = Math.max(maxDiff, d);
        diffEnergy += d * d;
        energy += rt[i] * rt[i];
        const s = Math.floor((i - from) / rate);
        perSecond[s] = Math.max(perSecond[s] ?? 0, d);
        const s10 = Math.floor((10 * (i - from)) / rate);
        perTenth[s10] = Math.max(perTenth[s10] ?? 0, d);
      }
    }
    const db = (x) => (x > 0 ? Number((20 * Math.log10(x)).toFixed(1)) : -Infinity);
    const audio = {
      frames: to - from,
      captureGaps: gaps,
      // Blocks where Chrome's currentFrame disagreed with the capture's own count (read stale; placed by the count).
      staleFrameReadings: chunks.at(-1)?.stale ?? 0,
      identicalFrames: differing === 0,
      differingSamples: differing,
      maxDiff,
      maxDiffDb: db(maxDiff),
      residualDb: energy ? db(Math.sqrt(diffEnergy / energy)) : null,
      firstDiff,
      lateInRealTime: { sources: late.length, seconds: [...new Set(late.map(Math.floor))] },
      secondsDiffering: perSecond.map((d, s) => [s, db(d)]).filter(([, d]) => d > -Infinity),
      tenthsDiffering: perTenth.map((d, s) => [s / 10, db(d)]).filter(([, d]) => d > -Infinity).slice(0, 40),
    };

    // (c) The fast take as record-fast.js renders it, from its own start (`defaultStart`: about 1 s, on the frame of a
    // quantum a Play starts on), against the capture, lined up by the Transport's start: a whole number of quanta
    // apart, so equal audio is equal frame for frame.
    status("rendering the fast take");
    const fastRender = await renderOffline(schedule, { settings, samples: await player.files(), seed: SEED, seconds });
    const fastFrom = Math.round(fastRender.start * rate);
    const wholeFrames = Math.abs(startAt * rate - Math.round(startAt * rate)) < 1e-6 && Math.abs(fastRender.start * rate - fastFrom) < 1e-6;
    const fastPerSecond = [];
    let fastMax = 0;
    for (let c = 0; c < 2; c++) {
      const fast = fastRender.buffer.getChannelData(c);
      for (let i = 0; i < to - from && fastFrom + i < fast.length; i++) {
        const d = Math.abs(captured[c][from + i] - fast[fastFrom + i]);
        const s = Math.floor(i / rate);
        fastPerSecond[s] = Math.max(fastPerSecond[s] ?? 0, d);
        fastMax = Math.max(fastMax, d);
      }
    }
    audio.fastVsCapture = { wholeFrames, maxDiffDb: db(fastMax), secondsDiffering: fastPerSecond.map((d, s) => [s, db(d)]).filter(([, d]) => d > -Infinity) };

    // Files for compare_takes.py: the capture and the aligned render through the same encoder, and a fast take.
    status("saving files");
    const pcm = (channels) => {
      const out = new Float32Array((to - from) * 2);
      for (let i = from; i < to; i++) {
        out[(i - from) * 2] = channels[0][i];
        out[(i - from) * 2 + 1] = channels[1][i];
      }
      return out;
    };
    const query = `&pcm=f32le&rate=${rate}&channels=2`;
    const files = {
      capture: await post(`${NAME}-capture.webm`, pcm(captured), query),
      offline: await post(`${NAME}-offline.webm`, interleave(render.buffer, from / rate, (to - from) / rate), query),
    };
    const info = { tune, bpm: settings.tempo, bar1: Number((((schedule.bars.find((b) => b.ref?.part === "form" && b.ref.section === 0 && b.ref.bar === 0)?.startBeat ?? 0) * 60) / settings.tempo + (startAt - from / rate)).toFixed(4)), formBars: realtimeTake.formBars, recordedFromBeat: 0, lookAhead: startAt - from / rate, ...(schedule.beatsPerBar !== 4 && { beatsPerBar: schedule.beatsPerBar }) };
    for (const k of ["capture", "offline"]) await post(`${NAME}-${k}.json`, JSON.stringify(info, null, 1));
    window.RECORD_NAME = `${NAME}-fast`;
    window.RECORD_SEED = SEED;
    window.RECORD_SECONDS = undefined;
    const fast = await eval(await (await fetch("/scripts/record-fast.js")).text());
    window.RECORD_NAME = window.RECORD_SEED = undefined;

    return {
      tune,
      seed: SEED,
      seconds,
      startAt,
      events: { realtime: realtimeTrace.length, offline: offlineTrace.length, kinds, mismatches, firstMismatch, maxNumberDiff: maxTime, lateOffline: lateOffline.filter((t) => t < seconds) },
      audio,
      offlineSpeed: { wallSeconds: Number(wall.toFixed(2)), timesRealTime: Number((seconds / wall).toFixed(1)) },
      files: { ...files, realtime: realtimeTake.saved, fast: fast.saved },
      fast: { timesRealTime: fast.timesRealTime, wallSeconds: fast.wallSeconds, bar1: fast.bar1 },
      realtimeBar1: realtimeTake.bar1,
    };
  } finally {
    proto.start = startSource;
    if (lookAhead !== null) page.lookAhead = lookAhead;
    for (const [obj, key] of wrapped) delete obj[key];
    clickProto.triggerAttackRelease = clickCall;
    player.seed = null;
  }
})().then(
  (r) => ((window.__check = r), (window.__checkStatus = "done")),
  (e) => ((window.__check = { error: String(e), stack: e?.stack }), (window.__checkStatus = "failed")),
);
