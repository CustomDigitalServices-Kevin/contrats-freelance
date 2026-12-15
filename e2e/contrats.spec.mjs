import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.printCalls = 0;
    window.print = () => { window.printCalls++; };
  });
  await page.goto(new URL("../index.html", import.meta.url).href);
});

async function next(page) {
  await page.getByRole("button", { name: "Étape suivante" }).click();
}

async function service(page, price = "1000") {
  await next(page);
  await page.locator('#doc-choice input[value="prestation"]').check();
  await page.fill("#c-nom", "Studio Alpha");
  await page.fill("#c-siren", "123456789");
  await page.fill("#c-adresse", "2 rue du Port, Bordeaux");
  await page.fill("#c-representant", "Camille Martin");
  await page.fill("#fld-objet", "Audit de conformité");
  await page.fill("#fld-prix", price);
}

async function editPayment(page, text) {
  await page.click('[data-clause-edit="prixPaiement"]');
  await page.fill("[data-editor-text]", text);
  await page.click("[data-editor-apply]");
}

async function print(page, calls) {
  await page.click("#btn-print");
  expect(await page.evaluate(() => window.printCalls)).toBe(calls);
}

async function downloadParagraphs(page) {
  const pending = page.waitForEvent("download");
  await page.click("#btn-docx");
  const download = await pending;
  expect(download.suggestedFilename()).toMatch(/^prestation-studio-alpha-\d{4}-\d{2}-\d{2}\.docx$/);
  const zip = await readFile(await download.path());
  expect(zip.length).toBeGreaterThan(0);

  // The ZIP central directory stores the compressed size and local header offset.
  const entry = zip.lastIndexOf("word/document.xml") - 46;
  expect(entry).toBeGreaterThan(0);
  expect(zip.readUInt32LE(entry)).toBe(0x02014b50);
  const header = zip.readUInt32LE(entry + 42);
  const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
  const data = zip.subarray(start, start + zip.readUInt32LE(entry + 20));
  const xml = zip.readUInt16LE(entry + 10) === 8 ? inflateRawSync(data) : data;
  const paragraphs = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, "application/xml");
    return Array.from(doc.getElementsByTagNameNS("*", "p"), (p) => p.textContent);
  }, xml.toString("utf8"));
  expect(paragraphs.join("\n")).not.toMatch(/Cet article est personnalisé|Rétablir le modèle/);
  return paragraphs;
}

test("A completed service agreement prints and downloads as a populated DOCX", async ({ page }) => {
  await page.fill("#p-nom", "Alex Martin");
  await page.fill("#p-siren", "987654321");
  await page.fill("#p-adresse", "1 rue du Parc, Paris");
  await page.fill("#p-email", "alex@example.com");
  await page.fill("#p-telephone", "0102030405");
  await page.fill("#p-ville-tribunal", "Paris");
  await service(page);
  await page.fill("#fld-dureeFin", "2027-12-31");
  await page.fill("#fld-escompte", "2");
  await next(page);
  await expect(page.locator("#sheet")).toContainText("Audit de conformité");
  await print(page, 1);
  const text = (await downloadParagraphs(page)).join("\n");
  for (const value of ["Alex Martin EI", "Studio Alpha", "Camille Martin", "Audit de conformité", "1000 euros hors taxes"]) {
    expect(text).toContain(value);
  }
});

test("A customized article exports verbatim in separate paragraphs and can be restored", async ({ page }) => {
  await service(page);
  await next(page);
  const first = "Conseil S.A.S. facture 650 € HT par jour.";
  const second = "Le client valide le relevé d’heures & les frais.";
  await editPayment(page, first + "\n   \n" + second);
  await page.fill("#opt-delaiPaiement", "45");
  for (const id of ["#clause-notices", "#preview-notices"]) {
    await expect(page.locator(id)).toContainText("Prix et paiement");
    await expect(page.locator(id)).toContainText("Cet article est personnalisé");
    await expect(page.locator(id).getByRole("button", { name: /Rétablir le modèle/ })).toBeVisible();
  }
  const payment = page.locator("#sheet .article").filter({ hasText: "Prix et paiement" });
  await expect(payment.locator("p")).toHaveText([first, second]);
  const paragraphs = await downloadParagraphs(page);
  const index = paragraphs.findIndex((p) => p.endsWith("Prix et paiement"));
  expect(index).toBeGreaterThan(0);
  expect(paragraphs.slice(index + 1, index + 3)).toEqual([first, second]);
  await page.locator("#preview-notices").getByRole("button", { name: /Rétablir le modèle/ }).click();
  await expect(payment).toContainText("45 jours");
  await expect(payment).not.toContainText(first);
  await expect(page.locator(".article-notices button")).toHaveCount(0);
});

