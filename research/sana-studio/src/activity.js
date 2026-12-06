export function activityDocument(html) {
  const policy =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; worker-src 'none'; media-src 'none'";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{color-scheme:light}body{margin:0;padding:20px;font:16px/1.5 system-ui;color:#253349;background:#fff}*{box-sizing:border-box}button,input,select{font:inherit}button{cursor:pointer}svg,canvas{max-width:100%}</style></head><body>${html}</body></html>`;
}
