/**
 * Wires each player block to the playback queue. The only file that touches the DOM.
 *
 * Nothing loads until the first click. The AudioContext is created inside that click,
 * because browsers allow audio only after a user gesture.
 */
import { createSentenceQueue } from './sentence-queue';
import { createAudioSink } from './audio-sink';
import { createEngine } from './engine';

const TEXT = {
	listen: 'Listen to this post',
	pause: 'Pause',
	resume: 'Resume',
	loading: 'Loading voice…',
	unsupported: 'Audio is not available in this browser.',
	failed: 'Could not load this post. Try again.',
};

// The addresses of the runtime, the voice and the endpoint come from this JSON, which core prints
// for the script module. They are never read from the player's markup: post content can hold a
// forged player, but it cannot hold a script element.
const CONFIG_ID = 'wp-script-module-data-listen-to-this-post-player-view-script-module';

function readConfig() {
	const element = document.querySelector( `script[type="application/json"]#${ CONFIG_ID }` );
	if ( ! element ) {
		return null;
	}
	try {
		const data = JSON.parse( element.textContent );
		const filled = [ data.assetBase, data.voiceBase, data.voice, data.restBase ].every(
			( value ) => typeof value === 'string' && value !== ''
		);
		return filled ? data : null;
	} catch {
		return null;
	}
}

const config = readConfig();

// One AudioContext and one engine per page, shared by every player block.
let sharedSink = null;
const engines = new Map();
// The player that is playing now. Starting another one stops it.
let activeStop = null;

function getSink() {
	if ( ! sharedSink ) {
		const AudioContextClass = window.AudioContext || window.webkitAudioContext;
		if ( ! AudioContextClass ) {
			const error = new Error( 'Web Audio is not available.' );
			error.code = 'unsupported';
			throw error;
		}
		sharedSink = createAudioSink( new AudioContextClass() );
	}
	return sharedSink;
}

function engineKey( options ) {
	return options.assetBase + '|' + options.voice + '|' + options.voiceBase;
}

function getEngine( options ) {
	const key = engineKey( options );
	if ( ! engines.has( key ) ) {
		const promise = createEngine( options );
		// A failed load must not stick: the next click tries again.
		promise.catch( () => forgetEngine( options, promise ) );
		engines.set( key, promise );
	}
	return engines.get( key );
}

// Drop a cached engine load, unless a newer one has replaced it.
function forgetEngine( options, promise ) {
	const key = engineKey( options );
	if ( engines.get( key ) === promise ) {
		engines.delete( key );
	}
}

