Last updated: 2026-12-22 14:05

# Task 1 results: voice measurements

Measured by `node spike/run.mjs` (raw data: `spike/results.json`). Browser: Chromium 161.0.8219.4 headless on macOS (arm64), one fresh browser context per voice, so no cache hides a download. The page is served by `run.mjs` itself on 127.0.0.1 with gzip level 6.

## Setup facts

- **Package version.** The plan pins `sanotts-web@0.4.1`. That version does not exist on npm: the published versions are 0.1.0, 0.2.0, 0.3.0 and 0.4.0 (`latest`, GPL-3.0-or-later). These numbers use **0.4.0**, and `package.json` pins 0.4.0. The sanoTTS repo also has tags up to `sanotts-v0.7.1`, so the plan's version number needs a decision from Rafael.
- **sanoTTS clone.** Shallow sparse clone of https://github.com/Ampixa/sanoTTS at commit `c80ed7bd3d1b4b1199ad42c801d94dc5e2e3990c`. The five voice folders came from its `web/voices/`.
- **`dist/` is complete.** The npm package's `dist/` (18 files, 15.21 MB) held every runtime file all five voices requested. Nothing was taken from the clone's `web/` folder, and no request returned 404.
- **Local only.** `assetBase` is `spike/assets/dist/` and `voiceBase` is `spike/assets/` (the package appends `voices/<key>/` itself, so `voiceBase` is the parent of `voices/`, not `voices/`). `run.mjs` aborts any request whose host is not 127.0.0.1/localhost and exits 1 if there was one. **Requests that left localhost: 0.** No console errors on any page.
- **Sentences.** English (heartnano, amy-nano, amy): "The quick brown fox jumps over the lazy dog, and then it stops to rest near the quiet river bank at dusk." Portuguese (portuguese, portuguese-tiny): "A rápida raposa marrom pula sobre o cão preguiçoso, e depois descansa perto da margem tranquila do rio ao anoitecer."
- **Samples to listen to:** `node spike/run.mjs` writes `spike/samples/<voice>.wav` (16-bit mono PCM; heartnano and amy-nano 24 kHz, the others 22.05 kHz). The repository does not keep them.

## Results table

| Voice | Phonemizer (G2P) files loaded | Transferred (gzip) | Decoded | To first audio (cold) | Longest main-thread block | Audio length |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| heartnano | piper_front.js (1 KB gz / 2 KB)<br>snt_g2p.js (20 KB gz / 71 KB)<br>snt_g2p.data (1409 KB gz / 3190 KB)<br>snt_g2p.wasm (129 KB gz / 338 KB)<br>trellis_frontend.js (6 KB gz / 20 KB) | 1956 KB | 4161 KB | 194 ms | 62 ms | 6.47 s |
| amy-nano | piper_front.js (1 KB gz / 2 KB)<br>snt_g2p.js (20 KB gz / 71 KB)<br>snt_g2p.data (1409 KB gz / 3190 KB)<br>snt_g2p.wasm (129 KB gz / 338 KB)<br>snt_g2p_piper18.js (23 KB gz / 91 KB)<br>snt_g2p_piper18.data (6317 KB gz / 11282 KB)<br>snt_g2p_piper18.wasm (130 KB gz / 324 KB)<br>voice/amy-nano/piper-phoneme-config.json (1 KB gz / 4 KB) | 8263 KB | 15651 KB | 584 ms | 167 ms | 6.91 s |
| amy | piper_front.js (1 KB gz / 2 KB)<br>snt_g2p.js (20 KB gz / 71 KB)<br>snt_g2p.data (1409 KB gz / 3190 KB)<br>snt_g2p.wasm (129 KB gz / 338 KB) | 6893 KB | 9426 KB | 5,737 ms | 5,543 ms | 6.97 s |
| portuguese | piper_front.js (1 KB gz / 2 KB)<br>snt_g2p.js (20 KB gz / 71 KB)<br>snt_g2p.data (1409 KB gz / 3190 KB)<br>snt_g2p.wasm (129 KB gz / 338 KB) | 4447 KB | 6803 KB | 4,185 ms | 3,992 ms | 6.90 s |
| portuguese-tiny | piper_front.js (1 KB gz / 2 KB)<br>snt_g2p.js (20 KB gz / 71 KB)<br>snt_g2p.data (1409 KB gz / 3190 KB)<br>snt_g2p.wasm (129 KB gz / 338 KB) | 2541 KB | 4745 KB | 1,694 ms | 1,548 ms | 6.95 s |