test("Applying an untouched article keeps parameter changes made while editing", async ({ page }) => {
  await service(page);
  await next(page);
  await page.click('[data-clause-edit="prixPaiement"]');
  await expect(page.locator("[data-editor-text]")).toHaveValue(/30 jours/);
  await page.fill("#opt-delaiPaiement", "45");
  await page.click("[data-editor-apply]");
  await expect(page.locator(".article-notices button")).toHaveCount(0);
  await expect(page.locator("#sheet")).toContainText("payables à 45 jours");
  expect((await downloadParagraphs(page)).join("\n")).toContain("payables à 45 jours");
});

test("A blank price blocks the default payment article but allows a custom daily rate", async ({ page }) => {
  await service(page, "");
  await next(page);
  await print(page, 0);
  await expect(page.locator("#fld-prix")).toBeFocused();
  await expect(page.locator("#field-errors")).toContainText("Prix de la prestation");
  await next(page);
  const rate = "Le Client règle 650 € HT par jour sur relevé mensuel.";
  await editPayment(page, rate);
  await print(page, 1);
  expect(await downloadParagraphs(page)).toContain(rate);
});

test("A 90-day setting blocks the model but only warns for a custom payment article", async ({ page }) => {
  await service(page);
  await next(page);
  await page.fill("#opt-delaiPaiement", "90");
  await print(page, 0);
  await expect(page.locator("#payment-error")).toContainText("60 jours");
  await expect(page.locator("#opt-delaiPaiement")).toBeFocused();
  await page.fill("#opt-delaiPaiement", "30");
  const terms = "Le prix de 1000 euros est payable à 30 jours.";
  await editPayment(page, terms);
  await page.fill("#opt-delaiPaiement", "90");
  await expect(page.locator("#preview-notices")).toContainText("60 jours");
  await expect(page.locator("#preview-notices a")).toHaveAttribute("href", /F23211$/);
  await expect(page.locator("#sheet")).toContainText(terms);
  await print(page, 1);
  expect(await downloadParagraphs(page)).toContain(terms);
});

test("The first NDA inherits only client details and appearance", async ({ page }) => {
  await service(page);
  await page.click('[data-tpl="moderne"]');
  await page.click('[data-color="#0f766e"]');
  await page.locator('#doc-choice input[value="nda"]').check();
  await expect(page.locator("#c-nom")).toHaveValue("Studio Alpha");
  await expect(page.locator("#c-siren")).toHaveValue("123456789");
  await expect(page.locator("#c-adresse")).toHaveValue("2 rue du Port, Bordeaux");
  await expect(page.locator("#c-representant")).toHaveValue("Camille Martin");
  await expect(page.locator("#sheet")).toHaveClass("tpl-moderne");
  await expect(page.locator("#s-colormode")).toHaveValue("custom");
  await expect(page.locator("#s-customcolor")).toHaveValue("#0f766e");
  await expect(page.locator("#fld-finalite")).toHaveValue("");
  await expect(page.locator("#sheet")).not.toContainText("Audit de conformité");
});

test("Service and NDA drafts retain independent clients, fields and edits after reload", async ({ page }) => {
  await service(page);
  await next(page);
  await editPayment(page, "Règlement à réception.");
  await page.click('[data-panel="3"] [data-nav="prev"]');
  await page.locator('#doc-choice input[value="nda"]').check();
  await page.fill("#c-nom", "Studio Beta");
  await page.fill("#fld-finalite", "Projet confidentiel");
  await page.reload();
  await page.locator('#doc-choice input[value="prestation"]').check();
  await expect(page.locator("#c-nom")).toHaveValue("Studio Alpha");
  await expect(page.locator("#fld-objet")).toHaveValue("Audit de conformité");
  await expect(page.locator("#fld-prix")).toHaveValue("1000");
  await expect(page.locator("#sheet")).toContainText("Règlement à réception.");
  await page.locator('#doc-choice input[value="nda"]').check();
  await expect(page.locator("#c-nom")).toHaveValue("Studio Beta");
  await expect(page.locator("#fld-finalite")).toHaveValue("Projet confidentiel");
  await expect(page.locator("#sheet")).not.toContainText("Règlement à réception.");
});

test("Document cards support Tab, Space and arrow keys", async ({ page }) => {
  await page.locator('[data-panel="1"] [data-nav="next"]').press("Enter");
  await page.keyboard.press("Tab");
  const choices = page.locator("#doc-choice").getByRole("radio");
  await expect(choices).toHaveCount(3);
  await expect(choices.nth(0)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(choices.nth(0)).toBeChecked();
  await page.keyboard.press("ArrowRight");
  await expect(choices.nth(1)).toBeFocused();
  await expect(choices.nth(1)).toBeChecked();
  await expect(page.locator("#fld-objet")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(choices.nth(2)).toBeChecked();
  await expect(page.locator("#fld-finalite")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.locator("#c-nom")).toBeFocused();
});
