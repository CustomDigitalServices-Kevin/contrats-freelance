"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const templates = require("../clauses.js");
const html = readFileSync(join(__dirname, "../index.html"), "utf8");
const script = html.split("<script>")[1].split("</script>")[0];

// Run the inline controller with in-memory storage and only the DOM operations
// used by the editor. Chromium covers native navigation and layout separately.
function editor(saved, storage = new Map()) {
  if (saved) storage.set("contratsgen_state", JSON.stringify(saved));
  const nodes = new Map();
  const document = new EventTarget();
  class Element extends EventTarget {
    children = [];
    dataset = {};
    style = { setProperty: (key, value) => { this.style[key] = value; } };
    classList = { toggle: (key, on) => { this[key] = on; } };
    value = "";
    focus() { document.activeElement = this; }
    appendChild(child) { this.children.push(child); }
    getAttribute(name) { return name === "data-clause-edit" ? this.dataset.clauseEdit : null; }
    closest(selector) { return selector === "[data-clause-row]" ? this.row : null; }
    insertAdjacentElement(position, child) {
      assert.equal(position, "afterend");
      this.nextElementSibling = child;
    }
    querySelectorAll(selector) { return this.children.filter((child) => child.className === selector.slice(1)); }
    querySelector(selector) {
      if (!this.controls) this.controls = new Map();
      if (!this.controls.has(selector)) this.controls.set(selector, new Element());
      return this.controls.get(selector);
    }
  }
  const get = (id) => {
    if (!nodes.has(id)) nodes.set(id, new Element());
    return nodes.get(id);
  };
  document.getElementById = get;
  document.createElement = () => new Element();
  let buttons = [];
  document.querySelectorAll = (selector) => {
    if (selector === "[data-clause-edit]") {
      buttons = [];
      for (const host of ["core", "included", "optional"]) {
        const markup = get("doc-clauses-" + host).innerHTML;
        for (const match of markup.matchAll(/<button[^>]*data-clause-edit="([^"]+)"[^>]*>/g)) {
          const button = new Element();
          button.dataset.clauseEdit = match[1];
          button.disabled = match[0].includes("disabled");
          button.row = new Element();
          buttons.push(button);
        }
      }
      return buttons;
    }
    if (selector.startsWith("[data-clause-edit=")) {
      return buttons.filter((button) => selector === '[data-clause-edit="' + button.dataset.clauseEdit + '"]');
    }
    return [...nodes.values()].filter((el) => el.className === selector.slice(1));
  };
  document.querySelector = (selector) => document.querySelectorAll(selector)[0] || null;
  const window = new EventTarget();
  window.CONTRATS_TEMPLATES = templates;
  const selection = new Set();
  window.getSelection = () => ({ containsNode: (node) => selection.has(node) });
  window.print = () => { window.printed = true; };
  const context = {
    document, window, console,
    localStorage: { getItem: (key) => storage.get(key), setItem: (key, value) => storage.set(key, value) }
  };
  // Expose the controller's existing actions without changing the shipped page.
  vm.runInNewContext(script.slice(0, script.lastIndexOf("});")) + `
    window.actions = { selectDocument, goToStep, originalClauseText, buildDocumentOutput, state };
  });`, context);
  document.dispatchEvent(new Event("DOMContentLoaded"));
  return { ...window.actions, get, document, window, selection, storage };
}

const legacy = {
  documentId: "prestation", step: 2, client: { nom: "Studio" },
  fields: { objet: "Audit", prix: "250" }, options: { delaiPaiement: 42 },
  clauses: { garantie: false }, customClauses: [{ title: "Test", text: "Alpha" }]
};

test("Legacy drafts survive document switches and reloads", () => {
  const app = editor({ ...legacy, drafts: { nda: { fields: { finalite: "Alpha" } } },
    clauseOverrides: { "nda:restitution": "Legacy edit" } });
  app.selectDocument("nda");
  assert.equal(app.state.fields.finalite, "Alpha");
  assert.equal(article(app, "restitution"), "Legacy edit");
  inputValue(app, "fld-finalite", "Projet");
  app.selectDocument("cgv");
  const restored = editor(undefined, app.storage);
  restored.selectDocument("prestation");
  assert.equal(restored.state.fields.objet, "Audit");
  assert.equal(restored.state.fields.prix, "250");
  assert.equal(restored.state.client.nom, "Studio");
  assert.equal(restored.state.options.delaiPaiement, 42);
  assert.equal(restored.state.clauses.garantie, false);
  assert.equal(restored.state.customClauses[0].text, "Alpha");
  restored.selectDocument("nda");
  assert.equal(restored.state.fields.finalite, "Projet");
  assert.equal(article(restored, "restitution"), "Legacy edit");
});

test("Custom clause inputs follow the selected draft", () => {
  const app = editor(legacy);
  const host = app.get("custom-clauses");
  assert.match(host.innerHTML, /Alpha/);
  app.selectDocument("nda");
  assert.doesNotMatch(host.innerHTML, /data-custom-field|Alpha/);
  app.selectDocument("prestation");
  assert.match(host.innerHTML, /Alpha/);
});

