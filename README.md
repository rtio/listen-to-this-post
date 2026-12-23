# Viva Voz – Listen to This Post

A WordPress plugin that adds a "Listen to this post" button to single posts. The post is spoken in the reader's browser with [sanoTTS](https://github.com/Ampixa/sanoTTS) by Ampixa. There is no speech service, no API key and no account.

It speaks English only. A site in another language, or a post that does not read as English, gets no button.

## How it works

1. A block renders the button on the server. No speech files load until the reader presses it.
2. On the first press, the browser fetches the post as a list of sentences from the site's REST API, then loads the speech runtime and the voice from the plugin's own folder.
3. The player speaks one sentence at a time and stays a few sentences ahead of the audio.

The plugin makes no request to any other host.

## Use

Requires WordPress 6.7 or later and PHP 7.4 or later.

On a block theme, the button shows above the post content. Settings, Viva Voz turns that off. You can also add the "Listen to this post" block by hand, on any theme. Each post has a "Hide the Listen button on this post" checkbox in the editor's sidebar.

`readme.txt` has the full description, the FAQ and the list of bundled software.

## Build

You need Node and npm.

```sh
npm ci
npm run build
```

The plugin reads from `build/`, which is git-ignored, so build before you run it. To make the zip for upload:

```sh
npx wp-scripts plugin-zip
```

## Test

The PHP and end-to-end tests run inside [wp-env](https://github.com/WordPress/gutenberg/tree/trunk/packages/env), which needs Docker. PHPUnit needs Composer.

```sh
npx wp-env start
composer install
npx wp-env run tests-cli --env-cwd=wp-content/plugins/listen-to-this-post vendor/bin/phpunit
npm run test:js
npm run test:e2e
```

## Voice

The plugin ships one voice, `heart-nano`. [`spike/RESULTS.md`](spike/RESULTS.md) has the measurements behind that choice. Portuguese waits for a voice that does not freeze the page.

## Licence and credit

GPL-3.0-or-later. See [`LICENSE`](LICENSE).

The speech runtime and the voice are the work of Ampixa, and build on [espeak-ng](https://github.com/espeak-ng/espeak-ng). Thank you to Ampixa for releasing sanoTTS as open source.
