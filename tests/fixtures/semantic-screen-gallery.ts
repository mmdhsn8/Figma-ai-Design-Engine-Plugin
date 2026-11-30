import { createDefaultVisualLanguage } from "../../src/shared/design-composition.js";
import { ProjectPlanV1Schema, type ProjectPlanV1 } from "../../src/shared/universal-design.js";
import type {
  SemanticScreenCompilerContext,
  SemanticScreenSpecV1,
} from "../../src/shared/semantic-screen.js";

type Domain = "residential" | "apparel" | "healthcare";
type Device = "mobile" | "desktop";
type Locale = "fa-IR" | "en-US";

function copy(locale: Locale, fa: string, en: string): string {
  return locale === "fa-IR" ? fa : en;
}

function domainContent(domain: Domain, locale: Locale) {
  if (domain === "residential")
    return {
      purpose: copy(
        locale,
        "نمای کلی ساختمان و کارهای پیش رو را برای ساکن روشن کنید.",
        "Give a resident a clear view of building activity and the next useful action.",
      ),
      title: copy(locale, "وضعیت ساختمان", "Building overview"),
      screenKind: "analytics" as const,
      family: "analytics" as const,
      layout: "split" as const,
      regions: ["heading", "building-summary", "primary-action"],
      blocks: [
        {
          id: "intro",
          priority: 1,
          type: "hero" as const,
          title: copy(locale, "خانه، باخبر و آماده", "A building that feels in order"),
          summary: copy(
            locale,
            "وضعیت مشترک‌ها و آخرین رویدادها را در یک نگاه ببینید.",
            "Review shared services and recent activity in one place.",
          ),
          action: {
            label: copy(locale, "دیدن اطلاعیه‌ها", "View notices"),
            purpose: copy(locale, "اطلاعیه‌های ساختمان را باز کنید.", "Open building notices."),
          },
        },
        {
          id: "occupancy",
          priority: 2,
          type: "metrics" as const,
          title: copy(locale, "این ماه", "This month"),
          items: [
            { label: copy(locale, "واحدهای فعال", "Active units"), value: "42" },
            { label: copy(locale, "درخواست باز", "Open requests"), value: "3" },
            { label: copy(locale, "پرداخت به‌موقع", "Paid on time"), value: "96", unit: "%" },
          ],
        },
        {
          id: "activity",
          priority: 3,
          type: "timeline" as const,
          title: copy(locale, "فعالیت اخیر", "Recent activity"),
          events: [
            {
              title: copy(locale, "بازرسی آسانسور", "Elevator inspection"),
              time: copy(locale, "امروز · ۹:۳۰", "Today · 9:30"),
              detail: copy(locale, "بازرسی دوره‌ای تکمیل شد.", "Routine inspection completed."),
              state: "past" as const,
            },
            {
              title: copy(locale, "نظافت فضای مشترک", "Shared space cleaning"),
              time: copy(locale, "امروز · ۱۴:۰۰", "Today · 14:00"),
              state: "current" as const,
            },
          ],
        },
        {
          id: "actions",
          priority: 2,
          type: "actions" as const,
          items: [
            {
              label: copy(locale, "ثبت درخواست تعمیر", "Request a repair"),
              purpose: copy(locale, "یک مورد تعمیر را ثبت کنید.", "Create a maintenance request."),
              emphasis: "primary" as const,
            },
            {
              label: copy(locale, "پرداخت شارژ", "Pay building fees"),
              purpose: copy(locale, "جزئیات شارژ را بررسی کنید.", "Review building fees."),
              emphasis: "secondary" as const,
            },
          ],
        },
        {
          id: "navigation",
          priority: 4,
          type: "navigation" as const,
          items: [
            { label: copy(locale, "خانه", "Home"), active: true },
            { label: copy(locale, "درخواست‌ها", "Requests"), active: false },
            { label: copy(locale, "پرداخت", "Payments"), active: false },
            { label: copy(locale, "حساب", "Account"), active: false },
          ],
        },
      ],
    };
  if (domain === "apparel")
    return {
      purpose: copy(
        locale,
        "لباس‌های روزمره را پیدا و جزئیات یک انتخاب را مقایسه کنید.",
        "Help shoppers discover everyday apparel and compare a considered choice.",
      ),
      title: copy(locale, "انتخاب روزمره", "Everyday edit"),
      screenKind: "catalog" as const,
      family: "commerce" as const,
      layout: "columns" as const,
      regions: ["heading", "discovery", "product-review"],
      blocks: [
        {
          id: "find",
          priority: 2,
          type: "search" as const,
          label: copy(locale, "جست‌وجوی مجموعه", "Search the collection"),
          placeholder: copy(locale, "پیراهن، کت یا رنگ…", "Shirts, jackets or a color…"),
          filters: [
            copy(locale, "تازه‌رسیده", "New"),
            copy(locale, "سایز", "Size"),
            copy(locale, "رنگ", "Color"),
          ],
        },
        {
          id: "pieces",
          priority: 1,
          type: "collection" as const,
          title: copy(locale, "پیشنهادهای سبک", "Pieces with an easy rhythm"),
          presentation: "cards" as const,
          items: [
            {
              title: copy(locale, "پیراهن کتان آبی", "Blue cotton shirt"),
              detail: copy(locale, "بافت نرم، برش آزاد", "Soft weave · relaxed cut"),
              value: "€48",
              tag: copy(locale, "کتان", "Linen"),
              imageSlotLabel: copy(locale, "نمای جلو پیراهن", "Front view of shirt"),
            },
            {
              title: copy(locale, "کت کوتاه زیتونی", "Olive cropped jacket"),
              detail: copy(locale, "لایهٔ سبک روزانه", "A light everyday layer"),
              value: "€92",
              imageSlotLabel: copy(locale, "نمای کت", "Jacket view"),
            },
            {
              title: copy(locale, "شلوار راحتی", "Tailored easy trousers"),
              detail: copy(locale, "کمر قابل تنظیم", "Adjustable waist"),
              value: "€64",
            },
          ],
        },
        {
          id: "categories",
          priority: 3,
          type: "tabs" as const,
          items: [
            copy(locale, "همه", "All"),
            copy(locale, "لباس", "Clothing"),
            copy(locale, "اکسسوری", "Accessories"),
          ],
          activeIndex: 0,
        },
        {
          id: "compare",
          priority: 3,
          type: "detail" as const,
          title: copy(locale, "پیراهن کتان آبی", "Blue cotton shirt"),
          summary: copy(
            locale,
            "یک لایهٔ تنفس‌پذیر برای رفت‌وآمد و روزهای آرام.",
            "A breathable layer for commuting and slower days.",
          ),
          attributes: [
            {
              label: copy(locale, "جنس", "Fabric"),
              value: copy(locale, "کتان و پنبه", "Linen and cotton"),
            },
            {
              label: copy(locale, "موجودی", "Availability"),
              value: copy(locale, "سایزهای S تا XL", "Sizes S to XL"),
            },
          ],
        },
        {
          id: "recent",
          priority: 4,
          type: "list" as const,
          title: copy(locale, "راهنمای خرید", "Shopping notes"),
          items: [
            {
              title: copy(locale, "انتخاب سایز", "Choose a size"),
              detail: copy(
                locale,
                "راهنمای اندازه‌گیری را باز کنید.",
                "Open the measurement guide.",
              ),
              trailing: "›",
            },
            {
              title: copy(locale, "رویهٔ بازگشت", "Returns"),
              detail: copy(locale, "مهلت بازگشت را بررسی کنید.", "Check the return window."),
              trailing: "›",
            },
          ],
        },
      ],
    };
  return {
    purpose: copy(
      locale,
      "برای یک نوبت ساختگی، اطلاعات خدمت و گام بعدی را مرور کنید.",
      "Review service details and the next step for an illustrative appointment.",
    ),
    title: copy(locale, "نوبت مراقبت", "Care appointment"),
    screenKind: "form" as const,
    family: "focused-form" as const,
    layout: "stack" as const,
    regions: ["heading", "appointment", "next-action"],
    blocks: [
      {
        id: "provider",
        priority: 1,
        type: "profile" as const,
        title: copy(locale, "مرکز سلامت سپیدار", "Sepehr Health Studio"),
        subtitle: copy(
          locale,
          "خدمت و زمان نمونه · دادهٔ ساختگی",
          "Illustrative service and time · synthetic data",
        ),
        attributes: [
          {
            label: copy(locale, "خدمت", "Service"),
            value: copy(locale, "مشاورهٔ عمومی", "General consultation"),
          },
          {
            label: copy(locale, "زمان", "Time"),
            value: copy(locale, "سه‌شنبه · ۱۰:۳۰", "Tuesday · 10:30"),
          },
        ],
      },
      {
        id: "booking",
        priority: 2,
        type: "form" as const,
        title: copy(locale, "اطلاعات رزرو", "Booking details"),
        submitLabel: copy(locale, "ادامهٔ رزرو", "Continue booking"),
        fields: [
          {
            label: copy(locale, "نام نمایشی", "Display name"),
            placeholder: copy(locale, "نام خود را وارد کنید", "Enter a name"),
            kind: "text" as const,
            required: true,
          },
          {
            label: copy(locale, "روش تماس", "Contact method"),
            placeholder: copy(locale, "نشانی ایمیل", "Email address"),
            kind: "email" as const,
            required: true,
          },
          {
            label: copy(locale, "یادداشت", "Note"),
            placeholder: copy(locale, "موضوعی برای گفت‌وگو…", "Anything to discuss…"),
            hint: copy(locale, "اطلاعات حساس وارد نکنید.", "Avoid entering sensitive details."),
            kind: "multiline" as const,
            required: false,
          },
        ],
      },
      {
        id: "availability",
        priority: 3,
        type: "state" as const,
        state: "success" as const,
        title: copy(locale, "زمان در دسترس است", "Time is available"),
        description: copy(
          locale,
          "این وضعیت فقط برای نمایش جریان رزرو نمونه است.",
          "This state is illustrative and only demonstrates the booking flow.",
        ),
        actionLabel: copy(locale, "انتخاب زمان دیگر", "Choose another time"),
      },
      {
        id: "care-team",
        priority: 4,
        type: "messages" as const,
        title: copy(locale, "پیام‌های راهنما", "Guidance messages"),
        items: [
          {
            author: copy(locale, "پذیرش", "Front desk"),
            message: copy(
              locale,
              "برای این نمونه، ۱۰ دقیقه زودتر حاضر شوید.",
              "For this example, arrive ten minutes early.",
            ),
            time: copy(locale, "امروز", "Today"),
            unread: true,
          },
        ],
      },
      {
        id: "service-stats",
        priority: 5,
        type: "chart-summary" as const,
        title: copy(locale, "زمان‌های این هفته", "Times this week"),
        summary: copy(
          locale,
          "تعداد نوبت‌های نمایشی در هر روز.",
          "Illustrative appointment slots by day.",
        ),
        points: [
          { label: copy(locale, "دوشنبه", "Mon"), value: 3 },
          { label: copy(locale, "سه‌شنبه", "Tue"), value: 5 },
          { label: copy(locale, "چهارشنبه", "Wed"), value: 2 },
        ],
      },
    ],
  };
}

