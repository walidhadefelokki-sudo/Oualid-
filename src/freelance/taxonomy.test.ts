import { describe, expect, it } from "vitest";
import {
  MARKETPLACE_TAXONOMY,
  TAXONOMY_BY_SLUG,
  categoryLabel,
  marketplaceSectors,
} from "./taxonomy";

/**
 * The taxonomy is data, and the things that can go wrong with it are the
 * things data gets wrong: a slug typed twice, a translation left out, a
 * sector that silently stops appearing. None of those throw. They just make
 * the marketplace quietly show the wrong thing, which is why they are here.
 */

/** Shaped like what `/freelance/categories` returns, as far as this file cares. */
const sector = (slug: string, serviceCount = 0, subcategories: string[] = []) => ({
  slug,
  name: `name of ${slug}`,
  serviceCount,
  subcategories: subcategories.map((s) => ({ slug: s })),
});

describe("the taxonomy itself", () => {
  it("gives every sector and service its own slug", () => {
    const slugs: string[] = [];
    for (const s of MARKETPLACE_TAXONOMY) {
      slugs.push(s.slug);
      for (const service of s.children ?? []) slugs.push(service.slug);
    }

    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("says everything in all three languages", () => {
    for (const node of Object.values(TAXONOMY_BY_SLUG)) {
      for (const lang of ["fr", "ar", "en"] as const) {
        expect(node[lang], `${node.slug}.${lang}`).toBeTruthy();
      }
    }
  });

  it("writes the Arabic in Arabic", () => {
    // A sector left in French would pass a "not empty" check and fail a reader.
    for (const node of Object.values(TAXONOMY_BY_SLUG)) {
      expect(node.ar, node.slug).toMatch(/[؀-ۿ]/);
    }
  });

  it("gives every sector an icon and at least one service", () => {
    for (const s of MARKETPLACE_TAXONOMY) {
      expect(s.icon, s.slug).toBeTruthy();
      expect(s.children?.length ?? 0, s.slug).toBeGreaterThan(0);
    }
  });

  it("stays one level deep", () => {
    for (const s of MARKETPLACE_TAXONOMY) {
      for (const service of s.children ?? []) {
        expect(service.children, service.slug).toBeUndefined();
      }
    }
  });
});

describe("categoryLabel", () => {
  it("answers in the language asked for", () => {
    expect(categoryLabel("site-wordpress", "ar", "ignored")).toBe("موقع ووردبريس");
    expect(categoryLabel("site-wordpress", "fr", "ignored")).toBe("Site WordPress");
    expect(categoryLabel("site-wordpress", "en", "ignored")).toBe("WordPress site");
  });

  it("falls back to the row's own name for a category it has never heard of", () => {
    expect(categoryLabel("comptabilite-pme", "ar", "Comptabilité PME")).toBe("Comptabilité PME");
    expect(categoryLabel(null, "fr", "Sans catégorie")).toBe("Sans catégorie");
    expect(categoryLabel(undefined, "fr", "Sans catégorie")).toBe("Sans catégorie");
  });
});

describe("marketplaceSectors", () => {
  it("puts the canvas's sectors first, in the canvas's order", () => {
    const shuffled = [...MARKETPLACE_TAXONOMY].reverse().map((s) => sector(s.slug));

    expect(marketplaceSectors(shuffled).map((s) => s.slug)).toEqual(
      MARKETPLACE_TAXONOMY.map((s) => s.slug)
    );
  });

  it("drops a recruitment domain nobody sells in", () => {
    const slugs = marketplaceSectors([
      sector("technologie-it"),
      sector("construction"),
      sector("health"),
    ]).map((s) => s.slug);

    expect(slugs).toEqual(["technologie-it"]);
  });

  it("keeps a sector of its own once it holds a listing", () => {
    const slugs = marketplaceSectors([
      sector("technologie-it"),
      sector("comptabilite-pme", 3),
    ]).map((s) => s.slug);

    expect(slugs).toEqual(["technologie-it", "comptabilite-pme"]);
  });

  it("keeps the empty ones for a picker, which has to show a draft's own sector", () => {
    const slugs = marketplaceSectors([sector("technologie-it"), sector("construction")], {
      keepEmpty: true,
    }).map((s) => s.slug);

    expect(slugs).toEqual(["technologie-it", "construction"]);
  });

  it("puts a sector's services back in the canvas's order", () => {
    // Arrives sorted by name, which is how the endpoint sends it.
    const [web] = marketplaceSectors([
      sector("technologie-it", 1, [
        "boutique-en-ligne",
        "boutique-youcan-shopify",
        "page-de-destination",
        "site-wordpress",
      ]),
    ]);

    expect(web.subcategories.map((s) => s.slug)).toEqual([
      "site-wordpress",
      "boutique-en-ligne",
      "boutique-youcan-shopify",
      "page-de-destination",
    ]);
  });

  it("puts a service the canvas does not name last rather than first", () => {
    const [web] = marketplaceSectors([
      sector("technologie-it", 1, ["application-mobile", "site-wordpress"]),
    ]);

    expect(web.subcategories.map((s) => s.slug)).toEqual(["site-wordpress", "application-mobile"]);
  });

  it("leaves the caller's array and objects alone", () => {
    const given = [sector("technologie-it", 1, ["page-de-destination", "site-wordpress"])];
    const before = given[0].subcategories.map((s) => s.slug);

    marketplaceSectors(given);

    expect(given[0].subcategories.map((s) => s.slug)).toEqual(before);
  });
});
