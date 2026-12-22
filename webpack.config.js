/**
 * Build config: the @wordpress/scripts defaults, plus a plain copy of each block's style.css.
 *
 * wp-scripts only builds a block's CSS when a script imports it. The player's view.js
 * stays free of CSS imports, so block.json's `style` file is copied as it is.
 */
const CopyWebpackPlugin = require( 'copy-webpack-plugin' );
const path = require( 'path' );
const defaults = require( '@wordpress/scripts/config/webpack.config' );

const copyStyles = new CopyWebpackPlugin( {
	patterns: [
		{
			from: '**/style.css',
			context: path.resolve( __dirname, 'blocks' ),
			noErrorOnMissing: true,
		},
	],
} );

const configs = Array.isArray( defaults ) ? defaults : [ defaults ];
// The first config is the classic-script one; it already copies block.json and render.php.
configs[ 0 ] = { ...configs[ 0 ], plugins: [ ...configs[ 0 ].plugins, copyStyles ] };

module.exports = configs;
