import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  headless: true,
});
try {
  for (const width of [1366, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 950 } });
    p.on("pageerror", (e) => console.error(e.message));
    p.setDefaultTimeout(4500);
    await p.goto(pathToFileURL(process.argv[2] || "VibroSense.html").href);
    await p.waitForSelector(".hero");
    await p.waitForTimeout(450);
    assert.equal(await p.locator(".plot .recharts-surface").count(), 2);
    await p.screenshot({ path: "qa-" + width + ".png" });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    for (const c of [
      "healthy",
      "imbalance",
      "misalignment",
      "looseness",
      "overheating",
    ]) {
      await p.getByLabel("Output controls").click();
      await p.getByLabel("Output mode").selectOption("manual");
      await p.getByLabel("Condition", { exact: true }).selectOption(c);
      await p.getByText("Apply", { exact: true }).click();
      await p.waitForSelector(".manual");
      assert(
        (await p.locator(".hero").innerText())
          .toLowerCase()
          .includes(
            c === "healthy"
              ? "motor status: healthy."
              : "condition: " + c + ".",
          ),
      );
    }
    await p.reload();
    await p.waitForSelector(".manual");
    await p.getByLabel("Output controls").click();
    await p.getByText("Return to automatic").click();
    await p.waitForSelector(".manual", { state: "hidden" });
    console.log(width, "passed");
  }
} finally {
  await browser.close();
}
