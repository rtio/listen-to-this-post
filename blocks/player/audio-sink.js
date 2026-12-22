/**
 * Web Audio output for the playback queue. The only file that knows Web Audio.
 *
 * `play()` resolves when the chunk has finished, and also when `stop()` is called: the
 * queue waits on it and must never hang. Pause suspends the whole context, so the
 * playing chunk keeps its position and `resume()` continues it.
 *
 * @param {AudioContext} [audioContext] Created on the first click: browsers allow audio
 *                                      only after a user gesture.
 */
export function createAudioSink( audioContext = new AudioContext() ) {
	let current = null; // { source, settle } for the chunk playing now.
	let suspended = false;

	return {
		play( { samples, sampleRate } ) {
			return new Promise( ( resolve ) => {
				const buffer = audioContext.createBuffer( 1, samples.length, sampleRate );
				buffer.copyToChannel( samples, 0 );
				const source = audioContext.createBufferSource();
				source.buffer = buffer;
				source.connect( audioContext.destination );
				const entry = {
					source,
					settle: () => {
						if ( current === entry ) {
							current = null;
						}
						resolve();
					},
				};
				current = entry;
				source.onended = entry.settle;
				source.start();
			} );
		},

		pause() {
			suspended = true;
			return audioContext.suspend();
		},

		resume() {
			suspended = false;
			return audioContext.resume();
		},

		stop() {
			const entry = current;
			current = null;
			if ( entry ) {
				try {
					entry.source.stop();
				} catch ( e ) {
					// Already stopped.
				}
				entry.settle();
			}
			// A suspended context would hold the next chunk silent.
			if ( suspended ) {
				suspended = false;
				audioContext.resume();
			}
		},
	};
}
