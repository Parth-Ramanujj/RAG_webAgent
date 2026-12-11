import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  waitlist: defineTable({
    name: v.string(),
    email: v.string(),
    company: v.string(),
    useCase: v.string(),
    submittedAt: v.string(),
    status: v.string(), // 'Pending' | 'Approved' | 'Rejected'
    apiKey: v.union(v.string(), v.null()),
  }),
  contact_messages: defineTable({
    name: v.string(),
    email: v.string(),
    subject: v.string(),
    message: v.string(),
    submittedAt: v.string(),
    status: v.string(), // 'Unread' | 'Read' | 'Replied'
  }),
  roadmap: defineTable({
    phase: v.string(),
    status: v.string(),
    statusColor: v.string(),
    badgeBg: v.string(),
    desc: v.string(),
    icon: v.string(),
    orderIndex: v.number(),
  }),
  research: defineTable({
    category: v.string(),
    title: v.string(),
    desc: v.string(),
    date: v.string(),
    path: v.string(),
    content: v.optional(v.string()),
  }),
  founder_profile: defineTable({
    name: v.string(),
    role: v.string(),
    storyPara1: v.string(),
    storyPara2: v.string(),
    mission: v.string(),
  }),
  settings: defineTable({
    key: v.string(),
    value: v.string(),
  }).index("by_key", ["key"]),
  admin_sessions: defineTable({
    token: v.string(),
    expiresAt: v.number(),
  }).index("by_token", ["token"]),
  pipelines: defineTable({
    name: v.string(),
    description: v.string(),
    provider: v.string(),
    model: v.string(),
    chunkSize: v.number(),
    chunkOverlap: v.number(),
    systemPrompt: v.string(),
    createdAt: v.string(),
    appType: v.optional(v.string()),
    scaleLimit: v.optional(v.string()),
    cloudTarget: v.optional(v.string()),
  }),
  agents: defineTable({
    name: v.string(),
    category: v.string(),
    description: v.string(),
    rating: v.number(),
    reviews: v.number(),
    price: v.string(),
    icon: v.string(),
    iconColor: v.string(),
    tags: v.array(v.string()),
    status: v.string(),
  }),

  // --- Site generator (prompt + docs → hosted RAG site) ---
  sites: defineTable({
    slug: v.string(),
    ownerKey: v.string(), // anonymous browser key (localStorage uuid)
    name: v.string(),
    prompt: v.string(),
    mode: v.string(), // 'template' | 'html' | 'local' | 'custom' | 'studio'
    status: v.string(), // 'processing' | 'ready' | 'failed'
    stage: v.string(), // short progress text for UI
    error: v.optional(v.string()),
    content: v.optional(v.string()), // template-mode JSON payload (stringified)
    html: v.optional(v.string()), // html-mode generated document
    builderContext: v.optional(v.string()), // local-mode: prompt+docs for the worker
    pagesTotal: v.optional(v.number()), // custom-mode progress counters
    pagesDone: v.optional(v.number()),
    // --- studio mode ---
    spec: v.optional(v.string()), // Site Spec JSON
    designTokens: v.optional(v.string()), // DesignTokens JSON
    motionLevel: v.optional(v.string()),
    phase: v.optional(v.string()), // 'plan' | 'review' | 'design' | 'pages' | 'done'
    reviewUntil: v.optional(v.number()),
    budget: v.optional(
      v.object({
        calls: v.number(),
        maxCalls: v.number(),
        deadline: v.number(),
      }),
    ),
    lastProgressAt: v.optional(v.number()),
    qaStatus: v.optional(v.string()), // 'pending' | 'running' | 'done' | 'skipped'
    createdAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_owner", ["ownerKey"])
    .index("by_mode_and_status", ["mode", "status"]),
  site_chunks: defineTable({
    siteId: v.id("sites"),
    text: v.string(),
    source: v.string(),
    embedding: v.array(v.float64()),
  })
    .index("by_site", ["siteId"])
    .vectorIndex("by_embedding", {
      vectorField: "embedding",
      dimensions: 768,
      filterFields: ["siteId"],
    }),
  site_chat_hits: defineTable({
    siteId: v.id("sites"),
  }).index("by_site", ["siteId"]),
  // Custom-mode sites are real multi-file projects: one row per file, so a
  // 100-page site never hits the 1 MiB document limit.
  site_files: defineTable({
    siteId: v.id("sites"),
    path: v.string(), // "index.html", "styles.css", "script.js", "_header.html", ...
    kind: v.string(), // 'page' | 'shared'
    status: v.string(), // 'pending' | 'done'
    title: v.optional(v.string()),
    brief: v.optional(v.string()), // page build spec from the plan
    attempts: v.number(),
    content: v.string(),
    // studio: 1 = AI page, 2 = after repair, 3 = simpler sections,
    // 4 = Pro renderer, 5 = simple on-brand page
    fallbackLevel: v.optional(v.number()),
    validationErrors: v.optional(v.string()),
    qaNotes: v.optional(v.string()),
  })
    .index("by_site_and_path", ["siteId", "path"])
    .index("by_site_and_status", ["siteId", "status"]),
  // Global per-minute AI call counter (free-tier Gemini limits).
  ai_rate: defineTable({ window: v.number(), count: v.number() }).index(
    "by_window",
    ["window"],
  ),
});
