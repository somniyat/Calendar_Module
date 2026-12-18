import postcss from 'rollup-plugin-postcss';
import typescript from 'rollup-plugin-typescript2';
import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';

export default {
    input: 'src/index.ts',
    output: [
        {
            // .cjs: the package is "type": "module", a .js file would be read as ESM.
            file: 'dist/omnicalendar.cjs',
            format: 'cjs',
            exports: 'default',
            sourcemap: true
        },
        {
            file: 'dist/omnicalendar.esm.js',
            format: 'esm',
            sourcemap: true
        },
        {
            // For a plain <script src>: defines window.OmniCalendar.
            file: 'dist/omnicalendar.global.js',
            format: 'iife',
            name: 'OmniCalendar',
            exports: 'default',
            sourcemap: true
        }
    ],
    plugins: [
        resolve({
            extensions: ['.mjs', '.js', '.json', '.ts']
        }),        commonjs(),
        typescript({
            tsconfig: './tsconfig.json',
            useTsconfigDeclarationDir: true,
            clean: true
        }),
        postcss({
            extract: 'omnicalendar.css',
            minimize: true,
            sourceMap: true
        }),
    ]
};