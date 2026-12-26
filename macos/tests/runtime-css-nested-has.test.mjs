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
  test(`Home suggestion cards are hidden by one rule in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const home = file.startsWith("runtime/")
      ? "__DREAM_SELECTOR_HOME_ROUTE__ __DREAM_SELECTOR_HOME_SUGGESTIONS__"
      : '[role="main"]:has([data-testid="home-icon"]) .group\\/home-suggestions';
    assert.ok(css.includes(`html[data-dream-skin="active"] ${home} { display: none !important; }`),
      "Home suggestion cards must be hidden; readiness only accepts a Home route with zero visible cards.");
    // Card, label, icon, hover and wide-art styling were removed together with
    // the cards. Any surviving descendant rule would either restyle a hidden
    // surface or resurface the cards, so the container selector stands alone.
    assert.equal(css.split(home).length - 1, 1,
      `Only the hide rule may target ${home} in ${file}.`);
    for (const leftover of [" button", ":hover", " svg", "min-height: 118px", "border-radius: 18px"]) {
      assert.ok(!css.includes(`${home}${leftover}`),
        `Stale Home suggestion styling ${leftover.trim()} must not return in ${file}.`);
    }
    assert.ok(!css.includes(`${home} button :is([class~="text-token-text-primary"]`),
      `Native label color overrides for hidden suggestion cards must not return in ${file}.`);
  });

  test(`base skin preserves native body fonts in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const bodyRule = css.match(/html\[data-dream-skin="active"\] body\s*\{([^}]*)\}/);
    assert.ok(bodyRule, "The base body rule must remain present.");
    assert.doesNotMatch(bodyRule[1], /\bfont(?:-family)?\s*:/i,
      "The base skin must not override native UI or inherited code fonts (#399).");
  });

  test(`no nested :has() in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const findings = findNestedHas(css);
    assert.deepEqual(findings, [], `nested :has() found in ${file}`);
  });

  test(`wide full-mode Markdown retains themed light text in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const selectorToken = file.startsWith("runtime/")
      ? "__DREAM_SELECTOR_SHELL_MAIN__:not\\(:has\\(__DREAM_SELECTOR_HOME_ROUTE_CSS__\\)\\) __DREAM_SELECTOR_MARKDOWN__"
      : "main:is\\(\\.main-surface, \\[data-app-shell-main-surface\\], \\[class\\*=\"_MainContentSurface_\"\\]\\):not\\(:has\\(\\[role=\"main\"\\]\\)\\) :is\\(\\[class\\*=\"_markdown\"\\], \\[data-markdown-text-style=\"assistant-message\"\\]\\)";
    const fullMode = ':is\\([^)]*\\[data-dream-task-mode="full"\\][^)]*\\[data-dream-art-task-mode="full"\\][^)]*\\)\\[data-dream-art-wide="true"\\]';
    const markdownRule = new RegExp(`${fullMode}\\s*\\n?\\s*${selectorToken}\\s*\\{\\s*\\n?\\s*color:\\s*var\\(--ds-text\\)\\s*!important;`);
    const lightShadowRule = new RegExp(`\\[data-dream-shell="light"\\]${fullMode}\\s*\\n?\\s*${selectorToken}\\s*\\{\\s*\\n?\\s*text-shadow:`);
    assert.match(css, markdownRule,
      "Full task mode must override native dark-shell Markdown foreground (#309).");
    assert.match(css, lightShadowRule,
      "Full task mode must retain the light-shell Markdown contrast shadow (#309).");
  });
}
