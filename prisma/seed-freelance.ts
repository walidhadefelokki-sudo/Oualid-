/**
 * Development fixtures for the freelance marketplace.
 *
 * The service catalogue, credit packs and plans only — the things an admin
 * would configure before launch, not invented listings, ratings or users. The
 * brief forbids fabricated marketplace content, so an empty marketplace stays
 * empty and the pages show their empty states.
 *
 * The catalogue itself is configuration, not content: the sectors and the
 * services sold inside them come from the client's canvas and live in
 * `src/freelance/taxonomy.ts`, which the marketplace pages read too.
 *
 * Prices are the PDF's opening proposals, which it is explicit are figures
 * to test rather than market data. They live here as seed values precisely
 * so they can be changed from the back-office without a deploy.
 *
 *   npx tsx prisma/seed-freelance.ts
 *
 * Idempotent: upserts by a natural key, so running it twice changes nothing.
 */
import { PrismaClient } from "@prisma/client";
import { MARKETPLACE_TAXONOMY } from "../src/freelance/taxonomy";

const prisma = new PrismaClient();


const PACKS = [
  { name: "50 crédits", credits: 50, price: 1000, position: 1 },
  { name: "150 crédits", credits: 150, price: 2500, position: 2 },
  { name: "400 crédits", credits: 400, price: 5000, position: 3 },
];

const PLANS = [
  {
    tier: "FREE" as const,
    name: "Gratuit",
    price: 0,
    maxActiveServices: 1,
    monthlyProposals: 5,
    maxPortfolioProjects: 6,
    prioritySearch: false,
    removableBranding: false,
    customSubdomain: false,
    weeklyBoosts: 0,
  },
  {
    tier: "PRO" as const,
    name: "Pro",
    price: 2500,
    maxActiveServices: 5,
    monthlyProposals: 40,
    maxPortfolioProjects: 20,
    prioritySearch: false,
    removableBranding: false,
    customSubdomain: false,
    weeklyBoosts: 0,
  },
  {
    tier: "PREMIUM" as const,
    name: "Premium",
    price: 6000,
    // Null is unlimited, bounded in code by operational safeguards.
    maxActiveServices: null,
    monthlyProposals: 100,
    maxPortfolioProjects: null,
    prioritySearch: true,
    removableBranding: true,
    customSubdomain: true,
    weeklyBoosts: 1,
  },
];

/** What a publication and a proposal cost, editable from the back-office. */
const SETTINGS = [
  { key: "freelance.credits.servicePublication", value: 10, description: "Crédits par publication de service" },
  { key: "freelance.credits.proposal", value: 2, description: "Crédits par proposition" },
  { key: "freelance.service.durationDays", value: 30, description: "Durée de mise en ligne d'un service" },
  { key: "freelance.trial.services", value: 1, description: "Services offerts à l'essai" },
  { key: "freelance.trial.proposals", value: 5, description: "Propositions offertes à l'essai" },
];

const main = async () => {
  /*
   * Sectors and the services inside them.
   *
   * Matched on slug, which is the stable key and what `?category=` carries.
   * A sector that already exists keeps its own `name`: those rows are shared
   * with recruitment, where "Technologie & IT" is the right label above a job
   * board, and the marketplace relabels them in `src/freelance/taxonomy.ts`
   * rather than renaming the row out from under it.
   *
   * `name` is unique across the whole table, so the lookup falls back to it.
   * Otherwise a service an admin had already created by hand under the same
   * name would fail its create and abort the seed halfway.
   */
  let created = 0;
  for (const sector of MARKETPLACE_TAXONOMY) {
    let parent = await prisma.jobCategory.findFirst({
      where: { OR: [{ slug: sector.slug }, { name: sector.fr }] },
    });

    if (!parent) {
      parent = await prisma.jobCategory.create({
        data: { slug: sector.slug, name: sector.fr, icon: sector.icon ?? null },
      });
      created += 1;
    } else if (sector.icon && parent.icon !== sector.icon) {
      // The icon is the marketplace's to set: the job board keys its own
      // landing grid on the slug and never reads this column.
      parent = await prisma.jobCategory.update({
        where: { id: parent.id },
        data: { icon: sector.icon },
      });
    }

    for (const service of sector.children ?? []) {
      const existing = await prisma.jobCategory.findFirst({
        where: { OR: [{ slug: service.slug }, { name: service.fr }] },
      });

      if (!existing) {
        await prisma.jobCategory.create({
          data: { slug: service.slug, name: service.fr, parentId: parent.id },
        });
        created += 1;
      } else if (existing.parentId !== parent.id) {
        await prisma.jobCategory.update({
          where: { id: existing.id },
          data: { parentId: parent.id },
        });
      }
    }
  }

  const sectorCount = await prisma.jobCategory.count({ where: { parentId: null } });
  const serviceCount = await prisma.jobCategory.count({ where: { NOT: { parentId: null } } });
  console.log(
    `${sectorCount} secteurs et ${serviceCount} services au catalogue (${created} créés)`
  );

  for (const p of PACKS) {
    const existing = await prisma.creditPack.findFirst({ where: { credits: p.credits } });
    if (existing) {
      await prisma.creditPack.update({ where: { id: existing.id }, data: p });
    } else {
      await prisma.creditPack.create({ data: p });
    }
  }
  console.log(`${PACKS.length} packs de crédits`);

  for (const plan of PLANS) {
    await prisma.freelancePlan.upsert({
      where: { tier: plan.tier },
      update: plan,
      create: plan,
    });
  }
  console.log(`${PLANS.length} formules`);

  for (const s of SETTINGS) {
    await prisma.platformSetting.upsert({
      where: { key: s.key },
      update: { value: s.value, description: s.description },
      create: s,
    });
  }
  console.log(`${SETTINGS.length} réglages`);

  await prisma.$disconnect();
};

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
