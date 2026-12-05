// Powered by https://skillbay.dev
// SPDX-License-Identifier: AGPL-3.0-only
// What the skill's scripts ask of the host about its pages.
//
// SHOWCASE_HEADER_RULES: [pattern, headers] the static server adds to a
// response (a pattern ending in * covers everything under it). None are
// needed to run a scene; a site that frames its scenes adds its own.
export const SHOWCASE_HEADER_RULES = [["/demos/*", { "Permissions-Policy": "camera=(), microphone=(), geolocation=()" }]];

// DEMO_LIMITS: a scene that needs more room than the check's default (a
// forest's own trees and floor, say) is named here with what it may have:
//   "my-forest": { files: 30, bytes: 1100 * 1024 },
export const DEMO_LIMITS = Object.freeze({});