test("Required fields block navigation and all document exports", () => {
  const app = editor({ ...legacy, fields: { objet: "  ", prix: "" } });
  app.goToStep(3);
  assert.equal(app.state.step, 2);
  assert.match(app.get("field-errors").textContent, /Objet de la mission/);
  assert.doesNotMatch(app.get("field-errors").textContent, /Prix de la prestation/);
  assert.equal(app.document.activeElement, app.get("fld-objet"));
  for (const id of ["btn-print", "btn-docx"]) {
    app.state.step = 3;
    app.get(id).dispatchEvent(new Event("click"));
    assert.equal(app.state.step, 2);
    assert.match(app.get("field-errors").textContent, /Objet de la mission.*Prix de la prestation/);
    assert.equal(app.document.activeElement, app.get("fld-objet"));
  }
  assert.equal(app.window.printed, undefined);
  const copy = new Event("copy", { cancelable: true });
  app.selection.add(app.get("sheet"));
  app.document.dispatchEvent(copy);
  assert.ok(copy.defaultPrevented);
  app.selectDocument("nda");
  app.goToStep(3);
  assert.equal(app.document.activeElement, app.get("fld-finalite"));
  app.get("fld-finalite").value = "Audit";
  app.get("fld-finalite").dispatchEvent(new Event("input"));
  app.goToStep(3);
  assert.equal(app.state.step, 3);
});

test("Excessive saved delays show the official link and prevent printing", () => {
  const app = editor({ ...legacy, step: 3, options: { delaiPaiement: 90 } });
  app.get("btn-print").dispatchEvent(new Event("click"));
  assert.equal(app.window.printed, undefined);
  assert.equal(app.document.activeElement, app.get("opt-delaiPaiement"));
  assert.match(app.get("payment-error").innerHTML, /60 jours.*https:\/\/entreprendre\.service-public\.gouv\.fr\/vosdroits\/F23211/);
  assert.doesNotMatch(app.get("sheet").innerHTML, /90 jours/);
  const mode = app.get("opt-paymentMode");
  mode.value = "monthEnd";
  mode.dispatchEvent(new Event("input"));
  assert.equal(app.get("opt-delaiPaiement").disabled, true);
  assert.match(app.get("sheet").innerHTML, /45 jours fin de mois/);
  app.get("btn-print").dispatchEvent(new Event("click"));
  assert.equal(app.window.printed, true);
});

test("The preview emphasizes exclusive jurisdiction only after confirmation", () => {
  const app = editor(legacy);
  const mode = app.get("opt-commercialParties");
  assert.doesNotMatch(app.get("sheet").innerHTML, /compétence exclusive/);
  mode.value = "yes";
  mode.dispatchEvent(new Event("input"));
  assert.match(app.get("sheet").innerHTML, /<strong>[^<]*compétence exclusive[^<]*<\/strong>/);
  assert.equal(app.buildDocumentOutput(templates.documents.prestation).sections.at(-1).bold, true);
});

test("The provider header uses the individual business name without changing the profile", () => {
  const app = editor(legacy);
  app.get("p-statut").value = "micro";
  app.get("p-nom").value = "Alex Martin";
  app.get("p-nom").dispatchEvent(new Event("input"));
  assert.match(app.get("sheet").innerHTML, /class="name">Alex Martin EI<\/div>/);
  assert.equal(app.get("p-nom").value, "Alex Martin");
  inputValue(app, "p-nom", "Camille Martin entrepreneur individuel");
  assert.match(app.get("sheet").innerHTML, /class="name">Camille Martin entrepreneur individuel<\/div>/);
});

test("Document cards form one native radio group", () => {
  const app = editor(legacy);
  const cards = app.get("doc-choice").children;
  assert.equal(cards.length, 3);
  for (const card of cards) {
    assert.match(card.innerHTML, /<input type="radio" name="document"/);
    assert.equal(card.innerHTML.includes("checked"), card.dataset.docId === "prestation");
  }
  chooseDocument(app, "nda");
  assert.equal(app.state.documentId, "nda");
  assert.match(app.get("doc-fields").innerHTML, /fld-finalite/);
  assert.match(app.get("sheet").innerHTML, /Accord de confidentialité/);
});

test("Embedded option buttons edit the full article and leave unchanged models live", () => {
  for (const [documentId, id, parent, pattern] of [
    ["prestation", "exclusivite", "independance", /exclusivité/],
    ["prestation", "horairesImposes", "independance", /horaires/],
    ["nda", "reciproque", "parties", /Accord est réciproque/]
  ]) {
    const app = editor({ documentId, clauses: { [id]: true } });
    const original = article(app, parent);
    assert.match(original, pattern);
    const panel = openEditor(app, id);
    assert.equal(panel.querySelector("[data-editor-text]").value, original);
    applyEdit(panel, original);
    assert.deepEqual(Object.keys(app.state.clauseOverrides), []);
    toggleClause(app, id, false);
    assert.doesNotMatch(article(app, parent), pattern);
    toggleClause(app, id, true);
    applyEdit(openEditor(app, id), "Replacement");
    toggleClause(app, id, false);
    assert.equal(article(app, parent), "Replacement");
  }
});

test("Offline installation lists the three files together", () => {
  const readme = readFileSync(join(__dirname, "../README.md"), "utf8");
  assert.doesNotMatch(readme, /un seul fichier/i);
  assert.match(readme, /index\.html.*clauses\.js.*docx\.min\.js/s);
});

function openEditor(app, id) {
  const button = app.document.querySelector('[data-clause-edit="' + id + '"]');
  assert.ok(button && !button.disabled, id);
  const row = button.closest("[data-clause-row]");
  const previous = row.nextElementSibling;
  button.dispatchEvent(new Event("click"));
  assert.ok(row.nextElementSibling, id);
  assert.notEqual(row.nextElementSibling, previous);
  return row.nextElementSibling;
}

