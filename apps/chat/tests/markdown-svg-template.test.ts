import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Streamdown } from "streamdown";

const render = (markdown: string) => renderToStaticMarkup(createElement(Streamdown, null, markdown));

describe("Streamdown raw HTML rendering", () => {
  it("renders a <template> inside <svg> without throwing (OTTERCHAT-31)", () => {
    const html = render("<svg><template>inside svg</template></svg>");
    assert.match(html, /inside svg/);
  });

  it("renders a <template> inside <math> without throwing", () => {
    const html = render("<math><template>inside math</template></math>");
    assert.match(html, /inside math/);
  });

  it("renders a nested svg <template> in a longer assistant reply", () => {
    const markdown = [
      "Here is the icon:",
      "",
      '<div><p><svg viewBox="0 0 10 10"><template><circle r="4" /><text>icon label</text></template></svg></p></div>',
      "",
      "**Done.**",
    ].join("\n");
    const html = render(markdown);
    assert.match(html, /Here is the icon:/);
    assert.match(html, /icon label/);
    assert.match(html, /Done\./);
  });

  it("still renders an HTML-namespace <template>", () => {
    assert.doesNotThrow(() => render("<div><template><p>html template</p></template></div>"));
  });
});
