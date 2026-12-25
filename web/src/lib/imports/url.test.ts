import { describe, expect, it } from "vitest";
import { detectPlatform, normalizePostUrl } from "./url";

describe("detectPlatform", () => {
  it.each([
    ["https://www.facebook.com/groups/123/posts/456/", "facebook"],
    ["https://m.facebook.com/story.php?story_fbid=1&id=2", "facebook"],
    ["fb.com/somepage/posts/9", "facebook"],
    ["https://www.instagram.com/p/Cabc123/", "instagram"],
    ["https://www.threads.net/@someone/post/xyz", "threads"],
    ["https://www.threads.com/@someone/post/xyz", "threads"],
    ["https://example.com/blog/best-cafes", "other"],
    ["https://notfacebook.com/x", "other"],
  ])("%s -> %s", (url, platform) => expect(detectPlatform(url)).toBe(platform));

  it("rejects anything that is not an http(s) link", () => {
    for (const bad of ["", "   ", "javascript:alert(1)", "ftp://facebook.com/x", "not a link", "https://user:pw@facebook.com/x", "localhost"]) {
      expect(detectPlatform(bad)).toBeNull();
    }
  });
});

describe("normalizePostUrl", () => {
  it("treats the same post written differently as one URL", () => {
    const a = normalizePostUrl("https://m.facebook.com/groups/123/posts/456/?mibextid=abc&fbclid=zzz#comments");
    const b = normalizePostUrl("facebook.com/groups/123/posts/456");
    expect(a?.url).toBe("https://facebook.com/groups/123/posts/456");
    expect(b?.url).toBe(a?.url);
    expect(a?.platform).toBe("facebook");
  });

  it("keeps the parameters that identify a Facebook post and drops the rest", () => {
    expect(normalizePostUrl("https://www.facebook.com/permalink.php?id=2&story_fbid=1&__cft__[0]=x&ref=share")?.url).toBe("https://facebook.com/permalink.php?id=2&story_fbid=1");
  });

  it("strips tracking from Instagram, Threads and other sites", () => {
    expect(normalizePostUrl("https://www.instagram.com/p/Cabc123/?igsh=MWx&utm_source=ig_web")?.url).toBe("https://instagram.com/p/Cabc123");
    expect(normalizePostUrl("https://www.threads.net/@a/post/b?xmt=1")?.url).toBe("https://threads.net/@a/post/b");
    expect(normalizePostUrl("http://Example.com/Post?id=5&utm_campaign=x")?.url).toBe("https://example.com/Post?id=5");
  });
});
