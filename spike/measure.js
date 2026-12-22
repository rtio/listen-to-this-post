// Measuring page module for the "Listen to This Post" voice decision.
//
// measureVoice(key) loads sanotts-web from the local copy in ./assets/dist/,
// loads one voice from ./assets/voices/, synthesizes one fixed sentence, and
// returns a Row of facts. Nothing here talks to another host: assetBase and
// voiceBase are always passed, because the package defaults to remote hosts.
//
// The numbers are only a cold start when this is the first call in a fresh
// browser context. A second call on the same page finds the runtime scripts
// and the browser cache warm. spike/run.mjs uses one fresh context per voice.

export const VOICES = {
  heartnano: { language: 'en', label: 'heartnano (English, int8)' },
  'amy-nano': { language: 'en', label: 'amy-nano (English, nano)' },
  amy: { language: 'en', label: 'amy (English, full)' },
  portuguese: { language: 'pt-BR', label: 'portuguese (pt-BR, full)' },
  'portuguese-tiny': { language: 'pt-BR', label: 'portuguese-tiny (pt-BR, tiny)' },
};

export const SENTENCES = {
  en: 'The quick brown fox jumps over the lazy dog, and then it stops to rest near the quiet river bank at dusk.',
  'pt-BR': 'A rápida raposa marrom pula sobre o cão preguiçoso, e depois descansa perto da margem tranquila do rio ao anoitecer.',
};

const ASSET_BASE = new URL('assets/dist/', import.meta.url).href;
const VOICE_BASE = new URL('assets/', import.meta.url).href; // the package appends voices/<key>/

// Files that belong to the phonemizer (grapheme to phoneme) stage.
const G2P_PATTERN = /g2p|trellis_frontend|piper_front|phoneme-config/;

function fileName(url) {
  const path = new URL(url).pathname;
  const marker = path.indexOf('/assets/');
  return marker >= 0 ? path.slice(marker + '/assets/'.length) : path;
}

function toWavBase64(samples, sampleRate) {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

// Reports the largest gap between two ticks of a zero-delay timer loop. The
// loop cannot tick while the main thread is busy, so the gap is the block.
function startHeartbeat() {
  let last = performance.now();
  let max = 0;
  let stopped = false;
  (async () => {
    while (!stopped) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      const now = performance.now();
      max = Math.max(max, now - last);
      last = now;
    }
  })();
  return {
    stop() {
      stopped = true;
      // One last tick: a block that ends the window still counts.
      return Math.max(max, performance.now() - last);
    },
  };
}

// The browser reports a long task to the observer a little after it ends, and
// only once the page has had a frame. Wait for that, outside the timed windows.
async function settle(observer, into) {
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 100)));
  for (const entry of observer.takeRecords()) into.push({ start: entry.startTime, duration: entry.duration });
}

export async function measureVoice(key) {
  const meta = VOICES[key];
  if (!meta) throw new Error(`Unknown voice: ${key}`);
  const text = SENTENCES[meta.language];

  const longTasks = [];
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      longTasks.push({ start: entry.startTime, duration: entry.duration });
    }
  });
  observer.observe({ type: 'longtask', buffered: true });

  const row = {
    voice: key,
    language: meta.language,
    text,
    error: null,
  };
  const t0 = performance.now();
  const resourcesBefore = new Set(performance.getEntriesByType('resource').map((e) => e.name + '@' + e.startTime));
  let heartbeat = null;

  try {
    const { SanoTTS } = await import(new URL('assets/dist/index.js', import.meta.url).href);
    const tLoad0 = performance.now();
    const tts = await SanoTTS.load({ assetBase: ASSET_BASE });
    row.loadMs = performance.now() - tLoad0;

    const tVoice0 = performance.now();
    await tts.loadVoice(key, { voiceBase: VOICE_BASE });
    row.voiceMs = performance.now() - tVoice0;

    // Synthesis window: lazy runtime files (the Piper 1.8 phonemizer for the
    // nano voices) load and compile inside this call, so they count as block.
    heartbeat = startHeartbeat();
    const tSynth0 = performance.now();
    const result = await tts.synthesize(text, { voice: key, voiceBase: VOICE_BASE });
    const tSynth1 = performance.now();
    row.maxGapMs = heartbeat.stop();
    heartbeat = null;
    await settle(observer, longTasks);

    row.synthMs = tSynth1 - tSynth0;
    row.synthElapsedMs = result.elapsedMs;
    row.firstAudioMs = tSynth1 - t0;
    row.longestLongTaskMs = Math.max(
      0,
      ...longTasks.filter((t) => t.start + t.duration >= tSynth0 && t.start <= tSynth1).map((t) => t.duration),
    );

    // A second call with the runtime warm: this is what each later sentence costs.
    const warmBeat = startHeartbeat();
    const tWarm0 = performance.now();
    await tts.synthesize(text, { voice: key, voiceBase: VOICE_BASE });
    row.warmSynthMs = performance.now() - tWarm0;
    row.warmMaxGapMs = warmBeat.stop();
    await settle(observer, longTasks);
    row.longestLongTaskColdMs = Math.max(0, ...longTasks.filter((t) => t.start < tSynth1).map((t) => t.duration));
    row.warmLongestLongTaskMs = Math.max(
      0,
      ...longTasks.filter((t) => t.start + t.duration >= tWarm0 + 1 && t.start >= tSynth1).map((t) => t.duration),
    );

    row.sampleRate = result.sampleRate;
    row.audioSeconds = result.samples.length / result.sampleRate;
    row.wavBase64 = toWavBase64(result.samples, result.sampleRate);
  } catch (error) {
    row.error = String(error && error.stack ? error.stack : error);
    if (heartbeat) heartbeat.stop();
  } finally {
    observer.disconnect();
  }

  const files = performance
    .getEntriesByType('resource')
    .filter((e) => !resourcesBefore.has(e.name + '@' + e.startTime))
    .filter((e) => e.name.startsWith(new URL('assets/', import.meta.url).href))
    .map((e) => ({
      name: fileName(e.name),
      transferBytes: e.transferSize,
      encodedBytes: e.encodedBodySize,
      decodedBytes: e.decodedBodySize,
      g2p: G2P_PATTERN.test(e.name),
    }));
  row.files = files;
  row.g2pFiles = files.filter((f) => f.g2p).map((f) => ({ name: f.name, encodedBytes: f.encodedBytes, decodedBytes: f.decodedBytes }));
  row.transferBytes = files.reduce((sum, f) => sum + f.transferBytes, 0);
  row.encodedBytes = files.reduce((sum, f) => sum + f.encodedBytes, 0);
  row.decodedBytes = files.reduce((sum, f) => sum + f.decodedBytes, 0);
  return row;
}
