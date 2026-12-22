# Listen to This Post

A WordPress plugin that adds a "Listen to this post" button to single posts. The post is spoken in the reader's browser with [sanoTTS](https://github.com/Ampixa/sanoTTS) by Ampixa. There is no speech service, no API key and no account.

This is the first release (0.1.0). It speaks English only, with one bundled voice, `heart-nano` (104,215 parameters). On a site in another language the plugin shows no button, and a post that does not read as English gets none either. Each post has a "Hide the Listen button on this post" checkbox in the editor's sidebar. The button takes the theme's button style.

## How it works

1. A dynamic block renders a Play button on the server.
2. On the first press, the browser fetches the post as a list of sentences from `GET /wp-json/listen-to-this-post/v1/posts/<id>`.
3. The browser loads the speech runtime and the voice from the plugin's own folder. The plugin makes no request to any other host.
4. A playback queue speaks one sentence at a time and stays a few sentences ahead of the audio.
5. Speech runs on the main thread, because the phonemizer needs `document` and cannot run in a Web Worker. The player yields to the event loop between sentences.

On a block theme, the plugin places the button above the post content. Settings, Listen to This Post turns that off. The "Listen to this post" block is in the editor's block inserter, so you can also add it by hand, on any theme.

## Requirements

WordPress 6.6 or later, PHP 7.4 or later.

## Install from a zip

1. Build the zip (see below), or take it from a release when one exists.
2. In WordPress, open Plugins, Add New Plugin, Upload Plugin, choose the zip, then activate it.

## Build from source

You need Node and npm, and Composer for the PHP tests.

```sh
npm ci
npm run build
```

`npm run build` writes `build/`, which is git-ignored: the block, and the runtime files that the voice needs, copied into `build/sanotts/` (about 3.7 MB): the phonemizer and frontend from `sanotts-web`, and `runtime/heartnano_dsp.js`, a copy of the sanoTTS script that runs the voice. The plugin reads from `build/`, so build before you run it.

To make the distributable zip:

```sh
npx wp-scripts plugin-zip
```

The `files` field in `package.json` decides what goes in: the main file, `uninstall.php`, `src/`, `blocks/` (the unminified player source), `build/`, `voices/`, `readme.txt` and `LICENSE`. `plugin-zip` also adds `README.md` and `package.json`.

## Run the tests

The PHP and end-to-end tests run inside [wp-env](https://github.com/WordPress/gutenberg/tree/trunk/packages/env) (Docker). The dev site is on port 8888.

```sh
npx wp-env start
composer install
npm run build
```

PHPUnit:

```sh
npx wp-env run tests-cli --env-cwd=wp-content/plugins/listen-to-this-post vendor/bin/phpunit
```

JavaScript unit tests (Vitest, through `wp-scripts`):

```sh
npm run test:js
```

End-to-end tests (Playwright, against the dev site):

```sh
npm run test:e2e
```

## Voices

Measured with `node spike/run.mjs` in headless Chromium 161 on macOS (arm64), one fresh browser context per voice. Full method and raw numbers are in [`spike/RESULTS.md`](spike/RESULTS.md). "Transferred" is gzip. "Warm longest block" is how long one 20-word sentence freezes the page after the runtime and voice are loaded.

| Voice | Transferred (gzip) | To first audio (cold) | Warm longest block |
| --- | ---: | ---: | ---: |
| heartnano | 1956 KB | 194 ms | 59 ms |
| amy-nano | 8263 KB | 584 ms | 142 ms |
| amy | 6893 KB | 5,737 ms | 2,498 ms |
| portuguese | 4447 KB | 4,185 ms | 1,834 ms |
| portuguese-tiny | 2541 KB | 1,694 ms | 693 ms |

This release ships the newer `heart-nano` (folder `heartnano-dsp`), which that run did not measure. The `heartnano` in the table is the older 294k voice, which sounded robotic. The published `sanotts-web` package cannot run the newer voice, so the plugin loads the package's phonemizer and frontend itself and runs the voice with `heartnano_dsp.js` from the sanoTTS repository. In a later headless run on the same laptop, a 21-sentence post played with a longest page freeze of 134 ms and first audio 0.3 to 0.5 seconds after the click, and the reader's browser fetched 1.8 MB with gzip, or 4.0 MB without. `hfc-nano` was also tried: it needs a second phonemizer, which made the download 8.3 MB.

Portuguese is not in this release, because both Portuguese voices freeze the page for 0.7 to 1.8 seconds per sentence, and Portuguese will wait for a voice that is fast enough. Numbers vary by tens of percent between runs, and these come from one laptop with no throttling, so slower phones will be worse.

## Privacy

Speech is made in the reader's browser. The plugin sends nothing about the reader or the post to any server other than the site itself.

## Licence and credit

The plugin is GPL-3.0-or-later. See [`LICENSE`](LICENSE).

The speech runtime and the voice are the work of Ampixa. This plugin bundles parts of `sanotts-web` 0.4.0, and `heartnano_dsp.js` and the `heart-nano` voice from [sanoTTS](https://github.com/Ampixa/sanoTTS), which builds on [espeak-ng](https://github.com/espeak-ng/espeak-ng). `readme.txt` lists each bundled component with its licence and source. Thank you to Ampixa for building sanoTTS and releasing it as open source.

The voice is GPL-3.0-or-later: the README of `web/voices/heartnano-dsp/` in the sanoTTS repository says so, and adds that the source voice, Kokoro-82M `af_heart`, is Apache-2.0.
