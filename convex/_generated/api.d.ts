/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as about from "../about.js";
import type * as adminAuth from "../adminAuth.js";
import type * as agents from "../agents.js";
import type * as contacts from "../contacts.js";
import type * as customBuild from "../customBuild.js";
import type * as gemini from "../gemini.js";
import type * as groq from "../groq.js";
import type * as lib_chunk from "../lib/chunk.js";
import type * as lib_customSite from "../lib/customSite.js";
import type * as lib_siteRender from "../lib/siteRender.js";
import type * as lib_studioDefaults from "../lib/studioDefaults.js";
import type * as lib_studioDesign from "../lib/studioDesign.js";
import type * as lib_studioKit from "../lib/studioKit.js";
import type * as lib_studioValidate from "../lib/studioValidate.js";
import type * as nvidia from "../nvidia.js";
import type * as pipelines from "../pipelines.js";
import type * as research from "../research.js";
import type * as roadmap from "../roadmap.js";
import type * as settings from "../settings.js";
import type * as siteBuilder from "../siteBuilder.js";
import type * as sites from "../sites.js";
import type * as studioBuild from "../studioBuild.js";
import type * as waitlist from "../waitlist.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  about: typeof about;
  adminAuth: typeof adminAuth;
  agents: typeof agents;
  contacts: typeof contacts;
  customBuild: typeof customBuild;
  gemini: typeof gemini;
  groq: typeof groq;
  "lib/chunk": typeof lib_chunk;
  "lib/customSite": typeof lib_customSite;
  "lib/siteRender": typeof lib_siteRender;
  "lib/studioDefaults": typeof lib_studioDefaults;
  "lib/studioDesign": typeof lib_studioDesign;
  "lib/studioKit": typeof lib_studioKit;
  "lib/studioValidate": typeof lib_studioValidate;
  nvidia: typeof nvidia;
  pipelines: typeof pipelines;
  research: typeof research;
  roadmap: typeof roadmap;
  settings: typeof settings;
  siteBuilder: typeof siteBuilder;
  sites: typeof sites;
  studioBuild: typeof studioBuild;
  waitlist: typeof waitlist;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
