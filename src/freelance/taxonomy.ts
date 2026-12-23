/**
 * The marketplace's service taxonomy.
 *
 * Eight sectors, each holding the concrete services an Algerian freelance
 * actually sells — "Site WordPress", not "Technologie". The list comes from
 * the client's own canvas; nothing here is invented, and a sector shows only
 * the services that canvas names.
 *
 * Why this file and not the database alone:
 *
 *   - `JobCategory` is shared with recruitment on purpose (one sector list,
 *     one admin screen), and its rows are already named for recruitment —
 *     "Technologie & IT" is the right label above a job board and the wrong
 *     one above a marketplace. The slug is the stable key, so the sector is
 *     matched on `slug` and relabelled here for the marketplace only. The
 *     recruitment side keeps the name it has.
 *
 *   - `JobCategory.name` is one string and the marketplace is trilingual.
 *     Arabic is its first language, so a category title has to arrive in
 *     Arabic, not in French with an Arabic page around it. The recruitment
 *     app already keys its sector labels this way (`src/translations.ts`),
 *     and following it costs no migration.
 *
 * `prisma/seed-freelance.ts` reads this to create the rows; the pages read
 * `categoryLabel()` to render them. One list, so the two cannot drift.
 */

export interface TaxonomyNode {
  /** The stable key. Matches `JobCategory.slug`, and appears in `?category=`. */
  slug: string;
  /** A `CATEGORY_ICONS` key in `ui.tsx`. Sectors only. */
  icon?: string;
  fr: string;
  ar: string;
  en: string;
  /** The services sold in this sector. One level only — chips, not a tree. */
  children?: TaxonomyNode[];
}

