import { describe, it, expect } from "vitest";

import { senderHeader } from "./email";

/* The From header is the one place in the mail layer where text a recruiter
 * typed is interpolated into a protocol field. A decision e-mail goes out as
 * "<Company> via Dar L'Emploi", and the company name comes from a form, so
 * these tests are about what a company name cannot do to the header. */
describe("senderHeader", () => {
  it("quotes an ordinary company name", () => {
    expect(senderHeader("SARL Vitrine Numérique", "info@darlemploi.dz")).toBe(
      '"SARL Vitrine Numérique" <info@darlemploi.dz>'
    );
  });

  it("keeps the platform's name when none is given", () => {
    expect(senderHeader(undefined, "info@darlemploi.dz")).toBe(
      "\"Dar L'Emploi\" <info@darlemploi.dz>"
    );
    expect(senderHeader(null, "info@darlemploi.dz")).toBe(
      "\"Dar L'Emploi\" <info@darlemploi.dz>"
    );
  });

  it("does not let a quote close the display name early", () => {
    const header = senderHeader('Acme" <attacker@evil.test', "info@darlemploi.dz");

    // One quoted name, one address, and the address is still ours. The
    // stripped quote leaves a space of its own, beside the one already there.
    expect(header).toBe('"Acme  <attacker@evil.test" <info@darlemploi.dz>');
    expect(header.match(/"/g)).toHaveLength(2);
    expect(header).not.toContain('" <attacker@evil.test>');
  });

  it("does not let a newline start a header of its own", () => {
    const header = senderHeader(
      "Acme\r\nBcc: everyone@evil.test",
      "info@darlemploi.dz"
    );

    expect(header).not.toMatch(/[\r\n]/);
    expect(header).toBe('"Acme Bcc: everyone@evil.test" <info@darlemploi.dz>');
  });

  it("does not let a bare newline split the header either", () => {
    expect(senderHeader("Acme\nX-Evil: 1", "info@darlemploi.dz")).not.toMatch(
      /[\r\n]/
    );
  });

  it("does not let a backslash escape the closing quote", () => {
    const header = senderHeader('Acme\\', "info@darlemploi.dz");

    expect(header).toBe('"Acme" <info@darlemploi.dz>');
    expect(header.match(/"/g)).toHaveLength(2);
  });

  it("falls back rather than sending a nameless header", () => {
    // A name made only of stripped characters must not leave `"" <...>`.
    expect(senderHeader('"""', "info@darlemploi.dz")).toBe(
      "\"Dar L'Emploi\" <info@darlemploi.dz>"
    );
    expect(senderHeader("   ", "info@darlemploi.dz")).toBe(
      "\"Dar L'Emploi\" <info@darlemploi.dz>"
    );
  });
});