Column meanings:

- **Transferred**: sum of `transferSize` from the Resource Timing API over every file under `assets/` the page requested (runtime and voice files, response headers included). The server's own count of gzip bytes sent matches within 0.1% (see `serverSentGzipBytes` in `results.json`).
- **Decoded**: sum of `decodedBodySize`, the bytes after gzip.
- **To first audio (cold)**: from the start of `measureVoice` (before `import` of `sanotts-web`) until `synthesize()` resolves. It includes loading and compiling the runtime, fetching the voice, and one synthesis. The server is local, so network time is close to zero: on a real connection add the download time of the transferred bytes.
- **Longest main-thread block**: the longest `longtask` entry (PerformanceObserver) that overlaps the `synthesize()` call. Synthesis is one synchronous wasm call, so this is nearly the whole call. Long tasks only report blocks over 50 ms.

## Timing detail

| Voice | Load runtime | Fetch voice | `synthesize()` cold | Heartbeat max gap (cold) | `synthesize()` warm (2nd call) | Warm longest block | Warm real-time factor |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| heartnano | 93 ms | 14 ms | 74 ms | 65 ms | 59 ms | 59 ms | 0.01x |
| amy-nano | 91 ms | 322 ms | 159 ms | 159 ms | 142 ms | 142 ms | 0.02x |
| amy | 96 ms | 89 ms | 5,544 ms | 5,544 ms | 2,498 ms | 2,498 ms | 0.36x |
| portuguese | 126 ms | 73 ms | 3,975 ms | 3,975 ms | 1,834 ms | 1,833 ms | 0.27x |
| portuguese-tiny | 110 ms | 28 ms | 1,541 ms | 1,541 ms | 693 ms | 693 ms | 0.10x |

- **Heartbeat max gap** is the longest gap between two ticks of a zero-delay timer loop that ran during the call. It agrees with the long-task number and also catches blocks under 50 ms.
- **Warm** is a second call with the same sentence after the runtime and voice are loaded. This is what each later sentence of a post costs. Real-time factor 1.00x means synthesis takes as long as the audio lasts. Above 1x, the queue cannot stay ahead of playback.
- amy-nano needs a second phonemizer, the 11.6 MB Piper 1.8 build (`snt_g2p_piper18.*`), on top of the one every voice loads. That is why its transfer is the largest, even though its model files are tiny.
- KB and MB here are 1024 and 1,048,576 bytes.

## Reading the numbers

- **heartnano** blocks the page for about 60 ms per sentence, the least of the five. It transfers about 1956 KB.
- **amy-nano** blocks about 142 ms per sentence and transfers 8.07 MB, mostly the Piper 1.8 phonemizer data.
- **amy, portuguese, portuguese-tiny** block for seconds per 20-word sentence (2,498, 1,833 and 693 ms warm). The plan's design (one sentence per call with a yield between sentences) does not stop a single call from freezing the page for that long. This matters for the Portuguese pick: the cheaper Portuguese voice (`portuguese-tiny`) still blocks about 0.7 s per sentence on this machine, with no throttling. Slower phones will be worse. These three voices run through the older piperlite path, not the nano path.
- Numbers vary by tens of percent between runs on the same machine. Treat them as orders of magnitude, not exact values. Re-run `node spike/run.mjs` to reproduce.

## `dist/` size

Total `dist/` of `sanotts-web@0.4.0`: **15.21 MB** (18 files). Size with the files this voice never requested removed (decoded bytes on disk):

| Voice | `dist/` files needed | Needed size | Removed |
| --- | ---: | ---: | ---: |
| heartnano | 13 of 18 | 3.73 MB | 11.47 MB |
| amy-nano | 13 of 18 | 15.08 MB | 0.13 MB |
| amy | 10 of 18 | 3.66 MB | 11.55 MB |
| portuguese | 10 of 18 | 3.66 MB | 11.55 MB |
| portuguese-tiny | 10 of 18 | 3.66 MB | 11.55 MB |

Union for the five voices: 16 files, 15.16 MB. Files in `dist/` that none of the five voices requested: snt_nano_heart.js, snt_nano_heart.wasm (0.05 MB), which belong to the `heart` voice.

Per voice, the files needed beyond the shared core (index.js, piper_front.js, nano_piper_voice.js, nano_front.js, nano_dsp.js, snt_g2p.{js,wasm,data}, snt_voice.{js,wasm}):