export function semanticScreenGalleryFixture(
  domain: Domain,
  targetDevice: Device,
  locale: Locale,
): { context: SemanticScreenCompilerContext; spec: SemanticScreenSpecV1 } {
  const content = domainContent(domain, locale);
  const direction = locale === "fa-IR" ? "rtl" : "ltr";
  const viewport =
    targetDevice === "mobile"
      ? { preset: "mobile" as const, width: 390 as const, height: 844 as const }
      : { preset: "desktop" as const, width: 1440 as const, height: 900 as const };
  const visualLanguageV1 = createDefaultVisualLanguage({
    styleDirection: `${content.family} semantic gallery`,
    density: "medium",
    locale,
  });
  const draft = {
    version: 1 as const,
    taskId: "semantic-gallery-task",
    projectId: `semantic-${domain}`,
    plannerVersion: "universal-planner-v1" as const,
    designProgramVersion: 1 as const,
    productPurpose: content.purpose,
    projectNarrative: `${content.purpose} All sample details are illustrative and contain no privileged data.`,
    audience:
      domain === "residential"
        ? "Residents"
        : domain === "apparel"
          ? "Apparel shoppers"
          : "People arranging care",
    primaryUserGoals: [content.purpose],
    capabilities: ["Review information", "Choose a next action"],
    keyEntities: [
      {
        name: domain,
        meaning: `Illustrative ${domain} record`,
        provenance: "illustrative" as const,
      },
    ],
    domainTags: [domain],
    platform: targetDevice,
    locale,
    direction,
    viewport,
    screenCount: 1,
    styleDirection: `${content.family} hierarchy using the shared project tokens.`,
    visualLanguageV1,
    contentDensity: "medium" as const,
    contentSamplePolicy: "clearly-illustrative" as const,
    accessibilityMinimums: ["Readable text", "Clear action labels"],
    componentOpportunities: ["Page heading", "Primary content", "Next action"],
    designConstraints: ["Use native editable text and Auto Layout"],
    screens: [
      {
        screenId: "screen-01",
        order: 0,
        name: content.title,
        role: content.screenKind,
        purpose: content.purpose,
        source: "requested" as const,
        primaryTask: content.purpose,
        entryState: "Open the screen",
        exitState: "Continue to the next task",
        regions: content.regions.map((semanticRole, index) => ({
          name: `Region ${index + 1}`,
          semanticRole,
          content: content.purpose,
          priority: index + 1,
        })),
        dataRelationships: [],
        responsiveConstraints: [
          targetDevice === "mobile"
            ? "Vertical mobile flow"
            : "Desktop split and column opportunities",
        ],
        accessibilityNotes: ["Keep copy editable and preserve reading direction"],
        entityRefs: [domain],
        actions: [{ label: "Continue", purpose: "Continue the illustrative flow" }],
        states: ["ready"],
        navigationTargets: [],
        dependencies: [],
        scroll: "vertical" as const,
        viewport,
      },
    ],
    knownFacts: [],
    assumptions: [],
    nonGoals: ["No live records"],
    pinnedSkills: [],
    capabilityFlags: [
      "native-frame",
      "native-text",
      "native-shape",
      "auto-layout",
      "vertical-scroll",
      "local-placeholder-only",
      "task-scoped-readback",
    ],
  };
  const plan: ProjectPlanV1 = ProjectPlanV1Schema.parse(draft);
  const spec: SemanticScreenSpecV1 = {
    version: 1,
    screenId: "screen-01",
    purpose: content.purpose,
    title: content.title,
    screenKind: content.screenKind,
    language: locale === "fa-IR" ? "fa-IR" : "en",
    direction,
    targetDevice,
    visualIntent: {
      density: "medium",
      emphasis: domain === "healthcare" ? "action" : "data",
      mood: domain === "apparel" ? "editorial" : "trustworthy",
      layoutFamily: content.family,
      distinctiveness: `${domain} content hierarchy for an illustrative product.`,
    },
    layout: {
      intent: content.layout,
      scroll: "vertical",
      readingOrder: content.blocks.map(({ id }) => id),
    },
    blocks: content.blocks,
  };
  return { context: { plan, screenPlan: plan.screens[0]!, visualLanguageV1 }, spec };
}

export const SEMANTIC_SCREEN_GALLERY = [
  { domain: "residential", targetDevice: "mobile", locale: "fa-IR" },
  { domain: "residential", targetDevice: "desktop", locale: "en-US" },
  { domain: "apparel", targetDevice: "mobile", locale: "fa-IR" },
  { domain: "apparel", targetDevice: "desktop", locale: "en-US" },
  { domain: "healthcare", targetDevice: "mobile", locale: "fa-IR" },
  { domain: "healthcare", targetDevice: "desktop", locale: "en-US" },
] as const satisfies ReadonlyArray<{ domain: Domain; targetDevice: Device; locale: Locale }>;