function initPlayer( root ) {
	const button = root.querySelector( '.lttp-toggle' );
	const progress = root.querySelector( '.lttp-progress' );
	const status = root.querySelector( '.lttp-status' );
	// The markup gives only the post to read.
	const postId = /^[0-9]+$/.test( root.dataset.postId || '' ) ? root.dataset.postId : '';
	const { assetBase, voice, voiceBase, restBase, nonce } = config || {};
	const endpoint = restBase + postId;

	let queue = null;
	let setup = null; // { cancelled, engine } while the post and the runtime load.

	// Another player was started: stop this one, or drop its start if it is still loading.
	function stopMine() {
		if ( setup ) {
			setup.cancelled = true;
			setup = null;
			showIdle();
			showStatus( '' );
		}
		if ( queue ) {
			queue.stop();
		}
	}

	// Starting this player stops whichever other one is playing.
	function claim() {
		if ( activeStop && activeStop !== stopMine ) {
			activeStop();
		}
		activeStop = stopMine;
	}

	function showStatus( message ) {
		status.textContent = message || '';
		status.hidden = ! message;
	}

	// The label says what a click does next; it carries the state, so there is no aria-pressed.
	function showButton( text ) {
		button.textContent = text;
	}

	function showIdle() {
		showButton( TEXT.listen );
		progress.hidden = true;
		progress.value = 0;
	}

	function showState( state ) {
		if ( state === 'loading' ) {
			showButton( TEXT.pause );
			showStatus( TEXT.loading );
		} else if ( state === 'playing' ) {
			showButton( TEXT.pause );
			showStatus( '' );
			progress.hidden = false;
		} else if ( state === 'paused' ) {
			showButton( TEXT.resume );
		} else {
			// idle, ended and error: back to the start.
			showIdle();
			if ( state !== 'error' ) {
				showStatus( '' );
			}
		}
	}

	function fail( error ) {
		showIdle();
		const code = error && error.code;
		if ( code === 'unsupported' ) {
			showStatus( TEXT.unsupported );
			button.disabled = true;
			return;
		}
		// A runtime or voice that cannot load, or a synthesis failure, is an audio problem; the
		// button stays enabled so the reader can try again. Anything else is the post request.
		showStatus( code === 'engine' ? TEXT.unsupported : TEXT.failed );
	}

	async function fetchSentences() {
		// Without the nonce, core treats a logged-in reader as a visitor: drafts and private posts 404.
		let response = await fetch( endpoint, nonce ? { headers: { 'X-WP-Nonce': nonce } } : undefined );
		// A page older than the nonce's life sends an expired nonce, which core answers with 403.
		// Ask once more as a visitor: a published post still reads.
		if ( response.status === 403 && nonce ) {
			response = await fetch( endpoint );
		}
		if ( ! response.ok ) {
			throw new Error( 'HTTP ' + response.status );
		}
		return ( await response.json() ).sentences;
	}

	async function start() {
		const mine = { cancelled: false };
		setup = mine;
		// Stop the other player now, not after the load: its audio must not outlive this click.
		claim();
		showButton( TEXT.pause );
		showStatus( TEXT.loading );

		let sink;
		try {
			if ( ! config || ! postId ) {
				const error = new Error( 'The player has no settings from the server.' );
				error.code = 'engine';
				throw error;
			}
			sink = getSink();
		} catch ( error ) {
			setup = null;
			fail( error );
			return;
		}
		// Browsers can hand over a suspended context even after a click.
		sink.resume();

		let sentences;
		let engine;
		const engineOptions = { assetBase, voice, voiceBase };
		const enginePromise = getEngine( engineOptions );
		// Pause pressed while loading calls this, so a stuck load is not reused by the next click.
		mine.engine = () => forgetEngine( engineOptions, enginePromise );
		try {
			[ sentences, engine ] = await Promise.all( [ fetchSentences(), enginePromise ] );
		} catch ( error ) {
			if ( setup === mine ) {
				setup = null;
				fail( error );
			}
			return;
		}
		if ( mine.cancelled ) {
			return;
		}
		setup = null;

		queue = createSentenceQueue( {
			sentences,
			synthesize: engine.synthesize,
			sink,
			onProgress: ( finished, total ) => {
				progress.value = total ? finished / total : 0;
			},
			onState: ( state, error ) => {
				showState( state );
				if ( state === 'error' ) {
					// eslint-disable-next-line no-console
					console.warn( 'Listen to this post:', error );
					fail( error );
				}
			},
		} );
		queue.play();
	}

	button.addEventListener( 'click', () => {
		if ( setup ) {
			// Pause pressed while the runtime loads: drop this start, so one click never
			// leads to two audio streams. Drop the engine load too, so the next click starts a
			// fresh one instead of waiting on a load that may be stuck.
			setup.cancelled = true;
			if ( setup.engine ) {
				setup.engine();
			}
			setup = null;
			showIdle();
			showStatus( '' );
			return;
		}
		if ( ! queue ) {
			start();
			return;
		}
		if ( queue.state === 'loading' || queue.state === 'playing' ) {
			queue.pause();
			return;
		}
		claim();
		queue.play();
	} );

	function pauseWhenHidden() {
		if ( queue ) {
			queue.pause();
		}
	}
	window.addEventListener( 'pagehide', pauseWhenHidden );
	document.addEventListener( 'visibilitychange', () => {
		if ( document.visibilityState === 'hidden' ) {
			pauseWhenHidden();
		}
	} );
}

document.querySelectorAll( '.wp-block-listen-to-this-post-player' ).forEach( initPlayer );
