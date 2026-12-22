import { loadDspVoice } from './dsp-voice';

/**
 * The speech engine: loads the bundled voice and speaks one sentence per call.
 *
 * Synthesis runs on the main thread, because the phonemizer needs `document`.
 *
 * Errors from loading the runtime or the voice, and from synthesis, carry `code: 'engine'`, so
 * the player can tell them from a failed post request.
 *
 * @param {Object}   options
 * @param {string}   options.assetBase Folder URL holding the runtime files, ending in "/".
 * @param {string}   options.voice     Voice key.
 * @param {string}   options.voiceBase Parent of `voices/`, ending in "/".
 * @param {Function} [loadVoice]       Loads the voice. Tests replace it.
 */
export async function createEngine( { assetBase, voice, voiceBase }, loadVoice = loadDspVoice ) {
	// Without both there is no address inside the plugin to load from.
	if ( ! isFilled( assetBase ) || ! isFilled( voiceBase ) ) {
		throw engineError( new Error( 'The runtime and voice addresses are missing.' ) );
	}
	if ( typeof WebAssembly === 'undefined' ) {
		const error = new Error( 'WebAssembly is not available.' );
		error.code = 'unsupported';
		throw error;
	}

	let loaded;
	try {
		const voiceDir = `${ voiceBase }voices/${ voice }/`;
		loaded = await failOnLostDataFile( () => loadVoice( { assetBase, voiceDir } ) );
	} catch ( error ) {
		throw engineError( error );
	}

	const speak = speakInPieces( async ( text ) => loaded.synthesize( text ), loaded.sampleRate );
	return {
		synthesize: ( sentence ) =>
			speak( sentence ).catch( ( error ) => {
				throw engineError( error );
			} ),
	};
}

function isFilled( value ) {
	return typeof value === 'string' && value !== '';
}

function engineError( cause ) {
	const error = new Error( 'The speech engine failed.', { cause } );
	error.code = 'engine';
	return error;
}

// The phonemizer's data file.
const DATA_FILE = 'snt_g2p.data';

// Rejection reasons already turned into a failed load. The runtime reports one lost download as
// several unhandled rejections, some of them later, with the same error: a later load must not
// take an earlier load's error for its own.
const claimedReasons = new WeakSet();

/**
 * Runs the voice load so that a failed download of the phonemizer's data file rejects it.
 *
 * The phonemizer's generated loader does not catch that download: a failed request becomes an unhandled
 * rejection or an uncaught error naming the file, and the load promise never settles. While the load
 * runs, either one rejects the returned promise instead. The listeners are removed when it settles.
 *
 * @param {Function} load () => Promise
 */
async function failOnLostDataFile( load ) {
	const target = typeof globalThis.addEventListener === 'function' ? globalThis : null;
	let listener = null;
	const lost = new Promise( ( resolve, reject ) => {
		listener = ( event ) => {
			// An unhandled rejection carries `reason`; an uncaught error carries `error` and `message`.
			const reason = event.reason || event.error || event.message;
			const message = String( ( reason && reason.message ) || reason );
			if ( ! message.includes( DATA_FILE ) ) {
				return;
			}
			// Handled here: keep it out of the console.
			event.preventDefault();
			if ( reason && typeof reason === 'object' ) {
				if ( claimedReasons.has( reason ) ) {
					return;
				}
				claimedReasons.add( reason );
			}
			reject( reason );
		};
	} );
	if ( target ) {
		target.addEventListener( 'unhandledrejection', listener );
		target.addEventListener( 'error', listener );
	}
	try {
		return await Promise.race( [ load(), lost ] );
	} finally {
		if ( target ) {
			target.removeEventListener( 'unhandledrejection', listener );
			target.removeEventListener( 'error', listener );
		}
	}
}

// Silence that stands in for a piece with nothing to say, in seconds.
const PAUSE_SECONDS = 0.15;

/**
 * Wraps one synthesize call so that no sentence stops playback.
 *
 * The voice refuses a call with too many phoneme tokens (`kind` "too_long"; a number expands to
 * several tokens per character) and a call with no speakable symbol (`kind` "empty", such as "…").
 * A refused long text is split at the space nearest its middle, or at the middle when it has no
 * space, and the halves are spoken in order and joined. Each piece is shorter than the text it
 * came from, so the splitting ends; a one-character piece that is still refused becomes silence.
 * An empty text becomes a short silence. Any other error is passed on.
 *
 * @param {Function} synthesizeOnce text => Promise<{ samples: Float32Array, sampleRate: number }>
 * @param {number}   sampleRate     The voice's sample rate, for the silence.
 * @return {Function} text => Promise<{ samples: Float32Array, sampleRate: number }>
 */
export function speakInPieces( synthesizeOnce, sampleRate ) {
	const silence = () => ( {
		samples: new Float32Array( Math.round( sampleRate * PAUSE_SECONDS ) ),
		sampleRate,
	} );

	async function speak( text ) {
		// The runtime throws a plain error on an empty string.
		if ( text === '' ) {
			return silence();
		}
		try {
			const chunk = await synthesizeOnce( text );
			// An audio buffer cannot be empty.
			return chunk.samples.length ? chunk : silence();
		} catch ( error ) {
			const kind = error && error.kind;
			if ( kind === 'empty' ) {
				return silence();
			}
			if ( kind !== 'too_long' ) {
				throw error;
			}
			const halves = halve( text );
			if ( ! halves ) {
				return silence();
			}
			const first = await speak( halves[ 0 ] );
			// Synthesis blocks the main thread: let the page run between the two halves.
			await new Promise( ( resolve ) => setTimeout( resolve, 0 ) );
			const second = await speak( halves[ 1 ] );
			return join( first, second );
		}
	}

	return ( text ) => speak( String( text ).trim() );
}

// Two non-empty trimmed pieces of a trimmed text, or null when it cannot be split.
function halve( text ) {
	const chars = Array.from( text );
	if ( chars.length < 2 ) {
		return null;
	}
	const middle = Math.floor( chars.length / 2 );
	for ( let offset = 0; offset < chars.length; offset++ ) {
		for ( const at of [ middle - offset, middle + offset ] ) {
			// A trimmed text has no space at either end, so both sides of `at` keep a character.
			if ( at > 0 && at < chars.length - 1 && /\s/.test( chars[ at ] ) ) {
				return [ chars.slice( 0, at ).join( '' ).trim(), chars.slice( at + 1 ).join( '' ).trim() ];
			}
		}
	}
	return [ chars.slice( 0, middle ).join( '' ), chars.slice( middle ).join( '' ) ];
}

function join( first, second ) {
	const samples = new Float32Array( first.samples.length + second.samples.length );
	samples.set( first.samples, 0 );
	samples.set( second.samples, first.samples.length );
	return { samples, sampleRate: first.sampleRate };
}