- heartnano: `snt_nano_heartnano.{js,wasm}` and `trellis_frontend.js`.
- amy-nano: `snt_g2p_piper18.{js,wasm,data}` (11.6 MB data).
- amy, portuguese, portuguese-tiny: the shared core only. Note that `index.js` loads `nano_*.js` and `piper_front.js` eagerly even for these voices; a build step could drop them only if `index.js` is changed, which this task does not do.

## SHA-256 and byte size of every voice file

Source: sanoTTS `c80ed7bd3d1b4b1199ad42c801d94dc5e2e3990c`, `web/voices/<voice>/`. "Loaded" marks files the runtime fetched during the measurement. These feed `voices.json` in Task 6.

### heartnano

| File | Bytes | SHA-256 | Loaded |
| --- | ---: | --- | :---: |
| front_q8.bin | 109296 | `5553ae5abf37c18d31c0b64ea791785b30e7a08cc32c07bff8bb2ab4aae0b94b` | yes |
| meta.json | 769 | `e7ca4e6e4f6cd6a23eca30bb414ebf5c049ca633e724779d115a0a48e0d7b582` | yes |
| model_q8.bin | 235936 | `4a6cdf0d0bf1996aa2c056298265ea8dd0c200c9025cba4a9b04e0e987bea88c` | yes |

### amy-nano

| File | Bytes | SHA-256 | Loaded |
| --- | ---: | --- | :---: |
| README.md | 1246 | `aa0855c70ca01eba3a1a7ba75a7ca00ca2303086042afca7037e4a14fa11ffee` | no |
| dsp_decoder.npz | 104164 | `492830b0653f8f2667572cf4ed4dc71dd38d078c619b33138665be72d917459f` | yes |
| front_q8.bin | 99216 | `547089bac430d42b9f33e8799e4b6ea36b6c34749c1ef988231e6089c3c65f0b` | yes |
| meta.json | 791 | `8c7200cba3c65a190c444d96935cb493ac1960b2afde8a5f19a90d6c83d55590` | yes |
| nano_q8_meta.h | 6374 | `c5e6e753acafd59c1524deed77938ad44edad7e51766a0c176af81908cccf07b` | yes |
| piper-phoneme-config.json | 3908 | `4cb667204839513e03949dbd25e64192cf02573d0f585eb4fee5aa9bbac91a70` | yes |

### amy

| File | Bytes | SHA-256 | Loaded |
| --- | ---: | --- | :---: |
| dec_f32.bin | 4001700 | `f520bcbf278607343e68170a06619a465a333d2d67476c6823d130e91580281b` | yes |
| front_f32.bin | 1816420 | `9bc304dd1db30b17a2efb751795137c6d26f25aaf9c96f05bc1dec7c86e0ce23` | yes |
| meta.json | 785 | `bb890f7169bf9446f839c73afd50801e729ce6e6c9bcce4f92b69b83ed9b81d1` | yes |

### portuguese

| File | Bytes | SHA-256 | Loaded |
| --- | ---: | --- | :---: |
| dec_f16.bin | 1461858 | `6831fba0c656febf0f847fcb4142cf9a5f872ecf956efd0034be058ad0429bb6` | yes |
| front_f16.bin | 1669774 | `cff989ce3fc0afb284e96298c768c690527876547cdcaf5b00bdbc926c208013` | yes |
| meta.json | 1278 | `6bbfa8e33e2d226448efed872554b08be2a58e3b763e922effc5a647d54a26e8` | yes |

### portuguese-tiny

| File | Bytes | SHA-256 | Loaded |
| --- | ---: | --- | :---: |
| dec_f16.bin | 630370 | `2dbd62b00e3a57552328a1e7d899538be8a00febf11379eed1ce5a592be3f11f` | yes |
| front_f16.bin | 393796 | `77519519b6b3541a393c7399d987ca8c65f3d68b7b93fd6640d889349dc75ef2` | yes |
| meta.json | 1280 | `2b711e95276cc8860f8583a94260fcf214752b228e89279f323fd07120903bfb` | yes |

## Not done (needs Rafael)

- Step 5 (upload to a WordPress.com or Studio site and record MIME types, status codes and CSP behaviour for `.wasm`, `.data`, `.bin`, `.npz`): skipped, nothing was uploaded anywhere. The gate in the plan about uploads stays open.
- Step 6 (pick `EN_VOICE` and `PT_VOICE`): Rafael listens to the `spike/samples/*.wav` files that `run.mjs` writes and chooses.
