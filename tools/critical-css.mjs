import postcss from 'postcss';
import parseSelector from 'postcss-selector-parser';

const classTokens = /\bclass="([^"]*)"/g;
const ids = /\bid="([^"]*)"/g;
const decode = (value) => value.replaceAll('&quot;', '"').replaceAll('&#x27;', "'").replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
const legal = /(?:\bcc-main\b|\.cm(?:[_.\s:[\],-]|$)|\.pm(?:[_.\s:[\],-]|$)|--consent|--preferences)/;

export function inlineCssForPrerender(css) {
  const source = postcss.parse(css);
  const selectors = new Map();
  const cache = new Map();
  const parser = parseSelector();
  const analyze = (selector) => {
    if (!selectors.has(selector)) {
      try {
        const tree = parser.astSync(selector);
        const branches = tree.nodes.map((branch) => {
          const parts = [];
          branch.nodes.forEach((node) => {
            if (node.type === 'class' || node.type === 'id') parts.push(`${node.type === 'class' ? '.' : '#'}${node.value}`);
          });
          return { selector: String(branch), parts };
        });
        selectors.set(selector, branches);
      } catch {
        // Preserve unrecognized syntax rather than risk hiding the layout.
        selectors.set(selector, [{ selector, parts: [] }]);
      }
    }
    return selectors.get(selector);
  };

  return function criticalCss(markup) {
    const used = new Set(['#cc-main', '.amh-site-header', '.has-site-consent']);
    for (const [, list] of markup.matchAll(classTokens)) for (const name of decode(list).split(/\s+/)) if (name) used.add(`.${name}`);
    for (const [, id] of markup.matchAll(ids)) used.add(`#${decode(id)}`);
    const key = [...used].sort().join(' ');
    if (cache.has(key)) return cache.get(key);
    const sheet = source.clone();
    sheet.walkComments((comment) => comment.remove());
    sheet.walkRules((rule) => {
      if (rule.parent.type === 'atrule' && /keyframes/.test(rule.parent.name)) return;
      if (legal.test(rule.selector)) return; // consent appears independently of React
      const applicable = analyze(rule.selector).filter(({ parts }) => parts.every((part) => used.has(part)));
      if (!applicable.length) rule.remove();
      else rule.selector = applicable.map(({ selector }) => selector).join(',');
    });
    sheet.walkAtRules((rule) => { if (rule.nodes?.length === 0) rule.remove(); });
    const text = sheet.toString().replace(/<\/style/ig, '<\\/style');
    cache.set(key, text);
    return text;
  };
}
