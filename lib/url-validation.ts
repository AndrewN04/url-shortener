/**
 * URL validation
 */

import { config } from "./config.ts";

type UrlValidationResult =
    | { valid: true; normalizedUrl: string }
    | { valid: false; error: string };

const refuse = (error: string): UrlValidationResult => ({ valid: false, error });

/**
 * Check that an address may become a short link, and normalize it
 * Every complete http or https address may. The server never opens it, so a private network is fine too.
 */
export function validateUrl(address: string): UrlValidationResult {
    const url = URL.parse(address);
    if (!url) {
        return refuse("Invalid URL format");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        return refuse("Only http and https URLs are allowed");
    }
    if (url.href.length > config.maxUrlLength) {
        return refuse(`URL exceeds maximum length of ${config.maxUrlLength} characters`);
    }
    return { valid: true, normalizedUrl: url.href };
}