function applyEdit(panel, text) {
  panel.querySelector("[data-editor-text]").value = text;
  panel.querySelector("[data-editor-apply]").dispatchEvent(new Event("click"));
}

function chooseDocument(app, id) {
  const card = app.get("doc-choice").children.find((item) => item.dataset.docId === id);
  const radio = card.querySelector("input");
  radio.checked = true;
  radio.dispatchEvent(new Event("change"));
}

function toggleClause(app, id, checked) {
  const input = app.get("clause-" + id);
  input.checked = checked;
  input.dispatchEvent(new Event("change"));
}

function changeOption(app, id, value) {
  inputValue(app, "opt-" + id, value);
}

function inputValue(app, id, value) {
  const input = app.get(id);
  input.value = value;
  input.dispatchEvent(new Event("input"));
}

function article(app, id) {
  const doc = templates.documents[app.state.documentId];
  return app.buildDocumentOutput(doc).sections.find((s) => s.clauseId === id).paragraphs.join("\n\n");
}

function checkNotice(app, id, label, detail) {
  const message = "Cet article est personnalisé : il ne suit plus les champs du formulaire ni les options. Relisez-le avant d'exporter.";
  for (const host of ["clause-notices", "preview-notices"]) {
    const markup = app.get(host).innerHTML;
    assert.ok(markup.includes(message));
    assert.ok(markup.includes('data-restore="' + id + '"'));
    assert.match(markup, /Rétablir le modèle/);
    assert.match(markup, label);
    assert.match(markup, detail);
  }
  assert.ok(!app.get("sheet").innerHTML.includes(message));
  assert.ok(!JSON.stringify(app.buildDocumentOutput(templates.documents[app.state.documentId])).includes(message));
}

test("Edited jurisdiction stays intact until the model is restored", () => {
  for (const documentId of ["prestation", "nda", "cgv"]) {
    const app = editor({ ...legacy, documentId });
    changeOption(app, "commercialParties", "yes");
    const text = article(app, "droitApplicable") + " Les parties privilégient un échange écrit.";
    applyEdit(openEditor(app, "droitApplicable"), text);
    changeOption(app, "commercialParties", "no");
    assert.equal(article(app, "droitApplicable"), text);
    assert.equal(openEditor(app, "droitApplicable").querySelector("[data-editor-text]").value, text);
    assert.match(app.get("sheet").innerHTML, /compétence exclusive.*échange écrit/);
    checkNotice(app, "droitApplicable", /Droit applicable et juridiction/, /ancienne clause de compétence/i);
    app.get("preview-notices").querySelector('[data-restore="droitApplicable"]').dispatchEvent(new Event("click"));
    assert.match(article(app, "droitApplicable"), /règles de droit commun/);
    assert.equal(app.get("clause-notices").innerHTML, "");
    assert.equal(editor(undefined, app.storage).state.clauseOverrides[documentId + ":droitApplicable"], undefined);
  }
});

test("Legacy payment edits survive delay and mode changes with a warning", () => {
  for (const [documentId, id] of [["prestation", "prixPaiement"], ["cgv", "conditionsReglement"]]) {
    const old = editor({ ...legacy, documentId }).originalClauseText(id)
      .replace("42 jours", "90 jours").replace("L441-10", "L441-1");
    const app = editor({ ...legacy, documentId, options: { delaiPaiement: 90 },
      clauseOverrides: { [documentId + ":" + id]: old + "\n\nLe paiement s'effectue par virement." } });
    changeOption(app, "delaiPaiement", "30");
    const expected = old + "\n\nLe paiement s'effectue par virement.";
    assert.equal(article(app, id), expected);
    assert.equal(openEditor(app, id).querySelector("[data-editor-text]").value, expected);
    for (const mode of ["periodic", "monthEnd"]) {
      changeOption(app, "paymentMode", mode);
      assert.equal(article(app, id), expected);
      assert.match(app.get("sheet").innerHTML, /90 jours.*L441-1\b/);
      checkNotice(app, id, /Prix et paiement|Conditions de règlement/, /L441-1\b/);
    }
  }
});

test("Legacy parent edits keep each embedded paragraph once across option changes", () => {
  for (const [documentId, parent, ids] of [
    ["prestation", "independance", ["exclusivite", "horairesImposes"]],
    ["nda", "parties", ["reciproque"]]
  ]) {
    const clauses = Object.fromEntries(ids.map((id) => [id, true]));
    const original = editor({ ...legacy, documentId, clauses });
    const embedded = article(original, parent).split("\n\n").slice(-ids.length);
    const old = article(original, parent) + "\n\nLe client fournit les accès.";
    const app = editor({ ...legacy, documentId, clauses,
      clauseOverrides: { [documentId + ":" + parent]: old } });
    for (const paragraph of embedded) {
      assert.equal(article(app, parent).split(paragraph).length, 2);
    }
    for (const id of ids) {
      const input = app.get("clause-" + id);
      input.checked = false;
      input.dispatchEvent(new Event("change"));
    }
    const restored = editor(undefined, app.storage);
    assert.equal(article(restored, parent), old);
    assert.equal(openEditor(restored, parent).querySelector("[data-editor-text]").value, old);
  }
});

