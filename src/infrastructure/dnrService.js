import { IPAD_MINI_UA, IPHONE_UA, CLIENT_HINT_HEADERS } from "../domain/constants.js";

const REMOVE_CLIENT_HINTS = CLIENT_HINT_HEADERS.map(header => ({
  header,
  operation: "remove"
}));

const IPAD_RULE_BASE = {
  priority: 1,
  action: {
    type: "modifyHeaders",
    requestHeaders: [
      { header: "User-Agent", operation: "set", value: IPAD_MINI_UA },
      ...REMOVE_CLIENT_HINTS
    ]
  }
};

const SCOPED_RESOURCE_TYPES = ["main_frame", "sub_frame", "xmlhttprequest", "other"];
const SESSION_RULE_ID = 100;
const SESSION_SCRIPT_ID = "ua-spoof-session";

/**
 * Registers Chrome declarativeNetRequest dynamic rules to enforce iPad Mini UA
 * on /uplevelingstep/*, /_/IdvUplevelingUi/*, /_/AalUplevelingUi/*, and /signin/continue*,
 * and iPhone UA on /devicephoneverification/*.
 * Normal sign-in routes (/v3/signin/*) are left untouched to avoid BotGuard blocks.
 */
export function setupDnrRules() {
  return chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2, 3, 4, 5],
    addRules: [
      {
        id: 1,
        ...IPAD_RULE_BASE,
        condition: {
          urlFilter: "||accounts.google.com/uplevelingstep/*",
          resourceTypes: SCOPED_RESOURCE_TYPES
        }
      },
      {
        id: 2,
        priority: 10,
        action: {
          type: "modifyHeaders",
          requestHeaders: [
            { header: "User-Agent", operation: "set", value: IPHONE_UA },
            ...REMOVE_CLIENT_HINTS
          ]
        },
        condition: {
          urlFilter: "||accounts.google.com/devicephoneverification/*",
          resourceTypes: SCOPED_RESOURCE_TYPES
        }
      },
      {
        id: 3,
        ...IPAD_RULE_BASE,
        condition: {
          urlFilter: "||accounts.google.com/_/IdvUplevelingUi/*",
          resourceTypes: SCOPED_RESOURCE_TYPES
        }
      },
      {
        id: 4,
        ...IPAD_RULE_BASE,
        condition: {
          urlFilter: "||accounts.google.com/_/AalUplevelingUi/*",
          resourceTypes: SCOPED_RESOURCE_TYPES
        }
      },
      {
        id: 5,
        ...IPAD_RULE_BASE,
        condition: {
          urlFilter: "||accounts.google.com/signin/continue*",
          resourceTypes: SCOPED_RESOURCE_TYPES
        }
      }
    ]
  });
}

/**
 * Enables full accounts.google.com/* iPad Mini UA + navigator spoofing for the active
 * downgrade session (including /v3/signin/challenge/* phone collection steps)
 * without affecting regular login (/v3/signin/identifier, /v3/signin/challenge/pwd).
 */
export async function enableDowngradeSessionSpoof() {
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [SESSION_RULE_ID],
    addRules: [
      {
        id: SESSION_RULE_ID,
        ...IPAD_RULE_BASE,
        condition: {
          urlFilter: "||accounts.google.com/*",
          resourceTypes: SCOPED_RESOURCE_TYPES
        }
      }
    ]
  });

  if (chrome.scripting?.registerContentScripts) {
    try {
      await chrome.scripting.unregisterContentScripts({ ids: [SESSION_SCRIPT_ID] });
    } catch (_) {}

    await chrome.scripting.registerContentScripts([
      {
        id: SESSION_SCRIPT_ID,
        matches: ["https://accounts.google.com/*"],
        excludeMatches: [
          "https://accounts.google.com/*challenge/iap/qrcode*",
          "https://accounts.google.com/v3/signin/identifier*",
          "https://accounts.google.com/v3/signin/challenge/pwd*",
          "https://accounts.google.com/uplevelingstep/*",
          "https://accounts.google.com/signin/continue*uplevelingstep*"
        ],
        js: ["src/inject/uaSpoof.js"],
        runAt: "document_start",
        world: "MAIN",
        persistAcrossSessions: false
      }
    ]);
  }
}

/**
 * Clears session-wide spoofing rules when returning to normal login routes.
 */
export async function clearDowngradeSessionSpoof() {
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [SESSION_RULE_ID]
  });
  if (chrome.scripting?.unregisterContentScripts) {
    try {
      await chrome.scripting.unregisterContentScripts({ ids: [SESSION_SCRIPT_ID] });
    } catch (_) {}
  }
}
