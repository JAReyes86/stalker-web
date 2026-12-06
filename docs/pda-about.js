const changelogSources = [
  '../CHANGELOG.md',
  'https://raw.githubusercontent.com/JAReyes86/stalker-web/main/CHANGELOG.md'
];

function renderChangelog(markdown) {
  const content = document.createDocumentFragment();
  let list, entry, lines = [];
  const inline = (element, text) => {
    text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).forEach((part, index) => {
      if (index % 2) {
        const code = part.startsWith('`');
        const node = document.createElement(code ? 'code' : 'strong');
        node.textContent = code ? part.slice(1, -1) : part.slice(2, -2);
        element.append(node);
      } else if (part) {
        element.append(part);
      }
    });
  };
  const flush = () => {
    if (!entry) return;
    inline(entry, lines.join(' '));
    entry = null;
    lines = [];
  };
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    const item = /^[-*]\s+(.+)$/.exec(line);
    if (heading || !line.trim()) {
      flush();
      list = null;
      if (heading && heading[1].length > 1) {
        const title = document.createElement('h' + Math.min(6, heading[1].length + 1));
        inline(title, heading[2]);
        content.append(title);
      }
    } else if (item) {
      flush();
      if (!list) {
        list = document.createElement('ul');
        content.append(list);
      }
      entry = document.createElement('li');
      list.append(entry);
      lines.push(item[1]);
    } else {
      if (!entry) {
        entry = document.createElement('p');
        content.append(entry);
      }
      lines.push(line.trim());
    }
  }
  flush();
  return content;
}

export function initPdaAbout() {
  const button = document.getElementById('about-button');
  const dialog = document.getElementById('about-dialog');
  const changelog = document.getElementById('changelog');
  const status = document.getElementById('changelog-status');
  let loading = false;
  let loaded = false;
  let backdropPress = false;

  button.addEventListener('click', async () => {
    dialog.showModal();
    if (loaded || loading) return;
    loading = true;
    status.textContent = 'Loading changelog…';
    for (const source of changelogSources) {
      // File pages cannot fetch adjacent local files in the browser sandbox.
      if (location.protocol === 'file:' && source === changelogSources[0]) continue;
      try {
        const response = await fetch(source, {signal: AbortSignal.timeout(5000)});
        if (!response.ok) continue;
        const markdown = await response.text();
        if (!/^#\s+Changelog\b/i.test(markdown.trimStart())) continue;
        changelog.replaceChildren(renderChangelog(markdown));
        loaded = true;
        break;
      } catch {
        // Continue to the next source when the network is unavailable.
      }
    }
    loading = false;
    if (!loaded) status.textContent = 'Changelog unavailable. Check your connection and reopen System Info to retry.';
  });
  document.getElementById('about-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('pointerdown', event => { backdropPress = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (backdropPress && event.target === dialog) dialog.close();
    backdropPress = false;
  });
}
