// PDF.js parses documents in this worker, so a long PDF never holds up the editor.
import 'pdfjs-dist/legacy/build/pdf.worker.mjs'
