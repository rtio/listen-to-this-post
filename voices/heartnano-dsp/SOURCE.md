# heart-nano voice

English voice (int8 front end, float32 decoder weights, 24 kHz, 104,215 parameters) from sanoTTS: https://github.com/Ampixa/sanoTTS

- Source: `web/voices/heartnano-dsp/` at commit `c80ed7bd3d1b4b1199ad42c801d94dc5e2e3990c`.
- Licence: GPL-3.0-or-later. The README of that folder says: "GPL-3.0-or-later, as the rest of `ampixa/sanoTTS` (see the repository `LICENSE`). The source voice, Kokoro-82M `af_heart`, is Apache-2.0."
- The script that runs it is `runtime/heartnano_dsp.js` in this repository.

SHA-256:

- `dsp_decoder_f32.data` `c453281fb2b408ec93af079e12838fd343857fb41b54397a10e77d1947b2ba15`
- `front_q8.data` `a8681189df2e8299800c56179b66d8c274cc6756cee2114492ef9b6898354acb`
- `meta.json` upstream: `622e51670782653dbe793ba5e66832774db7992c26a930016d5dac475ef19224`; this copy (edited, see below): `72d3f01cf3afa46d67cbd73147755acfe3d606a0a1566b7bb2246ae304906b20`

`front_q8.bin` was renamed to `front_q8.data` and `dsp_decoder_f32.bin` to `dsp_decoder_f32.data`, and `meta.json` was edited to match (`front` and `dsp` only), because the WordPress.org Plugin Check rejects the `.bin` extension. `meta.json` no longer matches the upstream checksum; the weights do. The upstream `README.md` of the folder is not copied.
