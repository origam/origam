/*
Copyright 2005 - 2026 Advantage Solutions, s. r. o.

This file is part of ORIGAM (http://www.origam.org).

ORIGAM is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

ORIGAM is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with ORIGAM. If not, see <http://www.gnu.org/licenses/>.
*/

import { expect, test } from "@playwright/test";

// Only the application entry point is replaced. Tests use the real editors,
// MobX flows, dropdown rendering and the designer's component replacement.
test.beforeEach(async ({ page }) => {
  await page.route("**/src/main.tsx*", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `import React from '/node_modules/.vite/deps/react.js';
      export const RootStoreContext = React.createContext(null);
      export const T = text => text;`,
    }),
  );
  await page.goto("/");
});

async function setup(page: import("@playwright/test").Page, scenario = "grid") {
  await page.addScriptTag({
    type: "module",
    content: `
    import { setup } from '/tests/lazyDropDown.tsx';
    window.dropdownTest = setup(${JSON.stringify(scenario)});`,
  });
  await expect(page.getByTestId("property-select-Choice")).toBeVisible();
}

test("property inputs retain the sibling div used by designer editing and width checks", async ({
  page,
}) => {
  await setup(page);
  const value = page
    .getByTestId("property-label-Name")
    .locator("xpath=following-sibling::div[1]");
  const input = page
    .locator("span")
    .filter({ hasText: /^Name$/ })
    .locator("xpath=../following-sibling::div[1]//input");
  await expect(value.locator("input")).toHaveValue("Original");
  await expect(input).toBeEditable();
  const outer = await value.boundingBox();
  const inner = await value.locator("fieldset").boundingBox();
  expect(outer).not.toBeNull();
  expect(inner!.width).toBeCloseTo(outer!.width, 0);
  await input.fill("Changed");
  await page.evaluate(() => (window as any).dropdownTest.releaseUpdate());
  await expect(input).toHaveValue("Changed");
});

for (const scenario of ["grid", "designer"]) {
  test(`${scenario}: waits for pending properties and uses the owning context`, async ({
    page,
  }) => {
    await setup(page, scenario);
    await page.getByTestId("property-input-Name").fill("Changed");
    await page.getByTestId("property-select-Choice-toggle").click();
    await expect(page.getByText("Loading...", { exact: true })).toBeVisible();
    await expect(page.getByTestId("property-input-Name")).toBeDisabled();
    expect(
      await page.evaluate(() => (window as any).dropdownTest.requests),
    ).toEqual([]);
    await page.evaluate(() => {
      (window as any).dropdownTest.changeSelection();
      (window as any).dropdownTest.releaseUpdate();
    });
    await expect
      .poll(() => page.evaluate(() => (window as any).dropdownTest.requests))
      .toEqual([
        {
          source: "Property",
          schemaItemId: "owner-editor",
          propertyName: "Choice",
          ...(scenario === "designer"
            ? { controlSetItemId: "owner-component" }
            : {}),
        },
      ]);
    await page.evaluate(() => (window as any).dropdownTest.releaseOptions());
    await expect(page.getByText("Fresh option", { exact: true })).toBeVisible();
    await expect(page.getByTestId("property-input-Name")).toBeEnabled();
    expect(
      await page.evaluate(() => (window as any).dropdownTest.events),
    ).toEqual(["update", "updated", "options"]);
    expect(
      await page.evaluate(() => (window as any).dropdownTest.read().options),
    ).toContainEqual({ name: "Fresh option", value: 2 });
    expect(
      await page.evaluate(
        () => (window as any).dropdownTest.read().otherOptions,
      ),
    ).toEqual([{ name: "Existing label", value: 99 }]);
  });
}

test("flushes the existing unsent-value mechanism before requesting options", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => (window as any).dropdownTest.queueUnsentValue());
  await page.getByTestId("property-select-Choice-toggle").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).dropdownTest.events))
    .toEqual(["update"]);
  await page.evaluate(() => (window as any).dropdownTest.releaseUpdate());
  await expect
    .poll(() => page.evaluate(() => (window as any).dropdownTest.events))
    .toEqual(["update", "updated", "options"]);
});

