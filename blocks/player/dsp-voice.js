/**
 * Loads the heart-nano voice (meta.json `runtime: "nano_dsp_js"`) from the plugin's own folder.
 *
 * The `sanotts-web` package cannot run this voice. This module uses the package's phonemizer
 * (`snt_g2p`) and frontend (`trellis_frontend.js`) and the sanoTTS repository's `heartnano_dsp.js`.
 *
 * @param {Object} options
 * @param {string} options.assetBase Folder URL holding the runtime files, ending in "/".
 * @param {string} options.voiceDir  Folder URL of the voice, ending in "/".
 * @return {Promise<{ sampleRate: number, synthesize: Function }>} synthesize is text => samples.
 */
export async function loadDspVoice( { assetBase, voiceDir } ) {
	const response = await fetch( voiceDir + 'meta.json' );
	if ( ! response.ok ) {
		throw new Error( `${ voiceDir }meta.json answered ${ response.status }.` );
	}
	const meta = await response.json();
	if ( meta.runtime !== RUNTIME ) {
		throw new Error( `The voice needs the runtime "${ meta.runtime }", not "${ RUNTIME }".` );
	}
	const [ g2pFactory, frontendNs, dspNs, front, dsp ] = await Promise.all( [
		loadGlobalScript( assetBase + 'snt_g2p.js', 'SaanoG2P' ),
		loadGlobalScript( assetBase + 'trellis_frontend.js', 'SaanoTrellisFrontend' ),
		loadGlobalScript( assetBase + 'heartnano_dsp.js', 'SaanoNanoDsp' ),
		fetchBytes( voiceDir + meta.front, meta.front_bytes ),
		fetchBytes( voiceDir + meta.dsp, meta.dsp_bytes ),
	] );
	const g2p = await g2pFactory( { locateFile: ( path ) => assetBase + path } );
	const rc = g2p._snt_g2p_init();
	if ( rc !== 0 ) {
		throw new Error( `The phonemizer did not start (${ rc }).` );
	}
	const frontend = frontendNs.createFrontend( { module: g2p } );
	const voice = dspNs.createVoice( { meta, front, dsp } );
	const sampleRate = meta.sample_rate || 24000;
	return {
		sampleRate,
		synthesize( text ) {
			const { ids } = frontend.textToIds( text );
			const result = voice.synthesize( ids );
			return { samples: result.pcm, sampleRate: result.sampleRate || sampleRate };
		},
	};
}

const RUNTIME = 'nano_dsp_js';

async function fetchBytes( url, bytes ) {
	const response = await fetch( url );
	if ( ! response.ok ) {
		throw new Error( `${ url } answered ${ response.status }.` );
	}
	const data = new Uint8Array( await response.arrayBuffer() );
	if ( bytes !== undefined && data.length !== bytes ) {
		throw new Error( `${ url } is ${ data.length } bytes, meta.json says ${ bytes }.` );
	}
	return data;
}

const scripts = new Map();

// Loads a classic script once and returns the global it defines.
function loadGlobalScript( url, globalName ) {
	if ( globalThis[ globalName ] ) {
		return Promise.resolve( globalThis[ globalName ] );
	}
	if ( ! scripts.has( url ) ) {
		const pending = new Promise( ( resolve, reject ) => {
			const script = document.createElement( 'script' );
			script.src = url;
			script.onload = () =>
				globalThis[ globalName ] ? resolve( globalThis[ globalName ] ) : reject( new Error( `${ url } did not define ${ globalName }.` ) );
			script.onerror = () => reject( new Error( `${ url } did not load.` ) );
			document.head.appendChild( script );
		} );
		pending.catch( () => scripts.delete( url ) );
		scripts.set( url, pending );
	}
	return scripts.get( url );
}
