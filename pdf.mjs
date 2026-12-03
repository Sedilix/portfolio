// Renders dist/cv.html to dist/cv.pdf with headless Chromium (uses the print stylesheet).
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(resolve('dist/cv.html')).href);
await page.pdf({ path: 'dist/cv.pdf', format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '14mm', left: '16mm', right: '16mm' } });
await browser.close();
console.log('Wrote dist/cv.pdf');