test("Headers normalize dashes while customized articles retain the original punctuation", () => {
  const app = editor({ ...legacy, client: { nom: "Studio \u2014 Paris" },
    clauseOverrides: { "prestation:forceMajeure": "Exemple \u2014 suite" } });
  assert.match(app.get("sheet").innerHTML, /class="name">Studio · Paris</);
  assert.equal(article(app, "forceMajeure"), "Exemple \u2014 suite");
  assert.equal(app.state.client.nom, "Studio \u2014 Paris");
  assert.equal(app.state.clauseOverrides["prestation:forceMajeure"], "Exemple \u2014 suite");
});

test("Missing DOCX support remains visible after selecting a document", () => {
  const app = editor({ step: 2 });
  app.selectDocument("cgv");
  app.goToStep(3);
  assert.match(app.get("docx-status").textContent, /Export DOCX indisponible.*DOCX export unavailable/);
});

test("The privacy notice distinguishes offline generation from external help", () => {
  const readme = readFileSync(join(__dirname, "../README.md"), "utf8");
  assert.doesNotMatch(readme, /(?:aucune|zéro) requête\s+réseau au runtime/i);
  assert.match(readme, /Service Public.*site externe/);
  assert.match(readme, /Service Public.*external site/);
});

test("Invalid payment terms leave unrelated clause editors usable", () => {
  const app = editor({ ...legacy, step: 3, options: { delaiPaiement: 90 } });
  const panel = openEditor(app, "forceMajeure");
  const area = panel.querySelector("[data-editor-text]");
  assert.match(area.value, /force majeure/i);
  area.value += " Ajout manuel.";
  panel.querySelector("[data-editor-apply]").dispatchEvent(new Event("click"));
  app.get("btn-print").dispatchEvent(new Event("click"));
  assert.equal(app.window.printed, undefined);
  changeOption(app, "delaiPaiement", "30");
  assert.match(article(app, "forceMajeure"), /Ajout manuel\./);
});

test("Tabs opened before editing retain both document drafts", () => {
  const first = editor();
  const second = editor(undefined, first.storage);
  chooseDocument(first, "prestation");
  inputValue(first, "fld-objet", "Audit");
  inputValue(first, "fld-prix", "500");
  applyEdit(openEditor(first, "forceMajeure"), "First edit");
  chooseDocument(second, "nda");
  inputValue(second, "fld-finalite", "Projet Alpha");
  applyEdit(openEditor(second, "definition"), "Second edit");
  const reopened = editor(undefined, first.storage);
  chooseDocument(reopened, "prestation");
  assert.equal(reopened.state.fields.objet, "Audit");
  assert.equal(reopened.state.fields.prix, "500");
  assert.equal(article(reopened, "forceMajeure"), "First edit");
  chooseDocument(reopened, "nda");
  assert.equal(reopened.state.fields.finalite, "Projet Alpha");
  assert.equal(article(reopened, "definition"), "Second edit");
});

test("Completing required fields leaves customized articles unchanged", () => {
  for (const [documentId, id, key, value, expected] of [
    ["prestation", "prixPaiement", "prix", "500", /pour un prix de 500 euros hors taxes/],
    ["prestation", "objet", "objet", "Audit", /mission suivante : Audit\./],
    ["nda", "definition", "finalite", "Projet Alpha", /projet suivant : Projet Alpha\./]
  ]) {
    const saved = { ...legacy, documentId, fields: { ...legacy.fields, [key]: "" } };
    const blank = editor(saved).originalClauseText(id);
    const app = editor({ ...saved, clauseOverrides: { [documentId + ":" + id]: blank + "\n\nPaiement par virement." } });
    inputValue(app, "fld-" + key, value);
    app.goToStep(3);
    assert.equal(app.state.step, 3);
    assert.equal(article(app, id), blank + "\n\nPaiement par virement.");
    assert.match(article(app, id), /Paiement par virement\./);
    assert.doesNotMatch(app.get("sheet").innerHTML, expected);
  }
});

test("Decimal legacy payment periods remain in the stored text with a warning", () => {
  for (const [documentId, id] of [["cgv", "conditionsReglement"], ["prestation", "prixPaiement"]]) {
    const old = editor({ ...legacy, documentId }).originalClauseText(id)
      .replace("42 jours", "90.5 jours").replace("L441-10", "L441-1");
    const app = editor({ ...legacy, documentId, options: { delaiPaiement: 90.5 },
      clauseOverrides: { [documentId + ":" + id]: old + "\n\nPaiement par virement." } });
    changeOption(app, "delaiPaiement", "30");
    assert.equal(article(app, id), old + "\n\nPaiement par virement.");
    checkNotice(app, id, /Prix et paiement|Conditions de règlement/, /L441-1\b/);
    assert.match(article(app, id), /Paiement par virement\./);
  }
});

