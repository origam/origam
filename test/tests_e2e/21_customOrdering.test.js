const { test, expect } = require("@playwright/test");
const { restoreAllDataTypesTable } = require("./dbTools");

const labelColumn = "refTagInputSourceId";
const labelLookupId = "991a8bec-5169-4506-9457-7f91c27bb5fd";
const labels = {
  "eef55cab-d66f-4828-b3bf-f27c7930858f": "Label1",
  "74ba6e7d-6d77-4268-9e73-601a71d8b385": "Label2",
  "b34bc298-cac4-46d6-b77c-31c838c4feb7": "Label3",
};

test.beforeAll(async () => {
  await restoreAllDataTypesTable();
});

async function getLabels(request, ordering) {
  const response = await request.post("/api/public/allDataWithFilter", {
    data: { filter: JSON.stringify([labelColumn, "nnull", null]), ordering },
  });
  expect(response.status()).toBe(200);
  const rows = (await response.json()).ROOT.AllDataTypes;
  return rows.map(row => labels[row[labelColumn]]);
}

test.describe("Modeled API endpoint with custom filters", () => {
  test("Should sort by the label when the ordering has a lookup ID", async ({ request }) => {
    const ordering = [{ columnId: labelColumn, direction: "ASC", lookupId: labelLookupId }];
    expect(await getLabels(request, ordering))
      .toEqual(["Label1", "Label1", "Label2", "Label2", "Label3", "Label3"]);
  });

  test("Should use the default sort set when there is no ordering", async ({ request }) => {
    expect(await getLabels(request))
      .toEqual(["Label1", "Label2", "Label2", "Label1", "Label3", "Label3"]);
  });
});