export const MARKETPLACE_TAXONOMY: TaxonomyNode[] = [
  {
    slug: "technologie-it",
    icon: "CodeXml",
    fr: "Développement web et applications",
    ar: "تطوير الويب والتطبيقات",
    en: "Web and app development",
    children: [
      {
        slug: "site-wordpress",
        fr: "Site WordPress",
        ar: "موقع ووردبريس",
        en: "WordPress site",
      },
      {
        slug: "boutique-en-ligne",
        fr: "Boutique en ligne (paiement à la livraison)",
        ar: "متجر إلكتروني (الدفع عند الاستلام)",
        en: "Online store (cash on delivery)",
      },
      {
        slug: "boutique-youcan-shopify",
        fr: "Boutique YouCan ou Shopify",
        ar: "متجر YouCan أو Shopify",
        en: "YouCan or Shopify store",
      },
      {
        slug: "page-de-destination",
        fr: "Page de destination",
        ar: "صفحة هبوط",
        en: "Landing page",
      },
    ],
  },
  {
    slug: "design-creation",
    icon: "Palette",
    fr: "Design graphique et identité visuelle",
    ar: "التصميم الجرافيكي والهوية البصرية",
    en: "Graphic design and visual identity",
    children: [
      {
        slug: "creation-de-logo",
        fr: "Création de logo",
        ar: "تصميم شعار",
        en: "Logo design",
      },
      {
        slug: "identite-visuelle",
        fr: "Identité visuelle",
        ar: "هوية بصرية",
        en: "Visual identity",
      },
      {
        slug: "packaging-et-etiquettes",
        fr: "Packaging et étiquettes",
        ar: "تصميم التغليف والملصقات",
        en: "Packaging and labels",
      },
      {
        slug: "posts-et-carrousels-instagram",
        fr: "Posts et carrousels Instagram",
        ar: "منشورات وكاروسيل إنستغرام",
        en: "Instagram posts and carousels",
      },
    ],
  },
  {
    slug: "marketing-ventes",
    icon: "Megaphone",
    fr: "Marketing digital et publicité",
    ar: "التسويق الرقمي والإعلانات",
    en: "Digital marketing and advertising",
    children: [
      {
        slug: "publicites-facebook-instagram",
        fr: "Publicités Facebook et Instagram",
        ar: "إعلانات فيسبوك وإنستغرام",
        en: "Facebook and Instagram ads",
      },
      {
        slug: "publicites-tiktok",
        fr: "Publicités TikTok",
        ar: "إعلانات تيك توك",
        en: "TikTok ads",
      },
      {
        slug: "gestion-reseaux-sociaux",
        fr: "Gestion des réseaux sociaux",
        ar: "إدارة صفحات التواصل الاجتماعي",
        en: "Social media management",
      },
      {
        slug: "strategie-de-contenu",
        fr: "Stratégie de contenu",
        ar: "استراتيجية المحتوى",
        en: "Content strategy",
      },
      {
        slug: "referencement-seo",
        fr: "Référencement (SEO)",
        ar: "تحسين محركات البحث (SEO)",
        en: "Search engine optimisation (SEO)",
      },
    ],
  },
  {
    slug: "video-audio",
    icon: "Clapperboard",
    fr: "Montage vidéo et création de contenu",
    ar: "مونتاج الفيديو وصناعة المحتوى",
    en: "Video editing and content creation",
    children: [
      {
        slug: "montage-reels-tiktok",
        fr: "Montage Reels et TikTok",
        ar: "مونتاج ريلز وتيك توك",
        en: "Reels and TikTok editing",
      },
      {
        slug: "video-promotionnelle",
        fr: "Vidéo promotionnelle",
        ar: "فيديو ترويجي",
        en: "Promotional video",
      },
      {
        slug: "video-ugc",
        fr: "Vidéo UGC (test et présentation produit)",
        ar: "فيديو UGC (تجربة وعرض المنتج)",
        en: "UGC video (product try-on and showcase)",
      },
    ],
  },
  {
    slug: "redaction-traduction",
    icon: "Languages",
    fr: "Rédaction et traduction",
    ar: "الكتابة والترجمة",
    en: "Writing and translation",
    children: [
      {
        slug: "traduction-francais-arabe",
        fr: "Traduction français ↔ arabe",
        ar: "ترجمة فرنسية ↔ عربية",
        en: "French ↔ Arabic translation",
      },
      {
        slug: "traduction-anglais-francais-arabe",
        fr: "Traduction anglais ↔ français / arabe",
        ar: "ترجمة إنجليزية ↔ فرنسية / عربية",
        en: "English ↔ French / Arabic translation",
      },
      {
        slug: "articles-de-blog-et-seo",
        fr: "Articles de blog et SEO",
        ar: "مقالات مدونة و SEO",
        en: "Blog articles and SEO",
      },
      {
        slug: "redaction-publicitaire",
        fr: "Rédaction publicitaire",
        ar: "كتابة نصوص إعلانية",
        en: "Copywriting",
      },
      {
        slug: "cv-et-lettre-de-motivation",
        fr: "CV et lettre de motivation",
        ar: "سيرة ذاتية ورسالة تحفيزية",
        en: "CV and cover letter",
      },
    ],
  },
  {
    slug: "services-entreprises",
    icon: "Headset",
    fr: "E-commerce et assistance",
    ar: "التجارة الإلكترونية والمساعدة",
    en: "E-commerce and support",
    children: [
      {
        slug: "confirmation-de-commandes",
        fr: "Confirmation de commandes (téléphone / WhatsApp)",
        ar: "تأكيد الطلبات (هاتف / واتساب)",
        en: "Order confirmation (phone / WhatsApp)",
      },
      {
        slug: "gestion-de-boutique-en-ligne",
        fr: "Gestion de boutique en ligne",
        ar: "إدارة متجر إلكتروني",
        en: "Online store management",
      },
      {
        slug: "service-client",
        fr: "Service client",
        ar: "خدمة الزبائن",
        en: "Customer service",
      },
      {
        slug: "saisie-de-donnees",
        fr: "Saisie de données",
        ar: "إدخال البيانات",
        en: "Data entry",
      },
      {
        slug: "assistant-virtuel",
        fr: "Assistant virtuel",
        ar: "مساعد افتراضي",
        en: "Virtual assistant",
      },
    ],
  },
  {
    slug: "photographie-production",
    icon: "Camera",
    fr: "Photographie et production",
    ar: "التصوير والإنتاج",
    en: "Photography and production",
    children: [
      {
        slug: "photographie-de-produits",
        fr: "Photographie de produits",
        ar: "تصوير المنتجات",
        en: "Product photography",
      },
      {
        slug: "couverture-d-evenements",
        fr: "Couverture d'événements (photo et vidéo)",
        ar: "تصوير المناسبات (صور وفيديو)",
        en: "Event coverage (photo and video)",
      },
      {
        slug: "photographie-d-entreprise",
        fr: "Photographie d'entreprise",
        ar: "تصوير الشركات",
        en: "Corporate photography",
      },
      {
        slug: "retouche-photo",
        fr: "Retouche photo",
        ar: "تعديل الصور",
        en: "Photo retouching",
      },
    ],
  },
  {
    slug: "education-formation",
    icon: "GraduationCap",
    fr: "Formation et enseignement",
    ar: "التكوين والتدريب",
    en: "Training and teaching",
    children: [
      {
        slug: "cours-de-soutien-en-ligne",
        fr: "Cours de soutien en ligne",
        ar: "دروس دعم عبر الإنترنت",
        en: "Online tutoring",
      },
      {
        slug: "cours-de-langues",
        fr: "Cours de langues",
        ar: "دروس اللغات",
        en: "Language lessons",
      },
      {
        slug: "formation-excel-powerpoint",
        fr: "Formation en Excel et PowerPoint",
        ar: "تكوين في إكسل وباوربوينت",
        en: "Excel and PowerPoint training",
      },
      {
        slug: "formation-en-design",
        fr: "Formation en design",
        ar: "تكوين في التصميم",
        en: "Design training",
      },
    ],
  },
];