test("Exclusive jurisdiction with a typographic apostrophe is flagged without rewriting", () => {
  const app = editor(legacy);
  inputValue(app, "p-ville-tribunal", "Paris");
  changeOption(app, "commercialParties", "yes");
  const panel = openEditor(app, "droitApplicable");
  const text = panel.querySelector("[data-editor-text]").value;
  assert.match(text, /d'appel/);
  applyEdit(panel, text.replace("d'appel", "d’appel"));
  changeOption(app, "commercialParties", "no");
  assert.equal(article(app, "droitApplicable"), text.replace("d'appel", "d’appel"));
  checkNotice(app, "droitApplicable", /juridiction/, /ancienne clause de compétence/i);
});

test("Legacy introductions flag missing EI and outdated exclusions without replacing text", () => {
  for (const documentId of ["cgv", "prestation", "nda"]) {
    const source = editor({ ...legacy, documentId });
    inputValue(source, "p-nom", "Alex Martin");
    const old = source.originalClauseText("parties").replace("Alex Martin EI,", "Alex Martin,")
      .replace(/, sans préjudice des dispositions d'ordre public applicables[^.]+\./,
        " et exclut toute application des dispositions protectrices du droit de la consommation.");
    const profile = new Map([["contratsgen_profile", source.storage.get("contratsgen_profile")]]);
    const app = editor({ ...legacy, documentId,
      clauseOverrides: { [documentId + ":parties"]: old + "\n\nLes échanges se font par écrit." } }, profile);
    assert.equal(article(app, "parties"), old + "\n\nLes échanges se font par écrit.");
    checkNotice(app, "parties", /Parties|Objet et champ/, /mention EI/);
    if (documentId !== "nda") assert.match(app.get("preview-notices").innerHTML, /exclusion totale du droit de la consommation/i);
  }
});

test("Editing reciprocal NDA parties keeps the complete reciprocal article when switched off", () => {
  const app = editor({ documentId: "nda", fields: { finalite: "Projet" } });
  toggleClause(app, "reciproque", true);
  const panel = openEditor(app, "parties");
  const saved = article(app, "parties") + "\n\nLes échanges se font par écrit.";
  applyEdit(panel, saved);
  toggleClause(app, "reciproque", false);
  const text = article(app, "parties");
  assert.equal(text, saved);
  assert.match(text, /Accord est réciproque/);
  assert.match(text, /Les échanges se font par écrit\./);
});

test("A negotiated schedule replaces the whole legacy article without added hours", () => {
  const saved = { ...legacy, clauses: { horairesImposes: true } };
  const paragraphs = article(editor(saved), "independance").split("\n\n");
  for (const hours of ["Les interventions ont lieu le mardi matin, de 9 h à 12 h.",
    paragraphs.at(-1).replace("selon des horaires déterminés par le Client", "de 9 h à 12 h")]) {
    const old = [...paragraphs.slice(0, -1), hours, "Ajout manuel."].join("\n\n");
    const app = editor({ ...saved, clauseOverrides: { "prestation:independance": old } });
    assert.equal(article(app, "independance"), old);
    assert.equal(openEditor(app, "horairesImposes").querySelector("[data-editor-text]").value, old);
    toggleClause(app, "horairesImposes", false);
    assert.equal(article(editor(undefined, app.storage), "independance"), old);
  }
});

test("Mandatory payment clauses display their bilingual help", () => {
  for (const [documentId, id] of [["cgv", "conditionsReglement"], ["prestation", "prixPaiement"]]) {
    const app = editor({ ...legacy, documentId });
    const help = templates.documents[documentId].clauses.find((clause) => clause.id === id).help;
    assert.ok(app.get("doc-clauses-core").innerHTML.includes(help.replaceAll("'", "&#39;")));
  }
});

test("An applied price edit overrides the initial field value", () => {
  const app = editor({ ...legacy, fields: { objet: "Audit", prix: "1000" } });
  const panel = openEditor(app, "prixPaiement");
  applyEdit(panel, panel.querySelector("[data-editor-text]").value.replace("1000 euros", "800 euros"));
  for (const text of [app.get("sheet").innerHTML, article(app, "prixPaiement")]) {
    assert.match(text, /pour un prix de 800 euros hors taxes/);
    assert.doesNotMatch(text, /1000 euros/);
  }
});

test("A meeting commitment stays in the independence article after reload", () => {
  const app = editor(legacy);
  const panel = openEditor(app, "independance");
  const note = "Le Prestataire convient d’assurer sa présence au comité de suivi mensuel.";
  applyEdit(panel, panel.querySelector("[data-editor-text]").value + "\n\n" + note);
  const before = article(app, "independance");
  assert.ok(before.includes(note));
  assert.equal(article(editor(undefined, app.storage), "independance"), before);
});

test("A legacy unilateral NDA retains only the saved allocation of roles", () => {
  const roles = "Le présent Accord est unilatéral : le Prestataire agit en qualité de Partie Divulgatrice et le Client en qualité de Partie Réceptrice.";
  const app = editor({ documentId: "nda", fields: { finalite: "Projet" },
    clauseOverrides: { "nda:parties": "Entre les parties.\n\n" + roles } });
  const text = article(app, "parties");
  assert.ok(text.includes(roles));
  assert.equal(text.match(/Partie Divulgatrice/g).length, 1);
  assert.doesNotMatch(text, /le Client agit en qualité de Partie Divulgatrice/);
});

test("A price and a color edited in separate tabs survive in either order", () => {
  for (const colorFirst of [false, true]) {
    const first = editor(legacy);
    const second = editor(undefined, first.storage);
    const price = () => inputValue(first, "fld-prix", "800");
    const color = () => inputValue(second, "s-customcolor", "#008877");
    for (const edit of colorFirst ? [color, price] : [price, color]) edit();
    const restored = editor(undefined, first.storage);
    assert.equal(restored.state.fields.prix, "800");
    assert.equal(restored.state.colorMode, "custom");
    assert.equal(restored.state.customColor, "#008877");
  }
});

test("An inactive legacy draft retains the representative title when the client is entered again", () => {
  const client = { nom: "Alpha SARL", adresse: "Rue Alpha", siren: "111222333", representant: "Camille Martin" };
  const old = article(editor({ ...legacy, client }), "parties")
    .replace("Camille Martin", "Camille Martin, présidente de la société") + "\n\nÉchanges par écrit.";
  const app = editor({ documentId: "nda", clauseOverrides: { "prestation:parties": old } });
  chooseDocument(app, "prestation");
  for (const [field, value] of Object.entries(client)) inputValue(app, "c-" + field, value);
  inputValue(app, "fld-objet", "Audit");
  inputValue(app, "fld-prix", "500");
  assert.equal(article(app, "parties"), old);
  assert.match(app.get("sheet").innerHTML, /Camille Martin, présidente de la société/);
  inputValue(app, "c-nom", "Beta SAS");
  assert.equal(article(editor(undefined, app.storage), "parties"), old);
});

test("An optional audit price stays independent of the form after reload", () => {
  const app = editor({ ...legacy, fields: { objet: "Audit", prix: "1000" }, options: { modaliteFacturation: "regie" } });
  const text = "Facturation au relevé d’heures.\n\nEn option, le Client commande un audit pour un prix de 1000 euros hors taxes.";
  applyEdit(openEditor(app, "prixPaiement"), text);
  const reopened = editor(undefined, app.storage);
  inputValue(reopened, "fld-prix", "1250");
  assert.equal(article(reopened, "prixPaiement"), text);
  assert.equal(openEditor(reopened, "prixPaiement").querySelector("[data-editor-text]").value, text);
  checkNotice(reopened, "prixPaiement", /Prix et paiement/, /prix du formulaire.*absent/i);
});

test("A freeform unilateral NDA does not gain a second allocation of roles", () => {
  const app = editor({ documentId: "nda", fields: { finalite: "Projet" } });
  const text = "Le Prestataire communique les informations confidentielles. Le Client les reçoit et les protège.";
  applyEdit(openEditor(app, "parties"), text);
  assert.equal(article(app, "parties"), text);
  toggleClause(app, "reciproque", true);
  assert.equal(article(app, "parties"), text);
  toggleClause(app, "reciproque", false);
  assert.equal(article(editor(undefined, app.storage), "parties"), text);
});

test("Changing payment mode in a second tab preserves the latest price", () => {
  for (const modeFirst of [false, true]) {
    const first = editor({ ...legacy, fields: { objet: "Audit", prix: "1000" } });
    const second = editor(undefined, first.storage);
    const price = () => inputValue(first, "fld-prix", "1450");
    const mode = () => changeOption(second, "paymentMode", "monthEnd");
    for (const edit of modeFirst ? [mode, price] : [price, mode]) edit();
    const text = article(editor(undefined, first.storage), "prixPaiement");
    assert.match(text, /1450 euros/);
    assert.match(text, /45 jours fin de mois/);
  }
});

test("Applying a conflicting payment period or court keeps the submitted text", () => {
  for (const [id, from, to] of [["conditionsReglement", "30 jours", "15 jours"],
    ["prixPaiement", "30 jours", "15 jours"], ["droitApplicable", "Paris", "Lyon"]]) {
    const app = editor({ documentId: id === "prixPaiement" ? "prestation" : "cgv",
      fields: legacy.fields, options: { commercialParties: "yes" } });
    inputValue(app, "p-ville-tribunal", "Paris");
    const panel = openEditor(app, id);
    const area = panel.querySelector("[data-editor-text]");
    assert.ok(area.value.includes(from));
    const edited = area.value.replace(from, to);
    applyEdit(panel, edited);
    assert.equal(article(app, id), edited);
    assert.equal(app.state.clauseOverrides[app.state.documentId + ":" + id], edited);
    assert.equal(openEditor(app, id).querySelector("[data-editor-text]").value, edited);
  }
});

test("A paragraph break before the risk notice does not duplicate legacy working hours", () => {
  const saved = { ...legacy, clauses: { horairesImposes: true } };
  const old = article(editor(saved), "independance").replace(". Les parties reconnaissent", ".\n\nLes parties reconnaissent");
  const app = editor({ ...saved, clauseOverrides: { "prestation:independance": old } });
  assert.equal(article(app, "independance").match(/horaires déterminés/g).length, 1);
  toggleClause(app, "horairesImposes", false);
  assert.equal(article(app, "independance"), old);
});

test("A legacy calendar day clause keeps the saved payment period", () => {
  const old = article(editor(legacy), "prixPaiement").replace("42 jours", "90 jours calendaires")
    .replace("L441-10", "L441-1");
  const app = editor({ ...legacy, options: { delaiPaiement: 90 },
    clauseOverrides: { "prestation:prixPaiement": old + "\n\nPaiement par virement." } });
  changeOption(app, "delaiPaiement", "30");
  const text = article(app, "prixPaiement");
  assert.equal(text, old + "\n\nPaiement par virement.");
  checkNotice(app, "prixPaiement", /Prix et paiement/, /L441-1\b/);
  assert.match(text, /Paiement par virement/);
});

test("A legacy exclusive court clause keeps its restriction to payment disputes", () => {
  const source = editor({ ...legacy, options: { commercialParties: "yes" } });
  inputValue(source, "p-ville-tribunal", "Bordeaux");
  const short = article(source, "droitApplicable").split(", y compris")[0];
  assert.match(short, /compétence exclusive.*Bordeaux/);
  for (const ending of [".", " aux litiges concernant le paiement."]) {
    const old = short + ending + "\n\nAjout manuel.";
    const app = editor({ ...legacy, clauseOverrides: { "prestation:droitApplicable": old } });
    assert.equal(article(app, "droitApplicable"), old);
    changeOption(app, "commercialParties", "yes");
    assert.equal(article(app, "droitApplicable"), old);
    checkNotice(app, "droitApplicable", /juridiction/, /ancienne clause de compétence/i);
  }
});

test("A title added to the client representative survives applying and reloading", () => {
  for (const documentId of ["prestation", "nda"]) {
    const app = editor({ ...legacy, documentId, client: { nom: "Studio", representant: "Camille Martin" } });
    const panel = openEditor(app, "parties");
    const title = "Camille Martin, présidente de la société";
    applyEdit(panel, panel.querySelector("[data-editor-text]").value.replace("Camille Martin", title));
    for (const draft of [app, editor(undefined, app.storage)]) {
      assert.ok(article(draft, "parties").includes(title));
      assert.ok(draft.get("sheet").innerHTML.includes(title));
    }
  }
});

test("Enabling maintenance in another tab preserves the latest price", () => {
  const first = editor({ ...legacy, fields: { objet: "Audit", prix: "1000" } });
  const second = editor(undefined, first.storage);
  inputValue(first, "fld-prix", "1450");
  toggleClause(second, "maintenanceSupport", true);
  const restored = editor(undefined, first.storage);
  assert.match(article(restored, "prixPaiement"), /1450 euros/);
  assert.match(article(restored, "maintenanceSupport"), /maintenance ou de support/);
});

test("Periods in a company name never split the customized NDA roles", () => {
  const app = editor({ documentId: "nda", fields: { finalite: "Projet" } });
  const roles = "Le présent Accord est unilatéral : Conseil S.A.S. (le Prestataire) agit en qualité de Partie Divulgatrice et le Client en qualité de Partie Réceptrice.";
  const first = openEditor(app, "parties");
  const text = first.querySelector("[data-editor-text]").value.split("\n\n")[0] + "\n\n" + roles;
  applyEdit(first, text);
  toggleClause(app, "reciproque", true);
  const second = openEditor(app, "parties");
  assert.equal(second.querySelector("[data-editor-text]").value, text);
  const signed = text + "\n\nLes signatures se font par voie électronique.";
  applyEdit(second, signed);
  assert.equal(article(app, "parties"), signed);
  toggleClause(app, "reciproque", false);
  for (const draft of [app, editor(undefined, app.storage)]) assert.equal(article(draft, "parties"), signed);
});

test("A matching legacy price stays fixed once the article is customized", () => {
  const saved = { ...legacy, fields: { objet: "Audit", prix: "1000" } };
  const old = article(editor(saved), "prixPaiement") + "\n\nPaiement par virement.";
  const app = editor({ ...saved, clauseOverrides: { "prestation:prixPaiement": old } });
  inputValue(app, "fld-prix", "1250");
  for (const draft of [app, editor(undefined, app.storage)]) {
    const text = article(draft, "prixPaiement");
    assert.equal(text, old);
    checkNotice(draft, "prixPaiement", /Prix et paiement/, /prix du formulaire.*absent/i);
    assert.match(text, /Paiement par virement/);
  }
});

test("Only a customized payment article allows exporting a service without a total price", () => {
  const app = editor({ ...legacy, fields: { objet: "Audit", prix: "" } });
  app.goToStep(3);
  assert.equal(app.state.step, 3);
  app.get("btn-print").dispatchEvent(new Event("click"));
  assert.equal(app.window.printed, undefined);
  assert.equal(app.document.activeElement, app.get("fld-prix"));
  app.goToStep(3);
  const text = "Le Client règle 650 € HT par jour sur relevé mensuel.";
  applyEdit(openEditor(app, "prixPaiement"), text);
  const restored = editor(undefined, app.storage);
  assert.equal(restored.state.step, 3);
  restored.get("btn-print").dispatchEvent(new Event("click"));
  assert.equal(restored.window.printed, true);
  assert.equal(article(restored, "prixPaiement"), text);
  restored.get("clause-notices").querySelector('[data-restore="prixPaiement"]').dispatchEvent(new Event("click"));
  restored.get("btn-docx").dispatchEvent(new Event("click"));
  assert.equal(restored.document.activeElement, restored.get("fld-prix"));
});

test("An excessive delay warns without blocking an edited payment article", () => {
  for (const [documentId, id] of [["cgv", "conditionsReglement"], ["prestation", "prixPaiement"]]) {
    const text = "Les factures sont payables à 30 jours.";
    const app = editor({ ...legacy, documentId, step: 3, options: { delaiPaiement: 90 },
      clauseOverrides: { [documentId + ":" + id]: text } });
    assert.ok(app.get("sheet").innerHTML.includes(text));
    checkNotice(app, id, /Prix et paiement|Conditions de règlement/, /60 jours.*F23211/);
    changeOption(app, "paymentMode", "periodic");
    checkNotice(app, id, /Prix et paiement|Conditions de règlement/, /45 jours.*F23211/);
    assert.equal(openEditor(app, id).querySelector("[data-editor-text]").value, text);
    app.get("btn-print").dispatchEvent(new Event("click"));
    assert.equal(app.window.printed, true);
    app.selection.add(app.get("sheet"));
    const copy = new Event("copy", { cancelable: true });
    app.document.dispatchEvent(copy);
    assert.equal(copy.defaultPrevented, false);
    assert.equal(article(app, id), text);
  }
});

test("A new document inherits only the client and appearance on the first switch", () => {
  const app = editor({ ...legacy, client: { nom: "Studio", adresse: "Paris", siren: "123456789", representant: "Camille" },
    templateId: "moderne", colorMode: "custom", customColor: "#008877", clauseOverrides: { "prestation:parties": "Studio" } });
  const client = { ...app.state.client };
  chooseDocument(app, "nda");
  assert.deepEqual({ ...app.state.client }, client);
  assert.equal(app.state.templateId, "moderne");
  assert.equal(app.state.colorMode, "custom");
  assert.equal(app.state.customColor, "#008877");
  assert.equal(app.state.fields.objet, undefined);
  assert.equal(app.state.options.delaiPaiement, undefined);
  assert.equal(app.state.clauses.garantie, undefined);
  assert.equal(app.state.customClauses.length, 0);
  assert.deepEqual(Object.keys(app.state.clauseOverrides), []);
  inputValue(app, "c-nom", "Beta");
  inputValue(app, "s-customcolor", "#112233");
  chooseDocument(app, "prestation");
  assert.deepEqual({ ...app.state.client }, client);
  assert.equal(app.state.customColor, "#008877");
  chooseDocument(app, "nda");
  assert.equal(app.state.client.nom, "Beta");
  assert.equal(app.state.customColor, "#112233");
});

test("Applying untouched text after a parameter change keeps the live model", () => {
  const app = editor({ ...legacy, options: { delaiPaiement: 30 } });
  const panel = openEditor(app, "prixPaiement");
  assert.match(panel.querySelector("[data-editor-text]").value, /30 jours/);
  changeOption(app, "delaiPaiement", "45");
  const saved = app.storage.get("contratsgen_state:prestation");
  panel.querySelector("[data-editor-apply]").dispatchEvent(new Event("click"));
  assert.equal(app.storage.get("contratsgen_state:prestation"), saved);
  assert.equal(app.state.clauseOverrides["prestation:prixPaiement"], undefined);
  assert.match(article(app, "prixPaiement"), /45 jours/);
  assert.equal(app.get("preview-notices").innerHTML, "");
  changeOption(app, "delaiPaiement", "60");
  assert.match(article(editor(undefined, app.storage), "prixPaiement"), /60 jours/);
});

test("Whitespace-only lines split pasted paragraphs in the preview and DOCX data", () => {
  const app = editor(legacy);
  const text = "Premier paragraphe.\n   \nSecond paragraphe.";
  applyEdit(openEditor(app, "forceMajeure"), text);
  const section = app.buildDocumentOutput(templates.documents.prestation).sections
    .find((s) => s.clauseId === "forceMajeure");
  assert.deepEqual([...section.paragraphs], ["Premier paragraphe.", "Second paragraphe."]);
  assert.ok(app.get("sheet").innerHTML.includes("<p>Premier paragraphe.</p><p>Second paragraphe.</p>"));
  assert.equal(app.state.clauseOverrides["prestation:forceMajeure"], text);
});

test("Legacy article-only drafts keep the saved client and appearance alongside their edits", () => {
  const client = { nom: "Studio", adresse: "Paris", siren: "123456789", representant: "Camille" };
  const app = editor({ documentId: "nda", client, fields: { finalite: "Projet" },
    templateId: "moderne", colorMode: "custom", customColor: "#008877",
    clauseOverrides: { "prestation:parties": "Préambule négocié." } });
  chooseDocument(app, "prestation");
  for (const draft of [app, editor(undefined, app.storage)]) {
    assert.deepEqual({ ...draft.state.client }, client);
    assert.equal(draft.state.templateId, "moderne");
    assert.equal(draft.state.colorMode, "custom");
    assert.equal(draft.state.customColor, "#008877");
    assert.equal(draft.state.fields.finalite, undefined);
    assert.equal(article(draft, "parties"), "Préambule négocié.");
  }
});

test("Commercial status never bolds customized jurisdiction in the preview or DOCX data", () => {
  const app = editor(legacy);
  const text = "Les règles de droit commun s’appliquent.";
  applyEdit(openEditor(app, "droitApplicable"), text);
  changeOption(app, "commercialParties", "yes");
  assert.ok(app.get("sheet").innerHTML.includes("<p>" + text + "</p>"));
  const section = app.buildDocumentOutput(templates.documents.prestation).sections.at(-1);
  assert.equal(section.clauseId, "droitApplicable");
  assert.equal(section.bold, undefined);
  assert.equal(article(app, "droitApplicable"), text);
});

test("An exact current jurisdiction clause with a mediation note is not flagged as outdated", () => {
  const app = editor({ ...legacy, options: { commercialParties: "yes" } });
  inputValue(app, "p-ville-tribunal", "Bordeaux");
  const text = article(app, "droitApplicable") + "\n\nLes parties privilégient la médiation.";
  assert.match(text, /compétence exclusive.*Bordeaux/);
  applyEdit(openEditor(app, "droitApplicable"), text);
  for (const id of ["clause-notices", "preview-notices"]) {
    assert.match(app.get(id).innerHTML, /Cet article est personnalisé/);
    assert.doesNotMatch(app.get(id).innerHTML, /ancienne clause de compétence|previous jurisdiction clause/i);
  }
  inputValue(app, "p-ville-tribunal", "Lyon");
  checkNotice(app, "droitApplicable", /juridiction/, /ancienne clause de compétence/i);
  assert.equal(article(app, "droitApplicable"), text);
});