for (const scenario of ["grid", "enum"]) {
  test(`${scenario}: keeps the current label across local loading failure and reopening`, async ({
    page,
  }) => {
    await setup(page, scenario);
    const input = page.getByTestId("property-select-Choice").locator("input");
    const label = scenario === "enum" ? "First" : "Existing label";
    await expect(input).toHaveValue(label);
    expect(
      await page.evaluate(() => (window as any).dropdownTest.requests),
    ).toEqual([]);
    await page.getByTestId("property-select-Choice-toggle").click();
    await page.evaluate(() => (window as any).dropdownTest.failOptions());
    await expect(
      page.getByText("Options unavailable", { exact: true }),
    ).toBeVisible();
    await expect(input).toHaveValue(label);
    expect(
      await page.evaluate(() => (window as any).dropdownTest.read().busy),
    ).toBe(false);
    expect(
      await page.evaluate(() => (window as any).dropdownTest.requests.length),
    ).toBe(1);
    await input.press("Escape");
    await page.evaluate(() => (window as any).dropdownTest.recover());
    await page.getByTestId("property-select-Choice-toggle").click();
    await expect(page.getByText("Fresh option", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Options unavailable", { exact: true }),
    ).toHaveCount(0);
    await expect(input).toHaveValue(label);
    expect(
      await page.evaluate(() => (window as any).dropdownTest.requests.length),
    ).toBe(2);
  });
}

test("a failed synchronisation does not request options or retry the update", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => (window as any).dropdownTest.queueUnsentValue());
  await page.getByTestId("property-select-Choice-toggle").click();
  await expect
    .poll(() => page.evaluate(() => (window as any).dropdownTest.events))
    .toEqual(["update"]);
  await page.evaluate(() => (window as any).dropdownTest.failUpdate());
  await expect(
    page.getByText("Update unavailable", { exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("property-input-Name")).toBeEnabled();
  expect(
    await page.evaluate(() => (window as any).dropdownTest.requests),
  ).toEqual([]);
  expect(
    await page.evaluate(() => (window as any).dropdownTest.events),
  ).toEqual(["update"]);
});

test("a failed options response preserves the selected enum label", async ({
  page,
}) => {
  await setup(page, "enum");
  await page.getByTestId("property-select-Choice-toggle").click();
  await page.evaluate(() => (window as any).dropdownTest.returnError());
  await expect(
    page.getByText("Options unavailable", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByTestId("property-select-Choice").locator("input"),
  ).toHaveValue("First");
  expect(
    await page.evaluate(() => (window as any).dropdownTest.read().options),
  ).toEqual([{ name: "First", value: 0 }]);
});

test("reopening during loading keeps a single request in flight", async ({
  page,
}) => {
  await setup(page);
  const input = page.getByTestId("property-select-Choice").locator("input");
  await page.getByTestId("property-select-Choice-toggle").click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).dropdownTest.requests.length),
    )
    .toBe(1);
  await input.press("Escape");
  await page.getByTestId("property-select-Choice-toggle").click();
  await expect(page.getByText("Loading...", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => (window as any).dropdownTest.requests.length),
  ).toBe(1);
  await page.evaluate(() => (window as any).dropdownTest.releaseOptions());
  await expect(page.getByText("Fresh option", { exact: true })).toBeVisible();
});

test("typing and Tab during loading select from the fresh options after synchronisation", async ({
  page,
}) => {
  await setup(page);
  await page.evaluate(() => (window as any).dropdownTest.queueUnsentValue());
  const input = page.getByTestId("property-select-Choice").locator("input");
  await input.fill("Fresh");
  await input.press("Tab");
  await expect
    .poll(() => page.evaluate(() => (window as any).dropdownTest.events))
    .toEqual(["update"]);
  expect(
    await page.evaluate(() => (window as any).dropdownTest.read().canSave),
  ).toBe(false);
  await page.evaluate(() => {
    (window as any).dropdownTest.releaseUpdate();
    (window as any).dropdownTest.releaseOptions();
  });
  await expect
    .poll(() => page.evaluate(() => (window as any).dropdownTest.read().value))
    .toBe(2);
  expect(
    await page.evaluate(() => (window as any).dropdownTest.read().canSave),
  ).toBe(true);
});