/** Every node, sector and service alike, keyed by slug. */
export const TAXONOMY_BY_SLUG: Record<string, TaxonomyNode> = {};
for (const sector of MARKETPLACE_TAXONOMY) {
  TAXONOMY_BY_SLUG[sector.slug] = sector;
  for (const service of sector.children ?? []) TAXONOMY_BY_SLUG[service.slug] = service;
}

/**
 * The marketplace's name for a category.
 *
 * `fallback` is the row's own `name`, used for anything an admin adds later
 * that this list has not been taught. A category the marketplace has never
 * heard of still renders — in French, which is the honest answer, rather
 * than as a blank chip.
 */
export const categoryLabel = (
  slug: string | null | undefined,
  lang: "fr" | "ar" | "en",
  fallback: string,
): string => {
  const node = slug ? TAXONOMY_BY_SLUG[slug] : undefined;
  return node ? node[lang] : fallback;
};

/**
 * The sectors a marketplace page should show, in the canvas's order.
 *
 * `JobCategory` is shared with recruitment, so the table also holds domains
 * that only a job board has any use for — "Santé & Médical", "Construction
 * & BTP". Returning them from `/freelance/categories` is right (the endpoint
 * does not get to decide what a sector is for), but putting seventeen cards
 * under "Browse by category", nine of them empty, is not what the canvas
 * draws and not what a visitor can use.
 *
 * So the eight from the canvas come first, in its order rather than
 * alphabetically — the order is part of the design. Anything else follows,
 * but only once it actually holds a listing: a sector an admin adds and
 * fills has to appear, and one nobody sells in should not.
 *
 * The services inside a sector are reordered the same way. The endpoint
 * sorts them by name, which is the right default for a shared table and the
 * wrong one here: the canvas leads with what sells most, and the chip that
 * hides the tail of the list has to hide the tail the canvas chose rather
 * than whatever happens to fall last in the alphabet.
 *
 * `keepEmpty` turns the "holds a listing" rule off, for the editors. A picker
 * has to show the sector a draft is already filed under, even an empty one —
 * otherwise the select falls back to "—" while the saved value is still there,
 * and the form reports a category cleared that nobody cleared.
 */
export const marketplaceSectors = <
  T extends { slug: string; serviceCount: number; subcategories: Array<{ slug: string }> },
>(
  categories: T[],
  { keepEmpty = false }: { keepEmpty?: boolean } = {}
): T[] => {
  const rank = new Map(MARKETPLACE_TAXONOMY.map((sector, i) => [sector.slug, i]));

  /* A service the canvas does not name goes last, in the order it arrived. */
  const inCanvasOrder = (sector: T): T => {
    const services = TAXONOMY_BY_SLUG[sector.slug]?.children;
    if (!services) return sector;

    const serviceRank = new Map(services.map((s, i) => [s.slug, i]));
    const last = services.length;

    return {
      ...sector,
      subcategories: [...sector.subcategories].sort(
        (a, b) => (serviceRank.get(a.slug) ?? last) - (serviceRank.get(b.slug) ?? last)
      ),
    } as T;
  };

  const known = categories
    .filter((c) => rank.has(c.slug))
    .sort((a, b) => (rank.get(a.slug) ?? 0) - (rank.get(b.slug) ?? 0))
    .map(inCanvasOrder);

  const rest = categories.filter((c) => !rank.has(c.slug) && (keepEmpty || c.serviceCount > 0));

  return [...known, ...rest];
};
