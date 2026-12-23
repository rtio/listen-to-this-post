=== Listen to This Post ===
Contributors: rtio
Tags: text-to-speech, audio, accessibility, block, tts
Requires at least: 6.7
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 0.1.0
License: GPLv3 or later
License URI: https://www.gnu.org/licenses/gpl-3.0.html

Adds a Listen button to posts. The post is spoken in the reader's browser, so nothing is sent to a speech service.

== Description ==

Listen to This Post adds a "Listen to this post" button to single posts. When a reader presses it, the browser speaks the post. The voice runs on the reader's device. There is no speech service, no API key and no account.

How it works:

1. The block renders a button on the server. Until the reader presses it, the page loads only a small script of about 4 KB. No speech files are fetched.
2. On the first press, the browser fetches the post as a list of sentences from this site's REST API.
3. The browser then loads the speech runtime and the voice from this plugin's own folder.
4. It speaks the sentences one at a time and stays a few sentences ahead of the audio.

The plugin makes no request to any other host. Nothing about the reader or the post leaves your site.

Things to know before you install:

* The first release speaks English only. On a site whose language is not English, the plugin shows no button. Other languages will follow when a voice is fast enough to run in a browser without freezing the page.
* The button shows on single posts only, not on pages or archives. It does not show on a post with no readable text (for example a post that is only images or code), or on a password-protected post until the reader enters the password.
* On a block theme, the plugin adds the button above the post content by itself. You can turn that off under Settings, Listen to This Post. The "Listen to this post" block is in the editor's block inserter, so you can also place it by hand, on any theme.
* The first time a reader presses the button, the browser downloads the speech runtime and the voice. This is the heavy step: about 1.8 MB when the server compresses every file, and about 3.7 MB on hosts that do not compress `.data` files. See the FAQ.
* Speech is made on the browser's main thread. With the bundled voice, the page can pause for roughly 60 ms for each sentence on a recent laptop. Slower devices will pause longer. This was measured on one machine and not on phones.
* The audio pauses when the reader switches to another tab or the phone locks. The reader presses Resume to go on.
* The voice reads a long sentence in pieces. A break between pieces can fall in the middle of a phrase.
* The bundled runtime file `build/sanotts/index.js` contains default addresses on other hosts (`ampixa.github.io` and `huggingface.co`). The plugin never uses them: it always passes the runtime and voice addresses in its own folder, and the player refuses to start without them.

= Bundled software and licences =

This plugin is GPL-3.0-or-later. It bundles the following. All of it is copied into the plugin folder at build time, and the plugin loads none of it from another host.

* From sanotts-web 0.4.0, by Ampixa, the files `snt_g2p.js`, `snt_g2p.wasm`, `snt_g2p.data` and `trellis_frontend.js`. Licence: GPL-3.0-or-later. Source: https://github.com/Ampixa/sanoTTS (the `npmpkg` folder) and https://www.npmjs.com/package/sanotts-web
* espeak-ng, compiled into `snt_g2p.wasm` and `snt_g2p.data` (the phonemizer and its dictionary data). Licence: GPL-3.0-or-later. Source: https://github.com/espeak-ng/espeak-ng
* `heartnano_dsp.js`, the script that runs the voice, from `web/heartnano_dsp.js` in the sanoTTS repository at commit c80ed7bd3d1b4b1199ad42c801d94dc5e2e3990c. Licence: GPL-3.0-or-later.
* The `heart-nano` English voice (files in `voices/heartnano-dsp/`), from `web/voices/heartnano-dsp/` in the sanoTTS repository at the same commit. Licence: GPL-3.0-or-later, as that folder's README states. The README adds that the source voice, Kokoro-82M `af_heart`, is Apache-2.0.

The sanotts-web package ships no licence file of its own. Its `package.json` and its README state GPL-3.0-or-later, and the sanoTTS repository holds the full text in its `LICENSE` file.

= Source code =

The `.wasm` files and the Emscripten-generated `snt_*.js` files in `build/sanotts/` are not readable source. Their source is in the sanoTTS repository linked above: the build script is `mcu/ports/wasm/build_g2p.sh`. The other JavaScript files in `build/sanotts/` are readable source: `trellis_frontend.js` is copied from the sanotts-web package as published, and `heartnano_dsp.js` from the sanoTTS repository.

The JavaScript in `build/player/` is minified. Its unminified source is in the `blocks/player/` folder inside this plugin, and at https://github.com/rtio/listen-to-this-post, which also holds the build setup (`npm ci`, then `npm run build`).

== Installation ==

1. Upload the plugin folder to `/wp-content/plugins/`, or install the zip from Plugins, Add New Plugin, Upload Plugin.
2. Activate the plugin.
3. Open a published post on a site set to English. On a block theme, the button already shows above the post content.
4. To change where the button goes or to turn the automatic placement off, open Settings, Listen to This Post.

To place the button yourself, add the "Listen to this post" block from the block inserter to a post, a template or a pattern.

== Frequently Asked Questions ==

= Does it send my posts anywhere? =

No. The speech is made in the reader's browser. The plugin makes no request to any host other than your own site, and it sends nothing about the reader. The player reads the post's text from one route of your site's REST API, `/wp-json/listen-to-this-post/v1/posts/<id>`, which returns the post's language and sentences. The route answers only for posts the reader may read: published posts for everyone, and drafts and private posts for logged-in users who can read them, such as an author previewing a draft. The speech runtime and voice are static files served from the plugin folder.

= Which languages does it speak? =

English only in this release. The voice follows the site language (Settings, General). The sanoTTS Portuguese voices were measured and froze the page for 0.7 to 1.8 seconds per sentence on a recent laptop, so Portuguese waits for a faster voice. A post that does not read as English gets no button; the `lttp_post_matches_voice` filter overrides that check.

= Why is there no button on my site? =

Any of these hides it:

* The site language is not English.
* The page is not a single post (pages, archives and the home page get no button).
* The post has no readable text, or it is password-protected and the reader has not entered the password.
* The post is not written in English.
* "Hide the Listen button on this post" is ticked in the post editor's sidebar.
* You turned off automatic placement and have not added the block, or your theme is a classic theme, which does not support automatic placement. Add the "Listen to this post" block to the post by hand.
* The Listen to This Post settings page shows the voice in use, or says there is no voice for the site language.

= How big is the download for a reader? =

About 1.8 MB the first time, if your server compresses `.wasm`, `.data` and `.js` files. About 4 MB if it compresses none of them. Many hosts compress scripts but not `.data` files: on WordPress.com the download measured 3.7 MB. Most of it is the pronunciation data. That covers the speech runtime and the voice together. The reader's browser downloads it only after the reader presses the button, and the browser keeps it for later visits as long as your server sends normal cache headers. These figures come from one measurement in headless Chromium on a laptop.

= Can I place the button myself? =

Yes. Add the "Listen to this post" block from the block inserter, in a post, a template or a pattern. It has no settings, and the editor shows a placeholder button. On the site it reads the post it sits in. You can turn off the automatic placement in Settings, Listen to This Post, so only your own placement shows.

= Does it work with a Content Security Policy? =

The sanotts-web documentation says its WebAssembly files need `'wasm-unsafe-eval'` in the `script-src` directive. If your site sets a strict policy without it, the button will not start speech.

== Changelog ==

= 0.1.0 =
* First release. English voice (`heart-nano`), speech in the browser, a block, automatic placement above the post content on block themes, and a settings page.

== Upgrade Notice ==

= 0.1.0 =
First release.
