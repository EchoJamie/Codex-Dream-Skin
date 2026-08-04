import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// CSS forbids nesting :has() inside :has() (or inside :not() that is itself
// an argument of :has()).  Chromium drops the entire rule, so a nested
// pattern ships as silently dead styling — v1.3.1 lost the full-window home
// and every task-route ambient background this way.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const files = [
  "runtime/dream-skin.css",
  "macos/assets/dream-skin.css",
  "windows/assets/dream-skin.css",
];

const homeTitleLayoutSection = (css) => {
  const startMarker = "/* Home title safe-area layout. */";
  const endMarker = "/* End home title safe-area layout. */";
  const start = css.indexOf(startMarker);
  const end = css.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, "Home title layout start marker is missing");
  assert.notEqual(end, -1, "Home title layout end marker is missing");
  return css.slice(start, end + endMarker.length).replace(/\s+/g, " ");
};

const balancedBlockBody = (css, prelude) => {
  const preludeIndex = css.indexOf(prelude);
  assert.notEqual(preludeIndex, -1, `CSS prelude is missing: ${prelude}`);
  const open = css.indexOf("{", preludeIndex + prelude.length);
  assert.notEqual(open, -1, `CSS block is missing: ${prelude}`);
  let depth = 0;
  for (let cursor = open; cursor < css.length; cursor += 1) {
    if (css[cursor] === "{") depth += 1;
    else if (css[cursor] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, cursor);
    }
  }
  assert.fail(`CSS block is unterminated: ${prelude}`);
};

const anchoredRule = (css, anchor, requiredSelector) => {
  const anchorIndex = css.indexOf(anchor);
  assert.notEqual(anchorIndex, -1, `CSS rule anchor is missing: ${anchor}`);
  const open = css.indexOf("{", anchorIndex + anchor.length);
  assert.notEqual(open, -1, `CSS rule block is missing: ${anchor}`);
  const previousBoundary = Math.max(css.lastIndexOf("{", anchorIndex), css.lastIndexOf("}", anchorIndex));
  const selector = css.slice(previousBoundary + 1, open).trim();
  assert.ok(selector.includes(requiredSelector),
    `CSS rule for ${anchor} must target ${requiredSelector}`);
  return {
    selector,
    body: balancedBlockBody(css.slice(previousBoundary + 1), selector),
  };
};

const homeSuggestionHidingSection = (css) => {
  const startMarker = "/* Home suggestions are intentionally hidden. */";
  const endMarker = "/* End hidden home suggestions. */";
  const start = css.indexOf(startMarker);
  const end = css.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(start, -1, "Home suggestion hiding start marker is missing");
  assert.notEqual(end, -1, "Home suggestion hiding end marker is missing");
  return css.slice(start, end + endMarker.length).replace(/\s+/g, " ");
};

const findNestedHas = (css) => {
  const findings = [];
  for (let index = css.indexOf(":has("); index !== -1; index = css.indexOf(":has(", index + 1)) {
    const open = index + ":has(".length - 1;
    let depth = 0;
    for (let cursor = open; cursor < css.length; cursor += 1) {
      const char = css[cursor];
      if (char === "(") depth += 1;
      else if (char === ")") {
        depth -= 1;
        if (depth === 0) {
          const argument = css.slice(open + 1, cursor);
          if (argument.includes(":has(")) {
            findings.push(css.slice(index, Math.min(cursor + 1, index + 160)));
          }
          break;
        }
      }
    }
  }
  return findings;
};

