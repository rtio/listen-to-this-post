// Copies the runtime files the bundled voice needs into build/sanotts/.
// The page loads them from the plugin folder, never from another host.
import { copyFile, mkdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
const from = path.join( root, 'node_modules', 'sanotts-web', 'dist' );
const to = path.join( root, 'build', 'sanotts' );

// The dist/ files the heart-nano voice needs: the phonemizer and the frontend.
const FILES = [ 'snt_g2p.js', 'snt_g2p.wasm', 'snt_g2p.data', 'trellis_frontend.js' ];

const missing = [];
for ( const file of FILES ) {
	try {
		await stat( path.join( from, file ) );
	} catch {
		missing.push( file );
	}
}
if ( missing.length ) {
	console.error( `copy-sanotts: missing from ${ from }: ${ missing.join( ', ' ) }` );
	process.exit( 1 );
}

await rm( to, { recursive: true, force: true } );
await mkdir( to, { recursive: true } );
for ( const file of FILES ) {
	await copyFile( path.join( from, file ), path.join( to, file ) );
}
// Not in the npm package: the script that runs the heartnano-dsp voice, from the sanoTTS repo.
await copyFile( path.join( root, 'runtime', 'heartnano_dsp.js' ), path.join( to, 'heartnano_dsp.js' ) );
console.log( `copy-sanotts: ${ FILES.length + 1 } files copied to build/sanotts` );
