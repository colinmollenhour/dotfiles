import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const cache = new Map();

export const viewerUrl = 'https://colin-static.t3.tigrisfiles.io/likec4-viewer-1.61.1.js.gz';

// Serialized into published HTML. Tigris serves the raw gzip file, so integrity
// covers the compressed bytes. Update the digest and URL together.
async function loadViewer(url) {
  try {
    const response = await fetch(url, {
      integrity: 'sha256-ffaag3YbIluQaehM4LEsU2X/Xr9029FaikgghOoctog=',
      cache: 'force-cache',
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const bytes = await new Response(stream).arrayBuffer();
    const script = document.createElement('script');
    script.src = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
    try {
      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => reject(new Error('Viewer script blocked'));
        document.head.append(script);
      });
      if (!customElements.get('likec4-view')) throw new Error('Viewer failed to initialize');
    } finally {
      URL.revokeObjectURL(script.src);
    }
  } catch (error) {
    for (const view of document.querySelectorAll('likec4-view')) {
      const message = document.createElement('p');
      message.className = 'wb-error';
      message.textContent = 'Could not load LikeC4. Check your connection or request a standalone copy. ' + error.message;
      view.replaceWith(message);
    }
  }
}

async function compile(source, shared) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'wb-c4-'));
  try {
    // Isolate the board from neighboring models and executable project configs.
    await fs.writeFile(path.join(cwd, 'board.c4'), source);
    const pinned = path.join(os.homedir(), '.cache/whiteboard/1.61.1/node_modules/.bin/likec4');
    const cli = process.env.WHITEBOARD_LIKEC4 || await fs.access(pinned).then(() => pinned, () => 'likec4');
    const options = { cwd, timeout: 90000 };
    await run(cli, ['validate', '--no-layout', '.'], options);
    if (shared) {
      await run(cli, ['export', 'json', '.', '-o', 'model.json'], options);
      return await fs.readFile(path.join(cwd, 'model.json'), 'utf8');
    }
    await run(cli, ['gen', 'webcomponent', '.', '-o', 'views.js'], options);
    return await fs.readFile(path.join(cwd, 'views.js'), 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT' && err.syscall?.startsWith('spawn')) {
      throw new Error('Install LikeC4 with npm install --prefix ~/.cache/whiteboard/1.61.1 likec4@1.61.1');
    }
    throw new Error([err.stdout, err.stderr].filter(Boolean).join('\n') || err.message);
  } finally {
    await fs.rm(cwd, { recursive: true, force: true });
  }
}

export async function embed(html, file, shared = false) {
  if (!/<likec4-view[\s>]/i.test(html)) return html;
  const model = file.replace(/\.html?$/i, '.c4');
  const source = await fs.readFile(model, 'utf8');
  let entry = cache.get(model);
  if (entry?.source !== source || entry.shared !== shared) {
    entry = { source, shared, result: compile(source, shared) };
    cache.set(model, entry);
    if (cache.size > 5) cache.delete(cache.keys().next().value);
  }
  let output;
  try {
    output = await entry.result;
  } catch (error) {
    if (cache.get(model) === entry) cache.delete(model);
    throw error;
  }
  let script;
  if (shared) {
    const json = output.replaceAll('<', '\\u003c');
    script = '<script type="application/json" id="likec4-model">' + json + '</script>' +
      '<script>(' + loadViewer.toString() + ')(' + JSON.stringify(viewerUrl) + ')</script>';
  } else {
    // The generated component otherwise fetches its default font even in file:// exports.
    const js = output.replace(/url\(https:\/\/cdn\.jsdelivr\.net\/fontsource\/fonts\/ibm-plex-sans:vf@latest\/[\w-]+\.woff2\)format\("woff2-variations"\)/g, 'local("IBM Plex Sans")');
    script = '<script>' + js.replace(/<\/script/gi, m => '<\\/' + m.slice(2)) + '\n</script>';
  }
  const i = html.search(/<\/body\s*>/i);
  return i < 0 ? html + script : html.slice(0, i) + script + html.slice(i);
}
