"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { documents } = require("../clauses.js");

function build(doc, options = {}, profile = {}, today = "15 décembre 2026") {
  return doc.build({
    profile: { nom: "Alex Martin", statut: "micro", telephone: "0123456789", ...profile },
    client: { nom: "Studio" },
    fields: { objet: "Conseil", prix: "500", finalite: "Projet" },
    options, today
  });
}

test("Payment terms reject excessive delays and explain the month-end calculation", () => {
  for (const doc of [documents.cgv, documents.prestation]) {
    const payment = (options) => build(doc, options).sections
      .find((s) => ["conditionsReglement", "prixPaiement"].includes(s.clauseId)).paragraphs.join(" ");
    for (const delaiPaiement of [61, 90]) {
      assert.throws(() => payment({ delaiPaiement }), /60 jours/);
    }
    assert.throws(() => payment({ paymentMode: "periodic", delaiPaiement: 46 }), /45 jours/);
    for (const [paymentMode, delaiPaiement] of [["issue", 60], ["periodic", 45]]) {
      const text = payment({ paymentMode, delaiPaiement });
      assert.ok(text.includes(delaiPaiement + " jours"));
      assert.match(text, /date d'émission.*L441-10/);
      assert.doesNotMatch(text, /L441-1\b/);
    }
    const monthEnd = payment({ paymentMode: "monthEnd", delaiPaiement: 30 });
    assert.match(monthEnd, /45 jours fin de mois.*45 jours.*date d'émission.*dernier jour du mois/);
    assert.doesNotMatch(monthEnd, /30 jours/);
  }
});

test("Jurisdiction defaults to ordinary rules and respects the commercial court experiment", () => {
  const cities = ["Avignon", "Auxerre", "Le Havre", "Le Mans", "Limoges", "Lyon",
    "Marseille", "Nancy", "Nanterre", "Paris", "Saint-Brieuc", "Versailles"];
  for (const doc of Object.values(documents)) {
    const court = (options, villeTribunal, today) =>
      build(doc, options, { villeTribunal }, today).sections.at(-1).paragraphs.join(" ");
    for (const options of [{}, { commercialParties: "no" }]) {
      assert.match(court(options, "Paris"), /le litige est porté devant la juridiction compétente selon les règles de droit commun/);
      assert.doesNotMatch(court(options, "Paris"), /exclusive|tribunal/);
    }
    const yes = { commercialParties: "yes" };
    for (const city of cities) {
      for (const date of ["1 janvier 2025", "31 décembre 2028"]) {
        assert.ok(court(yes, city, date).includes("compétence exclusive est attribuée au tribunal des activités économiques de " + city));
      }
    }
    for (const date of ["31 décembre 2024", "1 janvier 2029"]) {
      assert.match(court(yes, "Paris", date), /tribunal de commerce de Paris/);
    }
    assert.match(court(yes, "Bordeaux"), /tribunal de commerce de Bordeaux/);
    assert.match(court(yes, ""), /tribunal de commerce du siège du Prestataire/);
  }
});

test("B2B terms preserve mandatory consumer protections", () => {
  for (const doc of [documents.cgv, documents.prestation]) {
    const text = build(doc).sections[0].paragraphs.join(" ");
    assert.doesNotMatch(text, /exclut toute application/);
    assert.match(text, /sans préjudice des dispositions d'ordre public applicables, notamment celles que l'article L221-3 du code de la consommation étend aux professionnels employant cinq salariés au plus/);
  }
});

test("Individual business names carry EI exactly once in parties and footer", () => {
  for (const doc of Object.values(documents)) {
    for (const statut of ["micro", "ei", "sasu", "eurl"]) {
      const individual = ["micro", "ei"].includes(statut);
      for (const nom of ["Alex Martin", "Alex Martin EI", "EI Alex Martin"]) {
        const out = build(doc, {}, { nom, statut });
        const expected = individual && nom === "Alex Martin" ? nom + " EI" : nom;
        for (const text of [out.sections[0].paragraphs[0], out.footerMentions[1]]) {
          assert.ok(text.includes(expected + ",") || text.includes(expected + " ·"), text);
          assert.equal((text.match(/\bEI\b/g) || []).length, Number(expected.includes("EI")));
        }
      }
    }
  }
});

test("Generated documents including contact details contain no long dashes", () => {
  for (const doc of Object.values(documents)) {
    assert.doesNotMatch(JSON.stringify(build(doc)), /[\u2013\u2014]/);
  }
});

test("A nonbreaking hyphen identifies the experimental court in Saint-Brieuc", () => {
  for (const doc of Object.values(documents)) {
    const out = build(doc, { commercialParties: "yes" }, { villeTribunal: "Saint\u2011Brieuc" });
    assert.match(out.sections.at(-1).paragraphs[0], /tribunal des activités économiques de Saint-Brieuc/);
  }
});

test("A trade name containing EI does not replace the status next to the civil name", () => {
  for (const statut of ["micro", "ei"]) {
    for (const nom of ["Alex Martin · EI Conseil", "Alex Martin EI · EI Conseil", "Alex Martin \u2014 EI Conseil"]) {
      const out = build(documents.cgv, {}, { statut, nom });
      for (const line of [out.sections[0].paragraphs[0], out.footerMentions[1]]) {
        assert.match(line, /Alex Martin EI · EI Conseil/);
      }
    }
  }
});

test("Generated text normalizes em dashes and preserves en dashes in ranges", () => {
  const out = documents.prestation.build({
    profile: { nom: "Alex Martin", adresse: "Paris \u2014 France" },
    client: { nom: "Studio \u2014 Paris" },
    fields: { objet: "Audit \u2014 phase 1", prix: "500" },
    customClauses: [{ title: "Test \u2014 1", text: "9 h\u201317 h" }]
  });
  assert.match(out.sections.find((s) => s.clauseId === "objet").paragraphs[0], /Audit · phase 1/);
  assert.doesNotMatch(JSON.stringify(out), /\u2014/);
  assert.equal(out.sections.at(-2).paragraphs[0], "9 h\u201317 h");
});

test("Nonbreaking spaces identify the experimental courts in Le Havre and Le Mans", () => {
  for (const city of ["Le Havre", "Le Mans"]) {
    for (const space of ["\u00a0", "\u202f"]) {
      const out = build(documents.cgv, { commercialParties: "yes" }, { villeTribunal: city.replace(" ", space) });
      assert.ok(out.sections.at(-1).paragraphs[0].includes("tribunal des activités économiques de " + city));
    }
  }
});

test("A separate EI suffix is not repeated", () => {
  for (const statut of ["micro", "ei"]) {
    const out = build(documents.cgv, {}, { statut, nom: "Alex Martin · EI" });
    for (const text of [out.sections[0].paragraphs[0], out.footerMentions[1]]) {
      assert.equal(text.match(/\bEI\b/g).length, 1);
      assert.match(text, /Alex Martin EI/);
    }
  }
});

test("A spelled out individual business designation never gains an EI suffix", () => {
  for (const statut of ["micro", "ei"]) {
    for (const nom of ["Camille Martin entrepreneur individuel", "Camille Martin ENTREPRENEUR INDIVIDUEL"]) {
      const out = build(documents.prestation, {}, { statut, nom });
      for (const text of [out.sections[0].paragraphs[0], out.footerMentions[1]]) {
        assert.ok(text.includes(nom));
        assert.doesNotMatch(text, /\bEI\b/);
      }
    }
  }
});
