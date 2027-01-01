/**
 * Tests for URL validation
 */

import { describe, it, expect } from "vitest";
import { validateUrl } from "@/lib/url-validation";

const refused = (error: string) => ({ valid: false, error });

describe("validateUrl", () => {
    it.each([
        ["https://example.com/path?query=1#part", "https://example.com/path?query=1#part"],
        ["HTTP://EXAMPLE.COM", "http://example.com/"],
        ["https://example.com/a b", "https://example.com/a%20b"],
        ["https://bücher.example/", "https://xn--bcher-kva.example/"],
        // Places that only some people can reach: their own computer, their home, their company
        ["http://localhost:3000", "http://localhost:3000/"],
        ["http://192.168.1.10:8123/", "http://192.168.1.10:8123/"],
        ["http://[fd12::1]/", "http://[fd12::1]/"],
        ["http://nas.local/", "http://nas.local/"],
        ["https://wiki/", "https://wiki/"],
    ])("should accept %s", (url, normalizedUrl) => {
        expect(validateUrl(url)).toEqual({ valid: true, normalizedUrl });
    });

    it.each(["not a url", "", "example.com", "http://", "https://[::1"])("should refuse %j", (url) => {
        expect(validateUrl(url)).toEqual(refused("Invalid URL format"));
    });

    it.each(["ftp://example.com/", "file:///etc/passwd", "javascript:alert(1)", "data:text/html,<script>"])(
        "should refuse the scheme of %s",
        (url) => {
            expect(validateUrl(url)).toEqual(refused("Only http and https URLs are allowed"));
        }
    );

    it.each([
        ["a", 7_980], // 20 characters stand before them
        ["é", 1_330], // becomes %C3%A9 in the address that is stored and sent
    ])("should accept 8000 characters as they are sent, and refuse one more: %s", (letter, count) => {
        const url = `https://example.com/${letter.repeat(count)}`;
        expect(validateUrl(url)).toMatchObject({ valid: true });
        expect(validateUrl(url + letter)).toEqual(refused("URL exceeds maximum length of 8000 characters"));
    });
});
