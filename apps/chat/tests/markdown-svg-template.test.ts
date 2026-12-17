import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { cjk } from "@streamdown/cjk";
import { code } from "@streamdown/code";
import { math } from "@streamdown/math";
import { mermaid } from "@streamdown/mermaid";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { Streamdown } from "streamdown";

// Mirrors components/chat/markdown.tsx, which renders assistant and reasoning text.
const plugins = { cjk, code, math, mermaid };

function render(markdown: string, mode: "static" | "streaming" = "streaming"): string {
  return renderToString(createElement(Streamdown, { mode, plugins }, markdown));
}

describe("markdown does not crash on <template> inside <svg>/<math> (OTTERCHAT-31)", () => {
  const foreignTemplates = [
    "<svg><template>x</template></svg>",
    "<math><template></template></math>",
    "hi <svg><template/></svg>",
    "<svg><g><template><template>x</template></template></g></svg>",
    "<math><mi>x</mi><template><mo>+</mo></template></math>",
    "<svg><template><foreignObject><template>y</template></foreignObject></template></svg>",
    "Some text\n\n<svg><template>a</template></svg>\n\nmore **text**",
  ];

  for (const markdown of foreignTemplates) {
    for (const mode of ["streaming", "static"] as const) {
      it(`renders ${JSON.stringify(markdown)} in ${mode} mode without throwing`, () => {
        assert.doesNotThrow(() => render(markdown, mode));
      });
    }
  }

  it("keeps surrounding markdown when a foreign <template> is present", () => {
    const html = render("before **bold** <svg><template>x</template></svg> after");
    assert.match(html, /data-streamdown="strong"[^>]*>bold</);
    assert.match(html, /after/);
  });

  it("still renders a plain HTML <template>", () => {
    assert.doesNotThrow(() => render("<template><p>x</p></template>"));
    assert.doesNotThrow(() => render("text <template></template> more"));
  });
});
