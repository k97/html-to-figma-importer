#!/usr/bin/env node

/**
 * Inlines CSS and JS into the HTML file for Figma plugin
 * Figma's __html__ variable can only serve a single HTML file,
 * so we need to inline all resources.
 */

const fs = require('fs');
const path = require('path');

const distDir = path.join(__dirname, '../dist');
const htmlPath = path.join(distDir, 'ui.html');
const cssPath = path.join(distDir, 'ui.css');
const jsPath = path.join(distDir, 'ui.js');

// Read files
let html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');

// Replace CSS link with inline style
html = html.replace(
  /<link rel="stylesheet" href="ui\.css">/,
  `<style>${css}</style>`
);

// Replace JS script with inline script
html = html.replace(
  /<script src="ui\.js"><\/script>/,
  `<script>${js}</script>`
);

// Write back to ui.html
fs.writeFileSync(htmlPath, html);

console.log('✓ Inlined CSS and JS into ui.html');
