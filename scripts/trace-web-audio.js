// Traces every Web Audio call the page makes, below Tone.js and standardized-audio-context: node creation, source
// start/stop, buffers, every AudioParam automation call (and value set), connect and disconnect, each with the
// context's audio clock (currentTime) at the call. One log per context, so a real-time take and an offline render of
// the same schedule can be compared as text (local/measure/fast-check-2026-11-29/compare_traces.py).
// Eval it in the page (dev server) before what you want to trace; eval again to clear the logs.
// window.__waTrace.save(tune, prefix) posts each context's log to tunes/<tune>/analysis/<prefix>-<ctx>.json.
// Entry: [op, node, detail, ...numbers, currentTime]. Nodes are numbered in the order first seen (per page, across
// contexts); `nodes` in the saved file gives each one's type and context.
(() => {
  if (window.__waTrace) {
    window.__waTrace.reset();
    return "trace reset";
  }
  const nodeIds = new WeakMap();
  const nodes = [];
  const paramOwner = new WeakMap();
  const ctxIds = new WeakMap();
  const contexts = [];
  const logs = new Map();
  const PARAMS = ["gain", "frequency", "detune", "Q", "playbackRate", "offset", "pan", "threshold", "knee", "ratio", "attack", "release", "delayTime"];
  const ctxId = (c) => {
    if (!c) return -1;
    let i = ctxIds.get(c);
    if (i === undefined) {
      i = contexts.length;
      ctxIds.set(c, i);
      contexts.push({ id: i, offline: c instanceof OfflineAudioContext, sampleRate: c.sampleRate, length: c.length ?? null });
    }
    return i;
  };
  const nodeId = (n) => {
    let i = nodeIds.get(n);
    if (i === undefined) {
      i = nodes.length;
      nodeIds.set(n, i);
      nodes.push([n.constructor.name, ctxId(n.context)]);
      for (const k of PARAMS) {
        let p;
        try {
          p = n[k];
        } catch {
          continue;
        }
        if (p instanceof AudioParam) paramOwner.set(p, [i, k, n.context]);
      }
    }
    return i;
  };
  const push = (c, entry) => {
    const id = ctxId(c);
    let log = logs.get(id);
    if (!log) logs.set(id, (log = []));
    log.push(entry);
  };
  const wrap = (proto, key, make) => {
    const d = Object.getOwnPropertyDescriptor(proto, key);
    if (!d) return;
    if (d.value) Object.defineProperty(proto, key, { ...d, value: make(d.value) });
  };

  // Node creation, through the context's factory methods (Tone and standardized-audio-context use them).
  for (const proto of [BaseAudioContext.prototype, AudioContext.prototype]) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (!key.startsWith("create") || key === "createBuffer" || key === "createPeriodicWave") continue;
      wrap(proto, key, (fn) =>
        function (...args) {
          const node = fn.apply(this, args);
          if (node instanceof AudioNode) push(this, ["create", nodeId(node), node.constructor.name, this.currentTime]);
          return node;
        },
      );
    }
  }
  // AudioParam automation.
  for (const key of ["setValueAtTime", "linearRampToValueAtTime", "exponentialRampToValueAtTime", "setTargetAtTime", "cancelScheduledValues", "cancelAndHoldAtTime", "setValueCurveAtTime"]) {
    wrap(AudioParam.prototype, key, (fn) =>
      function (...args) {
        const owner = paramOwner.get(this);
        const c = owner?.[2];
        const nums = args.map((a) => (typeof a === "number" ? a : a?.length !== undefined ? `curve${a.length}` : a));
        push(c, [key, owner ? owner[0] : -1, owner ? owner[1] : "?", ...nums, c ? c.currentTime : null]);
        return fn.apply(this, args);
      },
    );
  }
  const value = Object.getOwnPropertyDescriptor(AudioParam.prototype, "value");
  Object.defineProperty(AudioParam.prototype, "value", {
    ...value,
    set(v) {
      const owner = paramOwner.get(this);
      const c = owner?.[2];
      push(c, ["value=", owner ? owner[0] : -1, owner ? owner[1] : "?", v, c ? c.currentTime : null]);
      value.set.call(this, v);
    },
  });
  // Sources.
  for (const proto of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
    for (const key of ["start", "stop"]) {
      wrap(proto, key, (fn) =>
        function (...args) {
          push(this.context, [key, nodeId(this), this.constructor.name, ...args, this.context.currentTime]);
          return fn.apply(this, args);
        },
      );
    }
  }
  for (const proto of [AudioBufferSourceNode.prototype, ConvolverNode.prototype]) {
    const d = Object.getOwnPropertyDescriptor(proto, "buffer");
    Object.defineProperty(proto, "buffer", {
      ...d,
      set(b) {
        push(this.context, ["buffer", nodeId(this), this.constructor.name, b ? b.length : 0, b ? b.numberOfChannels : 0, this.context.currentTime]);
        d.set.call(this, b);
      },
    });
  }
  // The graph.
  const target = (t) => {
    if (t instanceof AudioParam) {
      const o = paramOwner.get(t);
      return o ? `${o[0]}.${o[1]}` : "param?";
    }
    return t instanceof AudioNode ? String(nodeId(t)) : "";
  };
  wrap(AudioNode.prototype, "connect", (fn) =>
    function (...args) {
      push(this.context, ["connect", nodeId(this), target(args[0]), args[1] ?? 0, args[2] ?? 0, this.context.currentTime]);
      return fn.apply(this, args);
    },
  );
  wrap(AudioNode.prototype, "disconnect", (fn) =>
    function (...args) {
      push(this.context, ["disconnect", nodeId(this), target(args[0]), this.context.currentTime]);
      return fn.apply(this, args);
    },
  );

  window.__waTrace = {
    contexts,
    nodes,
    logs,
    reset() {
      logs.clear();
    },
    summary() {
      return contexts.map((c) => ({ ...c, entries: logs.get(c.id)?.length ?? 0 }));
    },
    /** Post each context's log (with the node table) as JSON; returns the saved paths. */
    async save(tune, prefix = "trace") {
      const saved = [];
      for (const [id, log] of logs) {
        const used = {};
        for (const e of log) if (typeof e[1] === "number" && e[1] >= 0) used[e[1]] = nodes[e[1]];
        const body = JSON.stringify({ context: contexts[id] ?? { id }, nodes: used, entries: log });
        const r = await fetch(`/__recording?tune=${tune}&name=${prefix}-${id < 0 ? "unknown" : id}.json`, { method: "POST", body });
        saved.push(await r.text());
      }
      return saved;
    },
  };
  return "tracing";
})();
