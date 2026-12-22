/**
 * Playback queue: synthesizes sentences a few ahead of the audio and plays them in order.
 *
 * It knows nothing about the speech engine, the DOM or Web Audio. `synthesize` and `sink`
 * are injected.
 *
 * Constraints a later reader needs:
 * - `synthesize` blocks the main thread, so calls run one at a time, never in parallel, and
 *   the queue yields to the event loop (setTimeout 0) after each call.
 * - A call cannot be cancelled. After stop() a call may still be running; the next run waits
 *   for it instead of starting a second one.
 * - `generation` changes on stop and on error. Every async continuation compares it, so a
 *   stale continuation does nothing.
 *
 * @param {Object}   options
 * @param {string[]} options.sentences
 * @param {Function} options.synthesize  sentence => Promise<{ samples, sampleRate }>
 * @param {Object}   options.sink        { play( chunk ), pause(), resume(), stop() }
 * @param {number}   [options.lookahead] Sentences synthesized beyond the one playing.
 * @param {Function} [options.onProgress]
 * @param {Function} [options.onState]
 */
export function createSentenceQueue( {
	sentences,
	synthesize,
	sink,
	lookahead = 2,
	onProgress,
	onState,
} ) {
	const total = sentences.length;
	const chunks = new Map();

	let state = 'idle';
	let generation = 0;
	let index = 0; // The sentence playing now, or next to play.
	let nextSynth = 0; // The next sentence to synthesize.
	let synthBusy = false; // True from the call until the yield after it ends.
	let playing = false; // A sink.play() call is pending.
	let finish = null; // Resolves the promise returned by play().
	let done = Promise.resolve();

	function setState( next, error ) {
		if ( next === state ) {
			return;
		}
		state = next;
		if ( onState ) {
			if ( error === undefined ) {
				onState( next );
			} else {
				onState( next, error );
			}
		}
	}

	function settle() {
		if ( finish ) {
			finish();
			finish = null;
		}
	}

	function fail( error ) {
		generation++;
		chunks.clear();
		playing = false;
		setState( 'error', error );
		sink.stop();
		settle();
	}

	// Calls fn so that a synchronous throw becomes a rejection.
	function call( fn, arg ) {
		return new Promise( ( resolve ) => resolve( fn( arg ) ) );
	}

	function pump() {
		if ( state !== 'loading' && state !== 'playing' ) {
			return;
		}
		startPlayback();
		startSynthesis();
	}

	function startPlayback() {
		if ( playing || ! chunks.has( index ) ) {
			return;
		}
		const chunk = chunks.get( index );
		const run = generation;
		chunks.delete( index );
		playing = true;
		setState( 'playing' );
		call( ( c ) => sink.play( c ), chunk ).then(
			() => {
				if ( run !== generation ) {
					return;
				}
				playing = false;
				index++;
				if ( onProgress ) {
					onProgress( index, total );
				}
				if ( index >= total ) {
					setState( 'ended' );
					settle();
					return;
				}
				pump();
			},
			( error ) => {
				if ( run === generation ) {
					fail( error );
				}
			}
		);
	}

	function startSynthesis() {
		if ( synthBusy || nextSynth >= total || nextSynth > index + lookahead ) {
			return;
		}
		const run = generation;
		const position = nextSynth;
		synthBusy = true;
		call( synthesize, sentences[ position ] ).then(
			( chunk ) => {
				if ( run === generation ) {
					chunks.set( position, chunk );
					nextSynth = position + 1;
				}
				yieldThenPump();
			},
			( error ) => {
				if ( run === generation ) {
					fail( error );
				}
				yieldThenPump();
			}
		);
	}

	function yieldThenPump() {
		setTimeout( () => {
			synthBusy = false;
			pump();
		}, 0 );
	}

	function reset() {
		chunks.clear();
		index = 0;
		nextSynth = 0;
		playing = false;
	}

	function play() {
		if ( state === 'loading' || state === 'playing' ) {
			return done;
		}

		if ( state === 'paused' ) {
			if ( playing ) {
				sink.resume();
				setState( 'playing' );
			} else {
				setState( 'loading' );
			}
			pump();
			return done;
		}

		// idle, ended or error: start from the first sentence.
		reset();
		done = new Promise( ( resolve ) => {
			finish = resolve;
		} );
		const promise = done;
		if ( total === 0 ) {
			setState( 'ended' );
			settle();
			return promise;
		}
		setState( 'loading' );
		pump();
		return promise;
	}

	function pause() {
		if ( state !== 'loading' && state !== 'playing' ) {
			return;
		}
		if ( playing ) {
			sink.pause();
		}
		setState( 'paused' );
	}

	function stop() {
		generation++;
		sink.stop();
		reset();
		setState( 'idle' );
		settle();
	}

	return {
		play,
		pause,
		stop,
		get state() {
			return state;
		},
	};
}
