import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Wide artwork keeps its subject off one side of the window, so the Home title
// must move to that clear side instead of staying in the fixed left column.
// The block is delimited by markers because the assertions below locate rules
// by their media prelude; the breakpoints mirror the existing hero media
// queries (max-width: 1120px / 900px) so the title reflows with the hero.
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const files = [
  "runtime/dream-skin.css",
  "macos/assets/dream-skin.css",
  "windows/assets/dream-skin.css",
];

const START_MARKER = "/* Home title safe-area layout. */";
const END_MARKER = "/* End home title safe-area layout. */";

// The runtime source keeps selector tokens; both payloads ship the resolved
// selectors from tools/selectors.json.
const titleSelectorFor = (file) => file.startsWith("runtime/")
  ? "__DREAM_SELECTOR_HOME_ROUTE__ __DREAM_SELECTOR_GAME_SOURCE__"
  : '[role="main"]:has([data-testid="home-icon"]) [data-feature="game-source"]';

const homeTitleLayoutSection = (css) => {
  const start = css.indexOf(START_MARKER);
  assert.notEqual(start, -1, "Home title layout start marker is missing");
  const end = css.indexOf(END_MARKER, start + START_MARKER.length);
  assert.notEqual(end, -1, "Home title layout end marker is missing");
  return css.slice(start, end + END_MARKER.length);
};

const balancedBlockBody = (css, prelude) => {
  const preludeIndex = css.indexOf(prelude);
  assert.notEqual(preludeIndex, -1, `CSS block is missing: ${prelude}`);
  const open = css.indexOf("{", preludeIndex + prelude.length);
  assert.notEqual(open, -1, `CSS block is unterminated: ${prelude}`);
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

// Locate a rule inside a media body by a distinctive part of its selector, so
// a reordered or copy-pasted rule that loses the safe-area attribute fails.
const safeSideRule = (mediaBody, anchor, titleSelector) => {
  const anchorIndex = mediaBody.indexOf(anchor);
  assert.notEqual(anchorIndex, -1, `Safe-area rule is missing for ${anchor}`);
  const open = mediaBody.indexOf("{", anchorIndex);
  assert.notEqual(open, -1, `Safe-area rule body is missing for ${anchor}`);
  const boundary = Math.max(
    mediaBody.lastIndexOf("}", anchorIndex),
    mediaBody.lastIndexOf("{", anchorIndex - 1),
    -1,
  );
  const selector = mediaBody.slice(boundary + 1, open).replace(/\s+/g, " ").trim();
  assert.ok(selector.includes(titleSelector),
    `Rule for ${anchor} must target the Home title, got: ${selector}`);
  return { selector, body: balancedBlockBody(mediaBody.slice(boundary + 1), mediaBody.slice(boundary + 1, open).trim()) };
};

for (const file of files) {
  test(`home title follows the resolved safe side on wide artwork in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const titleSelector = titleSelectorFor(file);
    const section = homeTitleLayoutSection(css);
    const medium = balancedBlockBody(section, "@media (min-width: 901px)");

    const left = safeSideRule(medium, '[data-dream-art-safe="left"]', titleSelector);
    assert.match(left.selector, /\[data-dream-art-wide="true"\]/,
      "Medium title placement applies to wide artwork only.");
    assert.match(left.selector, /\[data-dream-art-safe-area="left"\]/,
      "Both the canonical and authored safe-area attributes must select the left side.");
    assert.match(left.body, /width:\s*min\(520px, 62cqw\)\s*!important;/);
    assert.match(left.body, /margin-left:\s*clamp\(20px, 3cqw, 40px\)\s*!important;/);
    assert.match(left.body, /margin-right:\s*auto\s*!important;/);
    assert.match(left.body, /text-align:\s*left\s*!important;/);

    const right = safeSideRule(medium, '[data-dream-art-safe="right"]', titleSelector);
    assert.match(right.selector, /\[data-dream-art-wide="true"\]/);
    assert.match(right.selector, /\[data-dream-art-safe-area="right"\]/);
    assert.match(right.body, /width:\s*min\(520px, 62cqw\)\s*!important;/);
    assert.match(right.body, /margin-left:\s*auto\s*!important;/);
    assert.match(right.body, /margin-right:\s*clamp\(20px, 3cqw, 40px\)\s*!important;/);
    assert.match(right.body, /text-align:\s*right\s*!important;/);

    // Centered/none artwork keeps the upstream hero placement untouched.
    assert.doesNotMatch(medium, /data-dream-art-safe(?:-area)?="(?:center|none)"/,
      "Only the resolved left/right safe sides may move the title.");
    // The block reflows the title; it must not re-anchor it absolutely.
    assert.doesNotMatch(section, /position\s*:/);
  });

  test(`home title uses the shared medium, wide and narrow breakpoints in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const titleSelector = titleSelectorFor(file);
    const section = homeTitleLayoutSection(css);

    const wide = balancedBlockBody(section, "@media (min-width: 1121px)");
    const wideLeft = safeSideRule(wide, '[data-dream-art-safe="left"]', titleSelector);
    const wideRight = safeSideRule(wide, '[data-dream-art-safe="right"]', titleSelector);
    assert.match(wideLeft.body, /width:\s*min\(620px, 46cqw\)\s*!important;/);
    assert.match(wideLeft.body, /margin-left:\s*clamp\(32px, 4cqw, 72px\)\s*!important;/);
    assert.match(wideRight.body, /width:\s*min\(620px, 46cqw\)\s*!important;/);
    assert.match(wideRight.body, /margin-right:\s*clamp\(32px, 4cqw, 72px\)\s*!important;/);
    assert.doesNotMatch(wide, /data-dream-art-safe(?:-area)?="(?:center|none)"/);

    const narrow = balancedBlockBody(section, "@media (max-width: 900px)");
    const narrowRule = safeSideRule(narrow, titleSelector, titleSelector);
    assert.match(narrowRule.selector, /\[data-dream-art-wide="true"\]/);
    assert.match(narrowRule.body, /width:\s*calc\(100% - 32px\)\s*!important;/);
    assert.match(narrowRule.body, /margin-inline:\s*auto\s*!important;/);
    assert.match(narrowRule.body, /text-align:\s*center\s*!important;/);
  });

  test(`home title layout block stays inside the hero and away from other selectors in ${file}`, () => {
    const css = readFileSync(join(root, file), "utf8");
    const titleSelector = titleSelectorFor(file);
    const section = homeTitleLayoutSection(css);

    // The block belongs to the hero title only.
    assert.ok(css.indexOf(START_MARKER) > css.indexOf(`${titleSelector}::after {`),
      "Home title safe-area rules must follow the hero title ::after rule.");
    assert.ok(css.indexOf(`${titleSelector} button {`) > css.indexOf(END_MARKER),
      "Home title safe-area rules must precede the title button styling.");
    assert.doesNotMatch(section, /HOME_SUGGESTIONS|home-suggestions/,
      "Home suggestion cards are owned by a separate change.");
    assert.doesNotMatch(section, /project-prefix|project-label/,
      "Brand overlay copy is owned by a separate change.");
    // Shared declaration order must be byte-comparable across the payloads.
    if (!file.startsWith("runtime/")) {
      const sibling = file.startsWith("macos/")
        ? readFileSync(join(root, "windows/assets/dream-skin.css"), "utf8")
        : readFileSync(join(root, "macos/assets/dream-skin.css"), "utf8");
      assert.equal(section, homeTitleLayoutSection(sibling),
        "The Windows Home adapter must not rewrite the title safe-area block.");
    }
  });
}