for (const file of files) {
  test(`no nested :has() in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const findings = findNestedHas(css);
    assert.deepEqual(findings, [], `nested :has() found in ${file}`);
  });

  test(`wide full-mode Markdown retains themed light text in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const selectorToken = file.startsWith("runtime/")
      ? "__DREAM_SELECTOR_SHELL_MAIN__:not\\(:has\\(__DREAM_SELECTOR_HOME_ROUTE_CSS__\\)\\) __DREAM_SELECTOR_MARKDOWN__"
      : "main:is\\(\\.main-surface, \\[data-app-shell-main-surface\\], \\[class\\*=\"_MainContentSurface_\"\\]\\):not\\(:has\\(\\[role=\"main\"\\]\\)\\) \\[class\\*=\"_markdown\"\\]";
    const fullMode = ':is\\([^)]*\\[data-dream-task-mode="full"\\][^)]*\\[data-dream-art-task-mode="full"\\][^)]*\\)\\[data-dream-art-wide="true"\\]';
    const markdownRule = new RegExp(`${fullMode}\\s*\\n?\\s*${selectorToken}\\s*\\{\\s*\\n?\\s*color:\\s*var\\(--ds-text\\)\\s*!important;`);
    const lightShadowRule = new RegExp(`\\[data-dream-shell="light"\\]${fullMode}\\s*\\n?\\s*${selectorToken}\\s*\\{\\s*\\n?\\s*text-shadow:`);
    assert.match(css, markdownRule,
      "Full task mode must override native dark-shell Markdown foreground (#309).");
    assert.match(css, lightShadowRule,
      "Full task mode must retain the light-shell Markdown contrast shadow (#309).");
  });

  test(`home title follows the resolved safe side in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const section = homeTitleLayoutSection(css);
    const titleSelector = file.startsWith("runtime/")
      ? "__DREAM_SELECTOR_HOME_ROUTE__ __DREAM_SELECTOR_GAME_SOURCE__"
      : '[role="main"]:has([data-testid="home-icon"]) [data-feature="game-source"]';
    const medium = balancedBlockBody(section, "@media (min-width: 901px)");
    const left = anchoredRule(medium, '[data-dream-art-safe="left"]', titleSelector);
    const right = anchoredRule(medium, '[data-dream-art-safe="right"]', titleSelector);
    assert.match(left.selector, /\[data-dream-art-wide="true"\]/);
    assert.match(left.selector, /\[data-dream-art-safe-area="left"\]/);
    assert.match(left.body, /width:\s*min\(520px, 62cqw\)\s*!important;/);
    assert.match(left.body, /margin-left:\s*clamp\(20px, 3cqw, 40px\)\s*!important;/);
    assert.match(left.body, /margin-right:\s*auto\s*!important;/);
    assert.match(left.body, /text-align:\s*left\s*!important;/);
    assert.match(right.selector, /\[data-dream-art-wide="true"\]/);
    assert.match(right.selector, /\[data-dream-art-safe-area="right"\]/);
    assert.match(right.body, /width:\s*min\(520px, 62cqw\)\s*!important;/);
    assert.match(right.body, /margin-left:\s*auto\s*!important;/);
    assert.match(right.body, /margin-right:\s*clamp\(20px, 3cqw, 40px\)\s*!important;/);
    assert.match(right.body, /text-align:\s*right\s*!important;/);
    assert.doesNotMatch(medium, /data-dream-art-safe(?:-area)?="(?:center|none)"/);
    assert.doesNotMatch(section, /position\s*:/);
  });

  test(`home title uses the existing wide medium and narrow breakpoints in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const section = homeTitleLayoutSection(css);
    const titleSelector = file.startsWith("runtime/")
      ? "__DREAM_SELECTOR_HOME_ROUTE__ __DREAM_SELECTOR_GAME_SOURCE__"
      : '[role="main"]:has([data-testid="home-icon"]) [data-feature="game-source"]';
    const wide = balancedBlockBody(section, "@media (min-width: 1121px)");
    const wideLeft = anchoredRule(wide, '[data-dream-art-safe="left"]', titleSelector);
    const wideRight = anchoredRule(wide, '[data-dream-art-safe="right"]', titleSelector);
    assert.match(wideLeft.selector, /\[data-dream-art-wide="true"\]/);
    assert.match(wideLeft.selector, /\[data-dream-art-safe-area="left"\]/);
    assert.match(wideLeft.body, /width:\s*min\(620px, 46cqw\)\s*!important;/);
    assert.match(wideLeft.body, /margin-left:\s*clamp\(32px, 4cqw, 72px\)\s*!important;/);
    assert.match(wideRight.selector, /\[data-dream-art-wide="true"\]/);
    assert.match(wideRight.selector, /\[data-dream-art-safe-area="right"\]/);
    assert.match(wideRight.body, /width:\s*min\(620px, 46cqw\)\s*!important;/);
    assert.match(wideRight.body, /margin-right:\s*clamp\(32px, 4cqw, 72px\)\s*!important;/);
    assert.doesNotMatch(wide, /data-dream-art-safe(?:-area)?="(?:center|none)"/);

    const narrow = balancedBlockBody(section, "@media (max-width: 900px)");
    const narrowRule = anchoredRule(narrow, titleSelector, titleSelector);
    assert.match(narrowRule.selector, /\[data-dream-art-wide="true"\]/);
    assert.match(narrowRule.body, /width:\s*calc\(100% - 32px\)\s*!important;/);
    assert.match(narrowRule.body, /margin-inline:\s*auto\s*!important;/);
    assert.match(narrowRule.body, /text-align:\s*center\s*!important;/);
  });

  test(`home title adaptation does not restyle suggestion layout in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const section = homeTitleLayoutSection(css);
    assert.doesNotMatch(section, /HOME_SUGGESTIONS|group\\\/home-suggestions/);
  });

  test(`home suggestions are hidden without retaining card styling in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const section = homeSuggestionHidingSection(css);
    const selector = file.startsWith("runtime/")
      ? 'html[data-dream-skin="active"] __DREAM_SELECTOR_HOME_ROUTE__ __DREAM_SELECTOR_HOME_SUGGESTIONS__'
      : 'html[data-dream-skin="active"] [role="main"]:has([data-testid="home-icon"]) .group\\/home-suggestions';
    assert.ok(section.includes(`${selector} { display: none !important; }`),
      "The complete home suggestion container must leave layout while Dream Skin is active.");
    const staleButtonRule = file.startsWith("runtime/")
      ? /__DREAM_SELECTOR_HOME_SUGGESTIONS__\s+button/
      : /\.group\\\/home-suggestions\s+button/;
    assert.doesNotMatch(css, staleButtonRule,
      "Hidden home suggestions must not retain obsolete card presentation rules.");
  });
}
